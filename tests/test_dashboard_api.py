from __future__ import annotations

from datetime import datetime, timedelta
from pathlib import Path
from typing import AsyncIterator, Optional
from urllib.parse import quote

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import update

from core.time_utils import BRT, now_brt
from dashboard_api.discord_sync import (
    DiscordGuildInfo,
    DiscordMemberInfo,
    DiscordSyncClient,
    build_member_avatar_url,
    extract_media_url_from_message_json,
)
from dashboard_api.main import PROJECT_ROOT, create_app
from database.engine import DatabaseManager
from database.models import Apreensao, Membro
from database.repositories.apreensao_repo import ApreensaoRepository
from database.repositories.config_repo import ConfigRepository
from database.repositories.membro_repo import MembroRepository


class FakeDiscordSyncClient(DiscordSyncClient):
    """Mock determinístico de DiscordSyncClient sem tráfego de rede."""

    def __init__(
        self,
        *,
        guild_name: str = "G.A.R · 1º BPM Teste",
        members: Optional[dict[int, DiscordMemberInfo]] = None,
        images: Optional[dict[int, tuple[bytes, str]]] = None,
    ) -> None:
        super().__init__(token="")
        self._fake_guild_name = guild_name
        self._fake_members = dict(members or {})
        self._fake_images = dict(images or {})
        self.sync_calls = 0

    async def get_guild_info(
        self, guild_id: int, *, force_refresh: bool = False
    ) -> Optional[DiscordGuildInfo]:
        return DiscordGuildInfo(
            guild_id=guild_id,
            name=self._fake_guild_name,
            icon_url=None,
        )

    async def get_guild_members(
        self, guild_id: int, *, force_refresh: bool = False
    ) -> dict[int, DiscordMemberInfo]:
        return dict(self._fake_members)

    async def sync_guild(self, guild_id: int) -> int:
        self.sync_calls += 1
        self.invalidate_cache(guild_id)
        return len(self._fake_members)

    async def fetch_apreensao_image(
        self, apreensao: Apreensao
    ) -> Optional[tuple[bytes, str]]:
        if not (apreensao.anexo_url or apreensao.anexo_filename):
            return None
        return self._fake_images.get(apreensao.id)


# =============================================================================
# 1. Testes unitários de helpers do discord_sync.py
# =============================================================================


class TestDiscordSyncHelpers:
    def test_build_member_avatar_url_priority(self) -> None:
        gid = 999000111222333444
        uid = "900000000000000001"

        # Guild avatar (animated) tem prioridade máxima
        url_guild = build_member_avatar_url(
            gid,
            {
                "avatar": "a_guildhash",
                "user": {"id": uid, "avatar": "userhash", "discriminator": "0"},
            },
        )
        assert (
            url_guild
            == f"https://cdn.discordapp.com/guilds/{gid}/users/{uid}/avatars/a_guildhash.gif?size=256"
        )

        # User avatar quando não há guild avatar
        url_user = build_member_avatar_url(
            gid,
            {
                "avatar": None,
                "user": {"id": uid, "avatar": "userhash123", "discriminator": "0"},
            },
        )
        assert (
            url_user
            == f"https://cdn.discordapp.com/avatars/{uid}/userhash123.png?size=256"
        )

        # Default avatar (Pomelo discriminator "0")
        url_default = build_member_avatar_url(
            gid,
            {"user": {"id": uid, "avatar": None, "discriminator": "0"}},
        )
        expected_idx = (int(uid) >> 22) % 6
        assert (
            url_default
            == f"https://cdn.discordapp.com/embed/avatars/{expected_idx}.png"
        )

    def test_extract_media_url_ignores_logo_and_banner(self) -> None:
        # Attachments tradicionais ignorando logo/banner
        payload_att = {
            "attachments": [
                {"filename": "logo_gar.png", "url": "https://cdn.discordapp.com/attachments/1/2/logo_gar.png"},
                {"filename": "banner_gar.png", "url": "https://cdn.discordapp.com/attachments/1/3/banner_gar.png"},
                {"filename": "prova.jpg", "url": "https://cdn.discordapp.com/attachments/1/4/prova.jpg?ex=abc"},
            ]
        }
        assert (
            extract_media_url_from_message_json(payload_att)
            == "https://cdn.discordapp.com/attachments/1/4/prova.jpg?ex=abc"
        )

        # Components V2 MediaGallery dentro de Container
        payload_v2 = {
            "attachments": [],
            "components": [
                {
                    "type": 17,
                    "components": [
                        {
                            "type": 12,
                            "items": [
                                {
                                    "media": {
                                        "url": "https://cdn.discordapp.com/attachments/1/2/banner_gar.png",
                                        "attachment_id": "2",
                                    }
                                },
                                {
                                    "media": {
                                        "url": "https://cdn.discordapp.com/attachments/1/9/comprovante.png?ex=fresh",
                                        "attachment_id": "9",
                                    }
                                },
                            ],
                        }
                    ],
                }
            ],
        }
        assert (
            extract_media_url_from_message_json(payload_v2)
            == "https://cdn.discordapp.com/attachments/1/9/comprovante.png?ex=fresh"
        )

        # Mensagem somente com banner e logo -> None
        payload_only_assets = {
            "attachments": [
                {"filename": "logo_gar.png", "url": "https://cdn.discordapp.com/logo_gar.png"},
            ],
            "components": [
                {
                    "type": 12,
                    "items": [
                        {"media": {"url": "https://cdn.discordapp.com/banner_gar.png"}}
                    ],
                }
            ],
        }
        assert extract_media_url_from_message_json(payload_only_assets) is None

    @pytest.mark.asyncio
    async def test_fetch_apreensao_image_refreshes_expired_url_and_caches(self) -> None:
        from types import SimpleNamespace

        client = DiscordSyncClient(token="fake-bot-token", image_ttl_seconds=600)
        downloads: list[str] = []
        refreshes: list[tuple[int, int]] = []

        async def fake_download(url: str, filename_hint: Optional[str] = None):
            downloads.append(url)
            if "expired" in url:
                return None
            return b"REAL_JPEG_BYTES", "image/jpeg"

        async def fake_refresh(canal_id: int, mensagem_id: int):
            refreshes.append((canal_id, mensagem_id))
            return "https://cdn.discordapp.com/attachments/1/2/fresh.jpg"

        client._download_url = fake_download  # type: ignore[method-assign]
        client._fetch_refreshed_media_url = fake_refresh  # type: ignore[method-assign]

        fake_ap = SimpleNamespace(
            id=42,
            anexo_url="https://cdn.discordapp.com/attachments/1/2/expired.jpg",
            anexo_filename="prova.jpg",
            canal_id=1001,
            mensagem_id=2002,
        )

        # 1ª chamada: falha na URL expirada -> renova via mensagem -> baixa -> coloca em cache
        first = await client.fetch_apreensao_image(fake_ap)  # type: ignore[arg-type]
        assert first == (b"REAL_JPEG_BYTES", "image/jpeg")
        assert len(downloads) == 2
        assert refreshes == [(1001, 2002)]

        # 2ª chamada: atendida diretamente do cache sem novos downloads/refresh
        second = await client.fetch_apreensao_image(fake_ap)  # type: ignore[arg-type]
        assert second == (b"REAL_JPEG_BYTES", "image/jpeg")
        assert len(downloads) == 2
        assert len(refreshes) == 1

        # Apreensão sem anexo -> None imediato
        no_photo_ap = SimpleNamespace(
            id=43, anexo_url=None, anexo_filename=None, canal_id=1001, mensagem_id=2003
        )
        assert await client.fetch_apreensao_image(no_photo_ap) is None  # type: ignore[arg-type]


