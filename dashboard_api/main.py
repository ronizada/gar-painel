from __future__ import annotations

from contextlib import asynccontextmanager
import os
from pathlib import Path
from typing import Any, Optional, Union

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from pydantic import BaseModel, Field

from config import load_settings
from dashboard_api.discord_sync import DiscordSyncClient
from dashboard_api.service import BadRequestError, DashboardService, NotFoundError
from database.engine import DatabaseManager

PROJECT_ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = PROJECT_ROOT / "assets"
DASHBOARD_DIST_DIR = PROJECT_ROOT / "dashboard" / "dist"

def _build_cors_origins() -> list[str]:
    origins = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
        "http://localhost:8080",
        "http://127.0.0.1:8080",
    ]
    extra = os.getenv("CORS_ORIGINS", "").strip()
    if extra:
        for item in extra.split(","):
            cleaned = item.strip().rstrip("/")
            if cleaned and cleaned not in origins:
                origins.append(cleaned)
    return origins


CORS_ORIGINS = _build_cors_origins()


class GerarRelatorioRequest(BaseModel):
    periodo: str = "7d"
    inicio: Optional[str] = None
    fim: Optional[str] = None
    categoria: str = "geral"
    filtro_id: Optional[Union[str, int]] = None


class SalvarRelatorioRequest(BaseModel):
    titulo: str = Field(..., min_length=1, max_length=160)
    categoria: str = Field(..., min_length=1, max_length=40)
    filtro_label: str = "Grupamento Completo"
    periodo_label: str = "Personalizado"
    inicio_iso: Optional[str] = None
    fim_iso: Optional[str] = None
    payload: dict[str, Any]
    total_apreensoes: Optional[int] = None
    total_pilotos: Optional[int] = None


def _resolve_default_db_url(raw_url: str) -> str:
    cleaned = raw_url.strip()
    if cleaned in {"sqlite+aiosqlite:///./gar_bot.db", "sqlite+aiosqlite:///gar_bot.db"}:
        db_path = (PROJECT_ROOT / "gar_bot.db").resolve()
        return f"sqlite+aiosqlite:///{db_path.as_posix()}"
    return cleaned


def _parse_optional_int(raw: Optional[str], field_name: str) -> Optional[int]:
    if raw is None:
        return None
    cleaned = raw.strip()
    if not cleaned:
        return None
    if cleaned.isdigit():
        return int(cleaned)
    raise BadRequestError(f"Parâmetro '{field_name}' deve ser um número inteiro válido.")


def _parse_optional_bool(raw: Optional[str], field_name: str) -> Optional[bool]:
    if raw is None:
        return None
    cleaned = raw.strip().lower()
    if not cleaned:
        return None
    if cleaned in {"true", "1", "sim", "yes"}:
        return True
    if cleaned in {"false", "0", "nao", "não", "no"}:
        return False
    raise BadRequestError(f"Parâmetro '{field_name}' inválido: use true ou false.")


def _safe_resolve_file(base_dir: Path, rel_path: str) -> Optional[Path]:
    if not rel_path or not base_dir.exists():
        return None
    try:
        base_resolved = base_dir.resolve()
        candidate = (base_resolved / rel_path).resolve()
        if not candidate.is_relative_to(base_resolved):
            return None
        if candidate.is_file():
            return candidate
    except (OSError, ValueError):
        return None
    return None