# =============================================================================
# 2. Fixture completa da API em memória
# =============================================================================


GUILD_ID = 999000111222333444
UID_CMD = 900111222333444555  # 64-bit Snowflake real-scale
UID_VET = 900111222333444556
UID_OFICIAL = 900111222333444557
UID_PROB_CAP = 900111222333444558
UID_PROB_SD = 900111222333444559
UID_SEMCARGO = 900111222333444560
UID_INATIVO = 900111222333444561
UID_UNREG = 900111222333444999  # Apenas em apreensao_participantes


@pytest_asyncio.fixture
async def seeded_env() -> AsyncIterator[dict]:
    db = DatabaseManager("sqlite+aiosqlite:///:memory:")
    await db.init_db()
    await db.ensure_guild_seeded(GUILD_ID)

    config_repo = ConfigRepository(db)
    membro_repo = MembroRepository(db)
    ap_repo = ApreensaoRepository(db)

    patentes = {p.sigla: p for p in await config_repo.list_patentes(GUILD_ID)}
    cargos = {c.nome: c for c in await config_repo.list_cargos_internos(GUILD_ID)}
    qrus = {q.nome: q for q in await config_repo.list_qrus(GUILD_ID)}
    apoios = {a.nome: a for a in await config_repo.list_apoios(GUILD_ID)}

    # Adiciona um cargo antigo e desativa (soft-delete) para validar resolução de histórico
    cargo_antigo, _ = await config_repo.add_cargo_interno(GUILD_ID, "Operador Antigo", ordem=15)

    # Cria membros em diferentes cargos, patentes e datas de entrada
    m_cmd, _, _ = await membro_repo.upsert_membro_direto(
        guild_id=GUILD_ID,
        discord_id=UID_CMD,
        nome_rp="Arthur Comandante",
        passaporte_id="100",
        patente_id=patentes["Cap."].id,
        cargo_interno_id=cargos["Comandante"].id,
        alterado_por_id=UID_CMD,
    )
    m_vet, _, _ = await membro_repo.upsert_membro_direto(
        guild_id=GUILD_ID,
        discord_id=UID_VET,
        nome_rp="Bruno Veterano",
        passaporte_id="101",
        patente_id=patentes["Ten."].id,
        cargo_interno_id=cargo_antigo.id,
        alterado_por_id=UID_CMD,
    )
    # Promove Bruno do cargo antigo para Piloto Veterano e desativa o cargo antigo
    await membro_repo.upsert_membro_direto(
        guild_id=GUILD_ID,
        discord_id=UID_VET,
        nome_rp="Bruno Veterano",
        passaporte_id="101",
        patente_id=patentes["Ten."].id,
        cargo_interno_id=cargos["Piloto Veterano"].id,
        alterado_por_id=UID_CMD,
    )
    await config_repo.deactivate_cargo_interno(GUILD_ID, cargo_antigo.id)

    m_oficial, _, _ = await membro_repo.upsert_membro_direto(
        guild_id=GUILD_ID,
        discord_id=UID_OFICIAL,
        nome_rp="Carlos Oficial",
        passaporte_id="102",
        patente_id=patentes["1ºSgt."].id,
        cargo_interno_id=cargos["Piloto Oficial"].id,
        alterado_por_id=UID_CMD,
    )
    m_prob_cap, _, _ = await membro_repo.upsert_membro_direto(
        guild_id=GUILD_ID,
        discord_id=UID_PROB_CAP,
        nome_rp="Zeca Probatório",
        passaporte_id="103",
        patente_id=patentes["Cap."].id,
        cargo_interno_id=cargos["Piloto Probatório"].id,
        alterado_por_id=UID_CMD,
    )
    m_prob_sd, _, _ = await membro_repo.upsert_membro_direto(
        guild_id=GUILD_ID,
        discord_id=UID_PROB_SD,
        nome_rp="Alan Probatório",
        passaporte_id="104",
        patente_id=patentes["Sd."].id,
        cargo_interno_id=cargos["Piloto Probatório"].id,
        alterado_por_id=UID_CMD,
    )
    m_semcargo, _, _ = await membro_repo.upsert_membro_direto(
        guild_id=GUILD_ID,
        discord_id=UID_SEMCARGO,
        nome_rp="Daniel Sem Cargo",
        passaporte_id="105",
        patente_id=patentes["Cap."].id,
        cargo_interno_id=None,
        alterado_por_id=UID_CMD,
    )
    m_inativo, _, _ = await membro_repo.upsert_membro_direto(
        guild_id=GUILD_ID,
        discord_id=UID_INATIVO,
        nome_rp="Eduardo Ex-Piloto",
        passaporte_id="106",
        patente_id=patentes["Cb."].id,
        cargo_interno_id=cargos["Piloto"].id,
        alterado_por_id=UID_CMD,
    )
    await membro_repo.deactivate_membro(
        GUILD_ID, UID_INATIVO, alterado_por_id=UID_CMD, motivo="Pedido de desligamento"
    )

    # Ajusta criado_em distintos para testar tempo_desc / tempo_asc
    now = now_brt()
    created_map = {
        m_cmd.id: now - timedelta(days=90),
        m_vet.id: now - timedelta(days=60),
        m_oficial.id: now - timedelta(days=45),
        m_prob_cap.id: now - timedelta(days=20),
        m_prob_sd.id: now - timedelta(days=10),
        m_semcargo.id: now - timedelta(days=5),
        m_inativo.id: now - timedelta(days=120),
    }
    async with db.session() as session:
        for mid, dt in created_map.items():
            await session.execute(
                update(Membro).where(Membro.id == mid).values(criado_em=dt)
            )

    # Cria apreensões em diferentes datas/janelas
    ap1 = await ap_repo.create_apreensao(
        guild_id=GUILD_ID,
        registrado_por_id=UID_VET,
        veiculo="Kuruma",
        qru_ids=[qrus["Tráfico de Drogas"].id],
        participante_ids=[UID_VET, UID_CMD],
        apoio_ids=[apoios["COTE"].id],
        anexo_filename="foto1.png",
        anexo_url="https://cdn.discordapp.com/attachments/1/1/foto1.png",
        data_hora=now - timedelta(hours=2),
    )
    ap2 = await ap_repo.create_apreensao(
        guild_id=GUILD_ID,
        registrado_por_id=UID_VET,
        veiculo="kuruma",  # mesma viatura em lowercase para testar agrupamento
        qru_ids=[qrus["Tráfico de Drogas"].id, qrus["Roubo a ATM"].id],
        participante_ids=[UID_VET, UID_OFICIAL, UID_UNREG],
        apoio_ids=[apoios["RPM"].id],
        data_hora=now - timedelta(days=3),
    )
    ap3 = await ap_repo.create_apreensao(
        guild_id=GUILD_ID,
        registrado_por_id=UID_PROB_SD,
        veiculo="T20",
        qru_ids=[qrus["Roubo ao Banco Central"].id],
        participante_ids=[UID_PROB_SD, UID_VET],
        apoio_ids=[apoios["COTE"].id, apoios["GRAER"].id],
        data_hora=now - timedelta(days=12),
    )
    ap4 = await ap_repo.create_apreensao(
        guild_id=GUILD_ID,
        registrado_por_id=UID_CMD,
        veiculo="Elegy RH8",
        qru_ids=[qrus["Roubo a Caixa Registradora"].id],
        participante_ids=[UID_CMD],
        apoio_ids=[],
        data_hora=now - timedelta(days=45),
    )
    ap5_anulada = await ap_repo.create_apreensao(
        guild_id=GUILD_ID,
        registrado_por_id=UID_SEMCARGO,
        veiculo="Bati 801",
        qru_ids=[qrus["Tráfico de Drogas"].id],
        participante_ids=[UID_SEMCARGO],
        apoio_ids=[],
        data_hora=now - timedelta(hours=1),
    )
    await ap_repo.anular(
        GUILD_ID,
        ap5_anulada.numero_registro,
        anulada_por_id=UID_CMD,
        motivo="Duplicado no teste",
    )

    fake_members = {
        UID_CMD: DiscordMemberInfo(
            discord_id=UID_CMD,
            username="arthur_cmd",
            global_name="Arthur",
            nick="Cap. Arthur Comandante | 100",
            avatar_url="https://cdn.discordapp.com/avatars/900111222333444555/cmd.png",
        ),
        UID_VET: DiscordMemberInfo(
            discord_id=UID_VET,
            username="bruno_vet",
            global_name="Bruno",
            nick="Ten. Bruno Veterano | 101",
            avatar_url="https://cdn.discordapp.com/avatars/900111222333444556/vet.png",
        ),
        UID_UNREG: DiscordMemberInfo(
            discord_id=UID_UNREG,
            username="convidado_rp",
            global_name="Convidado RP",
            nick=None,
            avatar_url="https://cdn.discordapp.com/avatars/900111222333444999/unreg.png",
        ),
    }
    fake_sync = FakeDiscordSyncClient(
        members=fake_members,
        images={ap1.id: (b"\x89PNG\r\n\x1a\nFAKEPNG", "image/png")},
    )

    app = create_app(
        db=db,
        discord_sync=fake_sync,
        dev_guild_id=GUILD_ID,
        init_db_on_startup=False,
    )

    try:
        yield {
            "app": app,
            "db": db,
            "sync": fake_sync,
            "patentes": patentes,
            "cargos": cargos,
            "qrus": qrus,
            "apoios": apoios,
            "apreensoes": [ap1, ap2, ap3, ap4, ap5_anulada],
            "now": now,
        }
    finally:
        await db.close()