def create_app(
    *,
    db: Optional[DatabaseManager] = None,
    discord_sync: Optional[DiscordSyncClient] = None,
    dev_guild_id: Optional[int] = None,
    init_db_on_startup: bool = True,
    assets_dir: Path = ASSETS_DIR,
    dist_dir: Path = DASHBOARD_DIST_DIR,
) -> FastAPI:
    settings = load_settings()
    owns_db = db is None
    owns_sync = discord_sync is None

    db_manager = db or DatabaseManager(_resolve_default_db_url(settings.database_url))
    sync_client = discord_sync or DiscordSyncClient(settings.discord_token)
    effective_dev_guild_id = dev_guild_id if dev_guild_id is not None else settings.dev_guild_id

    service = DashboardService(
        db_manager,
        sync_client,
        dev_guild_id=effective_dev_guild_id,
    )

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        if init_db_on_startup:
            await db_manager.init_db()
        try:
            yield
        finally:
            if owns_sync:
                await sync_client.close()
            if owns_db:
                await db_manager.close()

    app = FastAPI(
        title="G.A.R Dashboard API",
        version="1.0.0",
        description="API operacional e analítica do Grupamento de Apoio Rápido (1º BPM).",
        lifespan=lifespan,
    )
    app.state.db = db_manager
    app.state.discord_sync = sync_client
    app.state.service = service

    app.add_middleware(
        CORSMiddleware,
        allow_origins=CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(BadRequestError)
    async def _handle_bad_request(_request: Request, exc: BadRequestError) -> JSONResponse:
        return JSONResponse(status_code=400, content={"detail": str(exc)})

    @app.exception_handler(NotFoundError)
    async def _handle_not_found(_request: Request, exc: NotFoundError) -> JSONResponse:
        return JSONResponse(status_code=404, content={"detail": str(exc)})

    # -------------------------------------------------------------------------
    # API Routes
    # -------------------------------------------------------------------------

    @app.get("/health", include_in_schema=False)
    async def healthcheck() -> dict[str, Any]:
        return {"ok": True, "service": "gar-dashboard"}

    @app.get("/api/meta")
    async def api_meta() -> dict[str, Any]:
        return await service.get_meta()

    @app.get("/api/dashboard")
    async def api_dashboard(
        periodo: str = Query(default="7d"),
        inicio: Optional[str] = Query(default=None),
        fim: Optional[str] = Query(default=None),
    ) -> dict[str, Any]:
        return await service.get_dashboard(periodo=periodo, inicio=inicio, fim=fim)

    @app.get("/api/pilotos")
    async def api_pilotos(
        q: Optional[str] = Query(default=None),
        ordenar: str = Query(default="hierarquia"),
        cargo_id: Optional[str] = Query(default=None),
        patente_id: Optional[str] = Query(default=None),
        status: str = Query(default="ativos"),
    ) -> dict[str, Any]:
        sem_cargo = False
        parsed_cargo_id: Optional[int] = None
        if cargo_id is not None and cargo_id.strip():
            raw_cargo = cargo_id.strip().lower()
            if raw_cargo in {"none", "sem_cargo", "null"}:
                sem_cargo = True
            else:
                parsed_cargo_id = _parse_optional_int(cargo_id, "cargo_id")

        parsed_patente_id = _parse_optional_int(patente_id, "patente_id")
        return await service.list_pilotos(
            q=q,
            ordenar=ordenar,
            cargo_id=parsed_cargo_id,
            sem_cargo=sem_cargo,
            patente_id=parsed_patente_id,
            status=status,
        )

    @app.get("/api/pilotos/{discord_id}")
    async def api_piloto_detail(discord_id: str) -> dict[str, Any]:
        cleaned = discord_id.strip()
        if not cleaned.isdigit():
            raise HTTPException(status_code=400, detail="Discord ID inválido.")
        return await service.get_piloto_detail(int(cleaned))

    @app.get("/api/apreensoes")
    async def api_apreensoes(
        q: Optional[str] = Query(default=None),
        periodo: str = Query(default="all"),
        inicio: Optional[str] = Query(default=None),
        fim: Optional[str] = Query(default=None),
        qru_id: Optional[str] = Query(default=None),
        apoio_id: Optional[str] = Query(default=None),
        status: str = Query(default="ativa"),
        com_foto: Optional[str] = Query(default=None),
        piloto_id: Optional[str] = Query(default=None),
    ) -> dict[str, Any]:
        return await service.list_apreensoes(
            q=q,
            periodo=periodo,
            inicio=inicio,
            fim=fim,
            qru_id=_parse_optional_int(qru_id, "qru_id"),
            apoio_id=_parse_optional_int(apoio_id, "apoio_id"),
            status=status,
            com_foto=_parse_optional_bool(com_foto, "com_foto"),
            piloto_id=_parse_optional_int(piloto_id, "piloto_id"),
        )

    @app.get("/api/apreensoes/{apreensao_id}")
    async def api_apreensao_detail(apreensao_id: int) -> dict[str, Any]:
        return await service.get_apreensao_detail(apreensao_id)

    @app.get("/api/apreensoes/{apreensao_id}/foto")
    async def api_apreensao_foto(apreensao_id: int) -> Response:
        content, media_type = await service.get_apreensao_photo(apreensao_id)
        return Response(
            content=content,
            media_type=media_type,
            headers={"Cache-Control": "public, max-age=300"},
        )

    @app.post("/api/relatorios/gerar")
    async def api_relatorios_gerar(body: GerarRelatorioRequest) -> dict[str, Any]:
        filtro_str = str(body.filtro_id) if body.filtro_id is not None else None
        return await service.generate_report(
            periodo=body.periodo,
            inicio=body.inicio,
            fim=body.fim,
            categoria=body.categoria,
            filtro_id=filtro_str,
        )

    @app.get("/api/relatorios/salvos")
    async def api_relatorios_salvos_list(q: Optional[str] = Query(default=None)) -> dict[str, Any]:
        return await service.list_relatorios_salvos(q=q)

    @app.post("/api/relatorios/salvos", status_code=201)
    async def api_relatorios_salvos_create(body: SalvarRelatorioRequest) -> dict[str, Any]:
        return await service.create_relatorio_salvo(
            titulo=body.titulo,
            categoria=body.categoria,
            filtro_label=body.filtro_label,
            periodo_label=body.periodo_label,
            inicio_iso=body.inicio_iso,
            fim_iso=body.fim_iso,
            payload=body.payload,
            total_apreensoes=body.total_apreensoes,
            total_pilotos=body.total_pilotos,
        )

    @app.get("/api/relatorios/salvos/{relatorio_id}")
    async def api_relatorios_salvos_get(relatorio_id: int) -> dict[str, Any]:
        return await service.get_relatorio_salvo(relatorio_id)

    @app.delete("/api/relatorios/salvos/{relatorio_id}")
    async def api_relatorios_salvos_delete(relatorio_id: int) -> dict[str, bool]:
        return await service.delete_relatorio_salvo(relatorio_id)

    @app.post("/api/sync-discord")
    async def api_sync_discord() -> dict[str, Any]:
        return await service.sync_discord()

    # -------------------------------------------------------------------------
    # Static Assets (/assets) + SPA Fallback (dashboard/dist)
    # -------------------------------------------------------------------------

    @app.get("/assets/{filepath:path}", include_in_schema=False)
    async def serve_assets(filepath: str) -> FileResponse:
        # Prioriza assets institucionais do projeto (logo_gar.png, banner_gar.png, etc.)
        # e faz fallback para assets do bundle Vite em dashboard/dist/assets/.
        project_asset = _safe_resolve_file(assets_dir, filepath)
        if project_asset is not None:
            return FileResponse(project_asset)

        dist_asset = _safe_resolve_file(dist_dir / "assets", filepath)
        if dist_asset is not None:
            return FileResponse(dist_asset)

        raise HTTPException(status_code=404, detail="Asset não encontrado.")

    @app.get("/", include_in_schema=False)
    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa(full_path: str = "") -> Response:
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Endpoint da API não encontrado.")

        if full_path:
            static_file = _safe_resolve_file(dist_dir, full_path)
            if static_file is not None:
                return FileResponse(static_file)

        index_html = dist_dir / "index.html"
        if index_html.is_file():
            return FileResponse(index_html)

        return JSONResponse(
            status_code=200,
            content={
                "status": "ok",
                "service": "G.A.R Dashboard API",
                "message": "API ativa. Execute o build do frontend em dashboard/ para servir a interface.",
            },
        )

    return app


app = create_app()