# =============================================================================
# 3. Testes de todos os endpoints da API
# =============================================================================


class TestDashboardAPI:
    @pytest.mark.asyncio
    async def test_meta_and_sync_discord(self, seeded_env: dict) -> None:
        app = seeded_env["app"]
        fake_sync: FakeDiscordSyncClient = seeded_env["sync"]

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.get("/api/meta")
            assert resp.status_code == 200
            data = resp.json()
            assert data["guild_id"] == str(GUILD_ID)
            assert data["guild_name"] == "G.A.R · 1º BPM Teste"
            assert data["total_pilotos_ativos"] == 6
            assert len(data["patentes"]) == 9
            assert data["patentes"][0]["sigla"] == "Cap."
            assert len(data["cargos_internos"]) == 8
            assert data["cargos_internos"][0]["nome"] == "Comandante"
            assert len(data["qrus"]) == 89
            assert data["qrus"][-1]["nome"] == "Outro"
            assert len(data["apoios"]) == 5

            sync_resp = await client.post("/api/sync-discord")
            assert sync_resp.status_code == 200
            assert sync_resp.json() == {"ok": True, "sincronizados": 3}
            assert fake_sync.sync_calls == 1

    @pytest.mark.asyncio
    async def test_dashboard_periods_and_metrics(self, seeded_env: dict) -> None:
        app = seeded_env["app"]
        now: datetime = seeded_env["now"]

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            # 24h: apenas ap1 ativa (+ ap5 anulada)
            r24 = await client.get("/api/dashboard?periodo=24h&inicio=&fim=")
            assert r24.status_code == 200
            d24 = r24.json()
            assert d24["periodo"]["tipo"] == "24h"
            assert d24["kpis"]["total_apreensoes"] == 1
            assert d24["kpis"]["total_apreensoes_anuladas"] == 1
            assert d24["kpis"]["total_pilotos_ativos"] == 6
            assert d24["kpis"]["total_pilotos_inativos"] == 1
            assert len(d24["serie_temporal"]) >= 24

            # 7d: ap1 + ap2 ativas (ap5 anulada)
            r7 = await client.get("/api/dashboard?periodo=7d")
            assert r7.status_code == 200
            d7 = r7.json()
            assert d7["kpis"]["total_apreensoes"] == 2
            assert d7["kpis"]["total_apreensoes_anuladas"] == 1
            assert d7["kpis"]["pilotos_com_apreensao"] == 3  # VET, CMD, OFICIAL (UNREG não entra no pool ativo)
            assert d7["kpis"]["taxa_atividade_pct"] == 50.0
            assert len(d7["serie_temporal"]) == 7
            # Veículos agrupados case-insensitive: Kuruma + kuruma = 2
            assert d7["por_veiculo"] == [{"veiculo": "Kuruma", "quantidade": 2}]
            # Top piloto na janela 7d é Bruno Veterano (2 apreensões) com discord_id string
            assert d7["top_pilotos"][0]["discord_id"] == str(UID_VET)
            assert d7["top_pilotos"][0]["total_apreensoes"] == 2
            assert isinstance(d7["top_pilotos"][0]["discord_id"], str)

            # 30d: ap1 + ap2 + ap3
            r30 = await client.get("/api/dashboard?periodo=30d")
            assert r30.status_code == 200
            assert r30.json()["kpis"]["total_apreensoes"] == 3

            # all: ap1 + ap2 + ap3 + ap4
            rall = await client.get("/api/dashboard?periodo=all")
            assert rall.status_code == 200
            dall = rall.json()
            assert dall["kpis"]["total_apreensoes"] == 4
            assert dall["periodo"]["inicio_iso"] is None
            assert dall["periodo"]["fim_iso"] is None

            # custom: apenas o dia de ap3 (12 dias atrás)
            target_day = (now - timedelta(days=12)).date().isoformat()
            rcust = await client.get(
                f"/api/dashboard?periodo=custom&inicio={target_day}&fim={target_day}"
            )
            assert rcust.status_code == 200
            dcust = rcust.json()
            assert dcust["kpis"]["total_apreensoes"] == 1
            assert dcust["por_veiculo"] == [{"veiculo": "T20", "quantidade": 1}]

    @pytest.mark.asyncio
    async def test_pilotos_hierarchy_sorting_filters_and_search(self, seeded_env: dict) -> None:
        app = seeded_env["app"]
        cargos = seeded_env["cargos"]
        patentes = seeded_env["patentes"]

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            # 1) Hierarquia padrão (cargo_interno DESC -> patente DESC -> nome ASC; sem cargo por último!)
            resp = await client.get(
                "/api/pilotos?q=&ordenar=hierarquia&cargo_id=&patente_id=&status=ativos"
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["total"] == 6
            ids_order = [p["discord_id"] for p in data["pilotos"]]
            assert ids_order == [
                str(UID_CMD),       # Comandante (50)
                str(UID_VET),       # Piloto Veterano (40)
                str(UID_OFICIAL),   # Piloto Oficial (30)
                str(UID_PROB_CAP),  # Piloto Probatório (10) + Cap. (80)
                str(UID_PROB_SD),   # Piloto Probatório (10) + Sd. (10)
                str(UID_SEMCARGO),  # Sem cargo (por último mesmo sendo Cap.!)
            ]
            # Valida que stats exclui a apreensão anulada de UID_SEMCARGO
            sem_cargo_row = data["pilotos"][-1]
            assert sem_cargo_row["stats"]["total"] == 0

            # 2) nome_asc e nome_desc
            r_asc = await client.get("/api/pilotos?ordenar=nome_asc")
            nomes_asc = [p["nome_rp"] for p in r_asc.json()["pilotos"]]
            assert nomes_asc == sorted(nomes_asc)

            r_desc = await client.get("/api/pilotos?ordenar=nome_desc")
            nomes_desc = [p["nome_rp"] for p in r_desc.json()["pilotos"]]
            assert nomes_desc == sorted(nomes_desc, reverse=True)

            # 3) tempo_desc (mais antigo primeiro) e tempo_asc (mais recente primeiro)
            r_tdesc = await client.get("/api/pilotos?ordenar=tempo_desc")
            assert r_tdesc.json()["pilotos"][0]["discord_id"] == str(UID_CMD)
            assert r_tdesc.json()["pilotos"][-1]["discord_id"] == str(UID_SEMCARGO)

            r_tasc = await client.get("/api/pilotos?ordenar=tempo_asc")
            assert r_tasc.json()["pilotos"][0]["discord_id"] == str(UID_SEMCARGO)
            assert r_tasc.json()["pilotos"][-1]["discord_id"] == str(UID_CMD)

            # 4) apreensoes (Bruno Veterano tem 3 ativas -> 1º lugar)
            r_ap = await client.get("/api/pilotos?ordenar=apreensoes")
            assert r_ap.json()["pilotos"][0]["discord_id"] == str(UID_VET)
            assert r_ap.json()["pilotos"][0]["stats"]["total"] == 3

            # 5) cargo
            r_cg = await client.get("/api/pilotos?ordenar=cargo")
            assert r_cg.json()["pilotos"][0]["discord_id"] == str(UID_CMD)
            assert r_cg.json()["pilotos"][-1]["discord_id"] == str(UID_SEMCARGO)

            # 6) Busca sem acento + filtros cargo_id, patente_id, status
            r_search = await client.get("/api/pilotos?q=probatorio")
            assert r_search.json()["total"] == 2

            r_cargo = await client.get(
                f"/api/pilotos?cargo_id={cargos['Piloto Veterano'].id}"
            )
            assert r_cargo.json()["total"] == 1
            assert r_cargo.json()["pilotos"][0]["discord_id"] == str(UID_VET)

            r_pat = await client.get(f"/api/pilotos?patente_id={patentes['Cap.'].id}")
            assert r_pat.json()["total"] == 3

            r_inativos = await client.get("/api/pilotos?status=inativos")
            assert r_inativos.json()["total"] == 1
            assert r_inativos.json()["pilotos"][0]["discord_id"] == str(UID_INATIVO)

            r_todos = await client.get("/api/pilotos?status=todos")
            assert r_todos.json()["total"] == 7

    @pytest.mark.asyncio
    async def test_piloto_detail_registered_unregistered_and_404(
        self, seeded_env: dict
    ) -> None:
        app = seeded_env["app"]
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            # Piloto cadastrado com histórico incluindo cargo soft-deleted
            r_vet = await client.get(f"/api/pilotos/{UID_VET}")
            assert r_vet.status_code == 200
            d_vet = r_vet.json()
            assert d_vet["piloto"]["discord_id"] == str(UID_VET)
            assert d_vet["piloto"]["stats"]["total"] == 3
            assert d_vet["ranking_posicao"] == 1
            assert d_vet["ranking_total"] == 6
            assert len(d_vet["serie_30d"]) == 30
            assert len(d_vet["top_qrus"]) >= 2
            assert len(d_vet["top_veiculos"]) == 2
            assert len(d_vet["historico_cargos"]) == 2
            # Cargo soft-deleted "Operador Antigo" continua resolvido no histórico!
            hist_cargos_nomes = {
                h["cargo_anterior"] for h in d_vet["historico_cargos"] if h["cargo_anterior"]
            } | {h["cargo_novo"] for h in d_vet["historico_cargos"] if h["cargo_novo"]}
            assert "Operador Antigo" in hist_cargos_nomes
            assert "Piloto Veterano" in hist_cargos_nomes
            assert len(d_vet["apreensoes"]) == 3

            # Participante não cadastrado em membros
            r_unreg = await client.get(f"/api/pilotos/{UID_UNREG}")
            assert r_unreg.status_code == 200
            d_unreg = r_unreg.json()
            assert d_unreg["piloto"]["cadastrado"] is False
            assert d_unreg["piloto"]["ativo"] is False
            assert d_unreg["piloto"]["nome_rp"] == "Convidado RP"
            assert d_unreg["piloto"]["stats"]["total"] == 1

            # Inexistente -> 404
            r_404 = await client.get("/api/pilotos/123456789012345678")
            assert r_404.status_code == 404

            # Não numérico -> 400
            r_400 = await client.get("/api/pilotos/nao-numerico")
            assert r_400.status_code == 400

    @pytest.mark.asyncio
    async def test_apreensoes_list_detail_and_photo(self, seeded_env: dict) -> None:
        app = seeded_env["app"]
        qrus = seeded_env["qrus"]
        apoios = seeded_env["apoios"]
        ap1, ap2, _ap3, _ap4, ap5 = seeded_env["apreensoes"]

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            # Padrão: status=ativa, periodo=all -> 4 registros
            r_all = await client.get(
                "/api/apreensoes?q=&periodo=all&inicio=&fim=&qru_id=&apoio_id=&status=ativa&com_foto=&piloto_id="
            )
            assert r_all.status_code == 200
            assert r_all.json()["total"] == 4

            # Filtro por status=anulada
            r_anul = await client.get("/api/apreensoes?status=anulada")
            assert r_anul.json()["total"] == 1
            assert r_anul.json()["apreensoes"][0]["motivo_anulacao"] == "Duplicado no teste"

            # Filtro por com_foto=true / false
            r_foto = await client.get("/api/apreensoes?com_foto=true")
            assert r_foto.json()["total"] == 1
            assert r_foto.json()["apreensoes"][0]["id"] == ap1.id
            assert r_foto.json()["apreensoes"][0]["foto_url"] == f"/api/apreensoes/{ap1.id}/foto"

            r_sem_foto = await client.get("/api/apreensoes?com_foto=false")
            assert r_sem_foto.json()["total"] == 3

            # Filtros por qru_id, apoio_id, piloto_id e busca q
            r_qru = await client.get(f"/api/apreensoes?qru_id={qrus['Tráfico de Drogas'].id}")
            assert r_qru.json()["total"] == 2

            r_apoio = await client.get(f"/api/apreensoes?apoio_id={apoios['GRAER'].id}")
            assert r_apoio.json()["total"] == 1
            assert r_apoio.json()["apreensoes"][0]["veiculo"] == "T20"

            r_pil = await client.get(f"/api/apreensoes?piloto_id={UID_CMD}")
            assert r_pil.json()["total"] == 2

            r_q = await client.get("/api/apreensoes?q=Elegy")
            assert r_q.json()["total"] == 1

            # Detalhe único + 404
            r_det = await client.get(f"/api/apreensoes/{ap1.id}")
            assert r_det.status_code == 200
            assert r_det.json()["codigo"] == f"#{ap1.numero_registro:04d}"

            r_det_404 = await client.get("/api/apreensoes/99999")
            assert r_det_404.status_code == 404

            # Foto real (mockada) + 404 quando sem foto
            r_img = await client.get(f"/api/apreensoes/{ap1.id}/foto")
            assert r_img.status_code == 200
            assert r_img.headers["content-type"].startswith("image/png")
            assert r_img.content.startswith(b"\x89PNG")

            r_no_img = await client.get(f"/api/apreensoes/{ap2.id}/foto")
            assert r_no_img.status_code == 404

    @pytest.mark.asyncio
    async def test_relatorios_gerar_and_salvos_crud(self, seeded_env: dict) -> None:
        app = seeded_env["app"]
        cargos = seeded_env["cargos"]
        qrus = seeded_env["qrus"]
        apoios = seeded_env["apoios"]

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            # 1) Gerar relatório geral (all)
            r_gen = await client.post(
                "/api/relatorios/gerar",
                json={"periodo": "all", "categoria": "geral", "filtro_id": None},
            )
            assert r_gen.status_code == 200
            payload = r_gen.json()
            assert payload["categoria"] == "geral"
            assert payload["kpis"]["total_apreensoes"] == 4
            assert len(payload["ranking"]) >= 4
            assert len(payload["apreensoes"]) == 4

            # 2) Gerar relatório por piloto
            r_pil = await client.post(
                "/api/relatorios/gerar",
                json={"periodo": "all", "categoria": "piloto", "filtro_id": str(UID_VET)},
            )
            assert r_pil.status_code == 200
            assert r_pil.json()["kpis"]["total_apreensoes"] == 3
            assert "Bruno Veterano" in r_pil.json()["filtro_label"]

            # 3) Gerar relatório por cargo
            r_cg = await client.post(
                "/api/relatorios/gerar",
                json={
                    "periodo": "all",
                    "categoria": "cargo",
                    "filtro_id": str(cargos["Comandante"].id),
                },
            )
            assert r_cg.status_code == 200
            assert r_cg.json()["filtro_label"] == "Comandante"
            assert r_cg.json()["kpis"]["total_apreensoes"] == 2

            # 4) Gerar relatório por QRU
            r_qru = await client.post(
                "/api/relatorios/gerar",
                json={
                    "periodo": "all",
                    "categoria": "qru",
                    "filtro_id": str(qrus["Tráfico de Drogas"].id),
                },
            )
            assert r_qru.status_code == 200
            assert r_qru.json()["kpis"]["total_apreensoes"] == 2

            # 5) Gerar relatório por Apoio
            r_ap = await client.post(
                "/api/relatorios/gerar",
                json={
                    "periodo": "all",
                    "categoria": "apoio",
                    "filtro_id": str(apoios["COTE"].id),
                },
            )
            assert r_ap.status_code == 200
            assert r_ap.json()["kpis"]["total_apreensoes"] == 2

            # Categoria inválida -> 400
            r_bad = await client.post(
                "/api/relatorios/gerar",
                json={"periodo": "7d", "categoria": "invalida"},
            )
            assert r_bad.status_code == 400

            # 6) CRUD completo de /api/relatorios/salvos
            r_empty = await client.get("/api/relatorios/salvos")
            assert r_empty.status_code == 200
            assert r_empty.json() == {"total": 0, "relatorios": []}

            r_save = await client.post(
                "/api/relatorios/salvos",
                json={
                    "titulo": "Fechamento Geral Q4",
                    "categoria": "geral",
                    "filtro_label": payload["filtro_label"],
                    "periodo_label": payload["periodo"]["label"],
                    "inicio_iso": payload["periodo"]["inicio_iso"],
                    "fim_iso": payload["periodo"]["fim_iso"],
                    "payload": payload,
                },
            )
            assert r_save.status_code == 201
            saved = r_save.json()
            saved_id = saved["id"]
            assert saved["titulo"] == "Fechamento Geral Q4"
            assert saved["total_apreensoes"] == 4
            assert saved["payload"]["kpis"]["total_apreensoes"] == 4

            # Listagem + busca
            r_list = await client.get("/api/relatorios/salvos?q=fechamento")
            assert r_list.status_code == 200
            assert r_list.json()["total"] == 1
            assert r_list.json()["relatorios"][0]["id"] == saved_id

            r_list_none = await client.get("/api/relatorios/salvos?q=inexistente")
            assert r_list_none.json()["total"] == 0

            # Get individual
            r_get = await client.get(f"/api/relatorios/salvos/{saved_id}")
            assert r_get.status_code == 200
            assert r_get.json()["payload"]["categoria"] == "geral"

            # Delete + 404 posterior
            r_del = await client.delete(f"/api/relatorios/salvos/{saved_id}")
            assert r_del.status_code == 200
            assert r_del.json() == {"ok": True}

            assert (await client.get(f"/api/relatorios/salvos/{saved_id}")).status_code == 404
            assert (await client.delete(f"/api/relatorios/salvos/{saved_id}")).status_code == 404

    @pytest.mark.asyncio
    async def test_static_assets_and_spa_fallback(
        self, seeded_env: dict, tmp_path: Path
    ) -> None:
        dist_dir = tmp_path / "dist"
        (dist_dir / "assets").mkdir(parents=True)
        (dist_dir / "index.html").write_text("<html><body>GAR SPA</body></html>", encoding="utf-8")
        (dist_dir / "assets" / "bundle-test.js").write_text("console.log('ok');", encoding="utf-8")

        app = create_app(
            db=seeded_env["db"],
            discord_sync=seeded_env["sync"],
            dev_guild_id=GUILD_ID,
            init_db_on_startup=False,
            dist_dir=dist_dir,
        )
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            # Asset oficial do projeto em assets/
            r_logo = await client.get("/assets/logo_gar.png")
            assert r_logo.status_code == 200
            assert r_logo.headers["content-type"].startswith("image/png")

            # Asset do bundle Vite em dashboard/dist/assets/
            r_js = await client.get("/assets/bundle-test.js")
            assert r_js.status_code == 200
            assert "console.log('ok')" in r_js.text

            # Fallback SPA em rotas React Router
            r_spa = await client.get("/pilotos/123456")
            assert r_spa.status_code == 200
            assert "GAR SPA" in r_spa.text

            # Rota desconhecida sob /api/ nunca cai no SPA
            r_api_404 = await client.get("/api/nao-existe")
            assert r_api_404.status_code == 404

            # CORS habilitado para o dev server Vite (localhost:5173)
            r_cors = await client.options(
                "/api/meta",
                headers={
                    "Origin": "http://localhost:5173",
                    "Access-Control-Request-Method": "GET",
                },
            )
            assert r_cors.status_code == 200
            assert r_cors.headers.get("access-control-allow-origin") == "http://localhost:5173"

    @pytest.mark.asyncio
    async def test_outro_custom_crime_display_and_aggregation(self, seeded_env: dict) -> None:
        app = seeded_env["app"]
        db: DatabaseManager = seeded_env["db"]
        qrus = seeded_env["qrus"]
        now: datetime = seeded_env["now"]

        ap_repo = ApreensaoRepository(db)
        ap_outro = await ap_repo.create_apreensao(
            guild_id=GUILD_ID,
            registrado_por_id=UID_CMD,
            veiculo="Zentorno",
            qru_ids=[qrus["Outro"].id],
            participante_ids=[UID_CMD],
            apoio_ids=[],
            data_hora=now - timedelta(hours=3),
            qru_outro="Sequestro relâmpago",
        )

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            # qru_outro aparece resolvido em /api/apreensoes, busca textual e /api/dashboard
            r_ap = await client.get(f"/api/apreensoes/{ap_outro.id}")
            assert r_ap.status_code == 200
            assert r_ap.json()["qrus"] == ["Sequestro relâmpago"]
            assert r_ap.json()["qru_outro"] == "Sequestro relâmpago"

            r_search = await client.get("/api/apreensoes?q=relampago")
            assert r_search.status_code == 200
            assert any(item["id"] == ap_outro.id for item in r_search.json()["apreensoes"])

            r_dash = await client.get("/api/dashboard?periodo=24h")
            assert r_dash.status_code == 200
            qru_names = [q["nome"] for q in r_dash.json()["por_qru"]]
            assert "Sequestro relâmpago" in qru_names
            assert "Outro" not in qru_names


# =============================================================================
# 4. Smoke test somente leitura no gar_bot.db real (0 escritas, 0 rede)
# =============================================================================


@pytest.mark.asyncio
async def test_real_gar_bot_db_read_only_smoke() -> None:
    db_path = PROJECT_ROOT / "gar_bot.db"
    if not db_path.is_file():
        pytest.skip("gar_bot.db não encontrado localmente.")

    # Abre gar_bot.db estritamente em modo somente leitura via SQLite URI
    encoded_path = quote(db_path.resolve().as_posix(), safe="/:")
    ro_url = f"sqlite+aiosqlite:///file:{encoded_path}?mode=ro&uri=true"
    db = DatabaseManager(ro_url)
    offline_sync = DiscordSyncClient(token="")

    app = create_app(
        db=db,
        discord_sync=offline_sync,
        dev_guild_id=None,
        init_db_on_startup=False,
    )
    try:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            r_meta = await client.get("/api/meta")
            assert r_meta.status_code == 200
            meta = r_meta.json()
            assert meta["guild_id"].isdigit()
            assert meta["total_pilotos_ativos"] >= 0

            r_dash = await client.get("/api/dashboard?periodo=all")
            assert r_dash.status_code == 200
            dash = r_dash.json()
            assert dash["kpis"]["total_apreensoes"] >= 0

            r_pil = await client.get("/api/pilotos?ordenar=hierarquia")
            assert r_pil.status_code == 200
            pilotos = r_pil.json()["pilotos"]
            if pilotos:
                first_uid = pilotos[0]["discord_id"]
                r_detail = await client.get(f"/api/pilotos/{first_uid}")
                assert r_detail.status_code == 200
                assert r_detail.json()["piloto"]["discord_id"] == first_uid

            r_ap = await client.get("/api/apreensoes?status=todas")
            assert r_ap.status_code == 200
            apreensoes = r_ap.json()["apreensoes"]
            if apreensoes:
                first_ap_id = apreensoes[0]["id"]
                r_ap_det = await client.get(f"/api/apreensoes/{first_ap_id}")
                assert r_ap_det.status_code == 200

            r_rep = await client.post(
                "/api/relatorios/gerar",
                json={"periodo": "all", "categoria": "geral"},
            )
            assert r_rep.status_code == 200
            assert "kpis" in r_rep.json()

            r_salvos = await client.get("/api/relatorios/salvos")
            assert r_salvos.status_code == 200
            assert "relatorios" in r_salvos.json()
    finally:
        await offline_sync.close()
        await db.close()
