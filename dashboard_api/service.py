from __future__ import annotations

import json
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import selectinload

from core.nickname import format_nickname
from core.time_utils import (
    BRT,
    UTC,
    current_week_bounds,
    ensure_utc,
    format_brt,
    format_week_label,
    now_brt,
    now_utc,
    previous_week_bounds,
    to_brt,
)
from dashboard_api.discord_sync import (
    DiscordMemberInfo,
    DiscordSyncClient,
    default_discord_avatar_url,
)
from database.engine import DatabaseManager
from database.models import (
    Apreensao,
    ApreensaoApoio,
    ApreensaoQru,
    CargoInterno,
    GrupamentoApoio,
    GuildConfig,
    HistoricoCargo,
    Membro,
    Patente,
    QruTipo,
    RelatorioSalvo,
)

VALID_PERIODS = frozenset({"24h", "7d", "30d", "all", "custom", "semana", "semana_anterior"})
VALID_REPORT_CATEGORIES = frozenset({"geral", "piloto", "cargo", "qru", "apoio"})
DEFAULT_GUILD_DISPLAY_NAME = "G.A.R · 1º BPM"


class NotFoundError(LookupError):
    """Recurso solicitado não existe."""


class BadRequestError(ValueError):
    """Parâmetro ou payload inválido enviado pelo cliente."""


@dataclass(frozen=True)
class PeriodSpec:
    tipo: str
    label: str
    start_utc: Optional[datetime]
    end_utc: Optional[datetime]
    inicio_iso: Optional[str]
    fim_iso: Optional[str]
    hourly: bool = False

    def to_dict(self) -> dict[str, Any]:
        return {
            "tipo": self.tipo,
            "label": self.label,
            "inicio_iso": self.inicio_iso,
            "fim_iso": self.fim_iso,
        }


def _normalize_search(text: Optional[str]) -> str:
    if not text:
        return ""
    nfkd = unicodedata.normalize("NFKD", text)
    stripped = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    return " ".join(stripped.lower().split())


def _parse_brt_date(raw: str, field_name: str) -> date:
    cleaned = raw.strip()
    try:
        if len(cleaned) == 10:
            return date.fromisoformat(cleaned)
        parsed = datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
        if parsed.tzinfo is not None:
            return parsed.astimezone(BRT).date()
        return parsed.date()
    except ValueError as exc:
        raise BadRequestError(
            f"Data inválida em '{field_name}': use o formato YYYY-MM-DD."
        ) from exc


def resolve_period(
    periodo: str = "7d",
    inicio: Optional[str] = None,
    fim: Optional[str] = None,
    *,
    ref_now_brt: Optional[datetime] = None,
) -> PeriodSpec:
    tipo = (periodo or "7d").strip().lower()
    if tipo not in VALID_PERIODS:
        raise BadRequestError(
            f"Período inválido '{periodo}'. Use: 24h, 7d, 30d, all ou custom."
        )

    now = ref_now_brt.astimezone(BRT) if ref_now_brt is not None else now_brt()
    today_start_brt = now.replace(hour=0, minute=0, second=0, microsecond=0)
    tomorrow_start_brt = today_start_brt + timedelta(days=1)

    if tipo == "24h":
        start_brt = now - timedelta(hours=24)
        end_brt = now + timedelta(seconds=1)
        return PeriodSpec(
            tipo="24h",
            label="Últimas 24 horas",
            start_utc=start_brt.astimezone(UTC),
            end_utc=end_brt.astimezone(UTC),
            inicio_iso=start_brt.date().isoformat(),
            fim_iso=now.date().isoformat(),
            hourly=True,
        )

    if tipo == "7d":
        start_brt = today_start_brt - timedelta(days=6)
        return PeriodSpec(
            tipo="7d",
            label="Últimos 7 dias",
            start_utc=start_brt.astimezone(UTC),
            end_utc=tomorrow_start_brt.astimezone(UTC),
            inicio_iso=start_brt.date().isoformat(),
            fim_iso=today_start_brt.date().isoformat(),
        )

    if tipo == "30d":
        start_brt = today_start_brt - timedelta(days=29)
        return PeriodSpec(
            tipo="30d",
            label="Últimos 30 dias",
            start_utc=start_brt.astimezone(UTC),
            end_utc=tomorrow_start_brt.astimezone(UTC),
            inicio_iso=start_brt.date().isoformat(),
            fim_iso=today_start_brt.date().isoformat(),
        )

    if tipo == "semana":
        start_utc, end_utc = current_week_bounds(now)
        end_inclusive = (to_brt(end_utc) - timedelta(seconds=1)).date()
        return PeriodSpec(
            tipo="semana",
            label=f"Semana atual ({format_week_label(start_utc, end_utc)})",
            start_utc=start_utc,
            end_utc=end_utc,
            inicio_iso=to_brt(start_utc).date().isoformat(),
            fim_iso=end_inclusive.isoformat(),
        )

    if tipo == "semana_anterior":
        start_utc, end_utc = previous_week_bounds(now)
        end_inclusive = (to_brt(end_utc) - timedelta(seconds=1)).date()
        return PeriodSpec(
            tipo="semana_anterior",
            label=f"Semana anterior ({format_week_label(start_utc, end_utc)})",
            start_utc=start_utc,
            end_utc=end_utc,
            inicio_iso=to_brt(start_utc).date().isoformat(),
            fim_iso=end_inclusive.isoformat(),
        )

    if tipo == "custom":
        clean_inicio = (inicio or "").strip()
        clean_fim = (fim or "").strip()
        if not clean_inicio and not clean_fim:
            start_brt = today_start_brt - timedelta(days=6)
            return PeriodSpec(
                tipo="custom",
                label="Últimos 7 dias",
                start_utc=start_brt.astimezone(UTC),
                end_utc=tomorrow_start_brt.astimezone(UTC),
                inicio_iso=start_brt.date().isoformat(),
                fim_iso=today_start_brt.date().isoformat(),
            )

        start_d = _parse_brt_date(clean_inicio, "inicio") if clean_inicio else None
        end_d = _parse_brt_date(clean_fim, "fim") if clean_fim else None

        if start_d is None and end_d is not None:
            start_d = end_d
        elif end_d is None and start_d is not None:
            end_d = today_start_brt.date()

        assert start_d is not None and end_d is not None
        if start_d > end_d:
            start_d, end_d = end_d, start_d

        start_brt = datetime(start_d.year, start_d.month, start_d.day, 0, 0, 0, tzinfo=BRT)
        end_exclusive_brt = datetime(
            end_d.year, end_d.month, end_d.day, 0, 0, 0, tzinfo=BRT
        ) + timedelta(days=1)

        label = (
            start_d.strftime("%d/%m/%Y")
            if start_d == end_d
            else f"{start_d:%d/%m/%Y} a {end_d:%d/%m/%Y}"
        )
        return PeriodSpec(
            tipo="custom",
            label=label,
            start_utc=start_brt.astimezone(UTC),
            end_utc=end_exclusive_brt.astimezone(UTC),
            inicio_iso=start_d.isoformat(),
            fim_iso=end_d.isoformat(),
        )

    # tipo == "all"
    return PeriodSpec(
        tipo="all",
        label="Todo o período",
        start_utc=None,
        end_utc=None,
        inicio_iso=None,
        fim_iso=None,
    )


def _in_period(dt: datetime, period: PeriodSpec) -> bool:
    dt_utc = ensure_utc(dt)
    if period.start_utc is not None and dt_utc < period.start_utc:
        return False
    if period.end_utc is not None and dt_utc >= period.end_utc:
        return False
    return True


def _pilot_hierarchy_key(m: Membro) -> tuple[int, int, int, int, str, int]:
    has_cargo_rank = 0 if m.cargo_interno is not None else 1
    cargo_ordem = m.cargo_interno.ordem if m.cargo_interno is not None else 0
    has_patente_rank = 0 if m.patente is not None else 1
    patente_ordem = m.patente.ordem if m.patente is not None else 0
    return (
        has_cargo_rank,
        -cargo_ordem,
        has_patente_rank,
        -patente_ordem,
        _normalize_search(m.nome_rp),
        m.discord_id,
    )


def _participant_ids(ap: Apreensao) -> list[int]:
    ids = [p.discord_id for p in ap.participantes]
    return ids if ids else [ap.registrado_por_id]


def _aggregate_vehicles(apreensoes: list[Apreensao], limit: Optional[int] = None) -> list[dict[str, Any]]:
    counts: Counter[str] = Counter()
    casing_counts: dict[str, Counter[str]] = defaultdict(Counter)

    for ap in apreensoes:
        cleaned = " ".join((ap.veiculo or "").strip().split())
        if not cleaned:
            continue
        key = _normalize_search(cleaned)
        counts[key] += 1
        casing_counts[key][cleaned] += 1

    items: list[dict[str, Any]] = []
    for key, total in counts.items():
        best_label = sorted(
            casing_counts[key].items(),
            key=lambda kv: (-kv[1], kv[0]),
        )[0][0]
        items.append({"veiculo": best_label, "quantidade": int(total)})

    items.sort(key=lambda item: (-item["quantidade"], _normalize_search(item["veiculo"])))
    if limit is not None:
        return items[:limit]
    return items


def _resolve_apreensao_qru_labels(ap: Apreensao) -> list[str]:
    custom = (getattr(ap, "qru_outro", None) or "").strip()
    labels: list[str] = []
    seen: set[str] = set()
    for rel in ap.qrus:
        if rel.qru_tipo is None:
            continue
        raw_name = rel.qru_tipo.nome.strip()
        label = custom if raw_name.lower() == "outro" and custom else raw_name
        key = _normalize_search(label)
        if label and key not in seen:
            seen.add(key)
            labels.append(label)
    if not labels and custom:
        labels.append(custom)
    return labels


def _aggregate_qrus(apreensoes: list[Apreensao]) -> list[dict[str, Any]]:
    counts: Counter[str] = Counter()
    casing_counts: dict[str, Counter[str]] = defaultdict(Counter)
    for ap in apreensoes:
        for label in _resolve_apreensao_qru_labels(ap):
            key = _normalize_search(label)
            counts[key] += 1
            casing_counts[key][label] += 1
    items: list[dict[str, Any]] = []
    for key, qty in counts.items():
        best_label = sorted(
            casing_counts[key].items(),
            key=lambda kv: (-kv[1], kv[0]),
        )[0][0]
        items.append({"nome": best_label, "quantidade": int(qty)})
    items.sort(key=lambda item: (-item["quantidade"], _normalize_search(item["nome"])))
    return items


def _aggregate_apoios(apreensoes: list[Apreensao]) -> list[dict[str, Any]]:
    counts: Counter[str] = Counter()
    for ap in apreensoes:
        for rel in ap.apoios:
            if rel.grupamento is not None:
                counts[rel.grupamento.nome] += 1
    return [
        {"nome": nome, "quantidade": int(qty)}
        for nome, qty in sorted(counts.items(), key=lambda kv: (-kv[1], _normalize_search(kv[0])))
    ]


def _build_time_series(
    apreensoes: list[Apreensao],
    period: PeriodSpec,
    *,
    ref_now_brt: Optional[datetime] = None,
) -> list[dict[str, Any]]:
    now = ref_now_brt.astimezone(BRT) if ref_now_brt is not None else now_brt()

    if period.hourly and period.start_utc is not None:
        start_hour = to_brt(period.start_utc).replace(minute=0, second=0, microsecond=0)
        end_hour = now.replace(minute=0, second=0, microsecond=0)
        hour_counts: Counter[datetime] = Counter()
        for ap in apreensoes:
            dt_hour = to_brt(ap.data_hora).replace(minute=0, second=0, microsecond=0)
            hour_counts[dt_hour] += 1

        points: list[dict[str, Any]] = []
        cursor = start_hour
        while cursor <= end_hour:
            points.append(
                {
                    "data": cursor.strftime("%H:00"),
                    "iso": cursor.isoformat(),
                    "quantidade": int(hour_counts.get(cursor, 0)),
                }
            )
            cursor += timedelta(hours=1)
        return points

    day_counts: Counter[date] = Counter()
    for ap in apreensoes:
        day_counts[to_brt(ap.data_hora).date()] += 1

    if period.start_utc is not None and period.end_utc is not None:
        start_d = to_brt(period.start_utc).date()
        end_d = (to_brt(period.end_utc) - timedelta(seconds=1)).date()
    elif day_counts:
        start_d = min(day_counts.keys())
        end_d = max(now.date(), max(day_counts.keys()))
    else:
        end_d = now.date()
        start_d = end_d - timedelta(days=6)

    span_days = (end_d - start_d).days
    if span_days > 366:
        return [
            {
                "data": d.strftime("%d/%m/%Y"),
                "iso": d.isoformat(),
                "quantidade": int(day_counts[d]),
            }
            for d in sorted(day_counts.keys())
        ]

    points = []
    cursor_d = start_d
    while cursor_d <= end_d:
        points.append(
            {
                "data": cursor_d.strftime("%d/%m"),
                "iso": cursor_d.isoformat(),
                "quantidade": int(day_counts.get(cursor_d, 0)),
            }
        )
        cursor_d += timedelta(days=1)
    return points


class DashboardService:
    """Camada de serviço para métricas, listagens e relatórios do Dashboard Web G.A.R."""

    def __init__(
        self,
        db: DatabaseManager,
        discord_sync: DiscordSyncClient,
        *,
        dev_guild_id: Optional[int] = None,
    ) -> None:
        self.db = db
        self.discord_sync = discord_sync
        self.dev_guild_id = dev_guild_id
        self._resolved_guild_id: Optional[int] = None

    async def resolve_guild_id(self) -> int:
        if self._resolved_guild_id is not None:
            return self._resolved_guild_id

        async with self.db.session() as session:
            if self.dev_guild_id is not None:
                found = await session.scalar(
                    select(GuildConfig.guild_id).where(
                        GuildConfig.guild_id == self.dev_guild_id
                    )
                )
                if found is not None:
                    self._resolved_guild_id = int(found)
                    return self._resolved_guild_id

            first = await session.scalar(
                select(GuildConfig.guild_id)
                .order_by(GuildConfig.criado_em.asc(), GuildConfig.guild_id.asc())
                .limit(1)
            )
            if first is not None:
                self._resolved_guild_id = int(first)
                return self._resolved_guild_id

        if self.dev_guild_id is not None:
            return self.dev_guild_id

        raise NotFoundError("Nenhum servidor configurado no banco de dados.")

    def _avatar_for(
        self, discord_id: int, discord_members: dict[int, DiscordMemberInfo]
    ) -> str:
        info = discord_members.get(discord_id)
        if info is not None:
            return info.avatar_url
        return default_discord_avatar_url(discord_id)

    def _apelido_oficial(
        self,
        discord_id: int,
        membro: Optional[Membro],
        discord_members: dict[int, DiscordMemberInfo],
    ) -> str:
        if membro is not None:
            sigla = membro.patente.sigla if membro.patente else ""
            return format_nickname(sigla, membro.nome_rp, membro.passaporte_id)
        info = discord_members.get(discord_id)
        if info is not None:
            return info.display_name
        return f"Usuário {discord_id}"

    def _serialize_patente(self, patente: Optional[Patente]) -> Optional[dict[str, Any]]:
        if patente is None:
            return None
        return {
            "id": patente.id,
            "nome": patente.nome,
            "sigla": patente.sigla,
            "ordem": patente.ordem,
        }

    def _serialize_cargo(self, cargo: Optional[CargoInterno]) -> Optional[dict[str, Any]]:
        if cargo is None:
            return None
        return {
            "id": cargo.id,
            "nome": cargo.nome,
            "ordem": cargo.ordem,
        }

    def _serialize_apreensao(
        self,
        ap: Apreensao,
        membros_by_discord: dict[int, Membro],
        discord_members: dict[int, DiscordMemberInfo],
    ) -> dict[str, Any]:
        tem_foto = bool(ap.anexo_url or ap.anexo_filename)
        reg_id = ap.registrado_por_id
        reg_membro = membros_by_discord.get(reg_id)

        part_list: list[dict[str, Any]] = []
        for uid in _participant_ids(ap):
            m = membros_by_discord.get(uid)
            part_list.append(
                {
                    "discord_id": str(uid),
                    "apelido": self._apelido_oficial(uid, m, discord_members),
                    "patente_sigla": m.patente.sigla if (m and m.patente) else None,
                    "cargo_interno": (
                        m.cargo_interno.nome if (m and m.cargo_interno) else None
                    ),
                    "avatar_url": self._avatar_for(uid, discord_members),
                    "cadastrado": m is not None,
                }
            )

        return {
            "id": ap.id,
            "numero_registro": ap.numero_registro,
            "codigo": f"#{ap.numero_registro:04d}",
            "veiculo": ap.veiculo,
            "data_hora": ensure_utc(ap.data_hora).isoformat(),
            "data_brt": format_brt(ap.data_hora),
            "status": ap.status,
            "tem_foto": tem_foto,
            "foto_url": f"/api/apreensoes/{ap.id}/foto" if tem_foto else None,
            "qrus": _resolve_apreensao_qru_labels(ap),
            "qru_outro": ap.qru_outro,
            "apoios": [a.grupamento.nome for a in ap.apoios if a.grupamento is not None],
            "registrado_por": {
                "discord_id": str(reg_id),
                "apelido": self._apelido_oficial(reg_id, reg_membro, discord_members),
                "avatar_url": self._avatar_for(reg_id, discord_members),
            },
            "participantes": part_list,
            "motivo_anulacao": ap.motivo_anulacao,
        }

    def _compute_pilot_stats_map(
        self,
        apreensoes_ativas: list[Apreensao],
        *,
        ref_now_brt: Optional[datetime] = None,
    ) -> dict[int, dict[str, int]]:
        now = ref_now_brt.astimezone(BRT) if ref_now_brt is not None else now_brt()
        today_start_utc = now.replace(hour=0, minute=0, second=0, microsecond=0).astimezone(UTC)
        tomorrow_start_utc = (
            now.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)
        ).astimezone(UTC)
        week_start_utc, week_end_utc = current_week_bounds(now)
        month_start_utc = (
            now.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=29)
        ).astimezone(UTC)

        stats: dict[int, dict[str, int]] = defaultdict(
            lambda: {"hoje": 0, "semana": 0, "mes_30d": 0, "total": 0}
        )
        for ap in apreensoes_ativas:
            dt = ensure_utc(ap.data_hora)
            in_hoje = today_start_utc <= dt < tomorrow_start_utc
            in_semana = week_start_utc <= dt < week_end_utc
            in_30d = month_start_utc <= dt < tomorrow_start_utc
            for uid in _participant_ids(ap):
                bucket = stats[uid]
                bucket["total"] += 1
                if in_hoje:
                    bucket["hoje"] += 1
                if in_semana:
                    bucket["semana"] += 1
                if in_30d:
                    bucket["mes_30d"] += 1
        return stats

    def _serialize_piloto(
        self,
        membro: Membro,
        discord_members: dict[int, DiscordMemberInfo],
        stats_map: dict[int, dict[str, int]],
        *,
        ref_today_brt: Optional[date] = None,
    ) -> dict[str, Any]:
        today = ref_today_brt or now_brt().date()
        d_info = discord_members.get(membro.discord_id)
        criado_utc = ensure_utc(membro.criado_em)
        dias = max(0, (today - to_brt(criado_utc).date()).days)
        pilot_stats = stats_map.get(
            membro.discord_id, {"hoje": 0, "semana": 0, "mes_30d": 0, "total": 0}
        )
        return {
            "id": membro.id,
            "discord_id": str(membro.discord_id),
            "discord_username": d_info.username if d_info else None,
            "apelido_discord": d_info.display_name if d_info else None,
            "apelido_oficial": self._apelido_oficial(membro.discord_id, membro, discord_members),
            "nome_rp": membro.nome_rp,
            "passaporte_id": membro.passaporte_id,
            "avatar_url": self._avatar_for(membro.discord_id, discord_members),
            "patente": self._serialize_patente(membro.patente),
            "cargo_interno": self._serialize_cargo(membro.cargo_interno),
            "ativo": bool(membro.ativo),
            "cadastrado": True,
            "criado_em": criado_utc.isoformat(),
            "criado_em_brt": format_brt(criado_utc),
            "dias_no_grupamento": dias,
            "stats": {
                "hoje": int(pilot_stats["hoje"]),
                "semana": int(pilot_stats["semana"]),
                "mes_30d": int(pilot_stats["mes_30d"]),
                "total": int(pilot_stats["total"]),
            },
        }

    def _build_ranking(
        self,
        apreensoes_ativas: list[Apreensao],
        membros_by_discord: dict[int, Membro],
        discord_members: dict[int, DiscordMemberInfo],
        *,
        allowed_discord_ids: Optional[set[int]] = None,
        limit: Optional[int] = None,
    ) -> list[dict[str, Any]]:
        counts: Counter[int] = Counter()
        for ap in apreensoes_ativas:
            for uid in _participant_ids(ap):
                if allowed_discord_ids is not None and uid not in allowed_discord_ids:
                    continue
                counts[uid] += 1

        def _rank_sort_key(item: tuple[int, int]) -> tuple[int, int, int, int, int, int, str, int]:
            uid, total = item
            m = membros_by_discord.get(uid)
            if m is not None:
                hc, co, hp, po, nome, did = _pilot_hierarchy_key(m)
                return (-total, 0, hc, co, hp, po, nome, did)
            info = discord_members.get(uid)
            fallback_name = _normalize_search(info.display_name if info else str(uid))
            return (-total, 1, 1, 0, 1, 0, fallback_name, uid)

        ordered = sorted(counts.items(), key=_rank_sort_key)
        if limit is not None:
            ordered = ordered[:limit]

        result: list[dict[str, Any]] = []
        for idx, (uid, total) in enumerate(ordered, start=1):
            m = membros_by_discord.get(uid)
            info = discord_members.get(uid)
            apelido_oficial = self._apelido_oficial(uid, m, discord_members)
            nome_rp = m.nome_rp if m is not None else (info.display_name if info else f"Usuário {uid}")
            result.append(
                {
                    "posicao": idx,
                    "discord_id": str(uid),
                    "apelido_oficial": apelido_oficial,
                    "nome_rp": nome_rp,
                    "passaporte_id": m.passaporte_id if m is not None else None,
                    "avatar_url": self._avatar_for(uid, discord_members),
                    "patente": m.patente.nome if (m and m.patente) else None,
                    "patente_sigla": m.patente.sigla if (m and m.patente) else None,
                    "cargo_interno": (
                        m.cargo_interno.nome if (m and m.cargo_interno) else None
                    ),
                    "total_apreensoes": int(total),
                    "cadastrado": m is not None,
                }
            )
        return result

    async def _load_all_apreensoes(self, guild_id: int) -> list[Apreensao]:
        async with self.db.session() as session:
            stmt = (
                select(Apreensao)
                .where(Apreensao.guild_id == guild_id)
                .options(
                    selectinload(Apreensao.qrus).joinedload(ApreensaoQru.qru_tipo),
                    selectinload(Apreensao.participantes),
                    selectinload(Apreensao.apoios).joinedload(ApreensaoApoio.grupamento),
                )
                .order_by(Apreensao.data_hora.desc(), Apreensao.numero_registro.desc())
            )
            return list((await session.scalars(stmt)).all())

    async def _load_all_membros(self, guild_id: int) -> list[Membro]:
        async with self.db.session() as session:
            stmt = (
                select(Membro)
                .where(Membro.guild_id == guild_id)
                .options(selectinload(Membro.patente), selectinload(Membro.cargo_interno))
            )
            return list((await session.scalars(stmt)).all())

    # -------------------------------------------------------------------------
    # 1. GET /api/meta
    # -------------------------------------------------------------------------

    async def get_meta(self) -> dict[str, Any]:
        guild_id = await self.resolve_guild_id()
        guild_info = await self.discord_sync.get_guild_info(guild_id)

        async with self.db.session() as session:
            patentes = list(
                (
                    await session.scalars(
                        select(Patente)
                        .where(Patente.guild_id == guild_id, Patente.ativo.is_(True))
                        .order_by(Patente.ordem.desc(), Patente.nome.asc())
                    )
                ).all()
            )
            cargos = list(
                (
                    await session.scalars(
                        select(CargoInterno)
                        .where(CargoInterno.guild_id == guild_id, CargoInterno.ativo.is_(True))
                        .order_by(CargoInterno.ordem.desc(), CargoInterno.nome.asc())
                    )
                ).all()
            )
            qrus = list(
                (
                    await session.scalars(
                        select(QruTipo)
                        .where(QruTipo.guild_id == guild_id, QruTipo.ativo.is_(True))
                        .order_by(QruTipo.nome.asc())
                    )
                ).all()
            )
            qrus.sort(
                key=lambda q: (1 if q.nome.strip().lower() == "outro" else 0, _normalize_search(q.nome))
            )
            apoios = list(
                (
                    await session.scalars(
                        select(GrupamentoApoio)
                        .where(
                            GrupamentoApoio.guild_id == guild_id,
                            GrupamentoApoio.ativo.is_(True),
                        )
                        .order_by(GrupamentoApoio.nome.asc())
                    )
                ).all()
            )
            membros_ativos_ids = list(
                (
                    await session.scalars(
                        select(Membro.id).where(
                            Membro.guild_id == guild_id, Membro.ativo.is_(True)
                        )
                    )
                ).all()
            )

        return {
            "guild_id": str(guild_id),
            "guild_name": guild_info.name if guild_info else DEFAULT_GUILD_DISPLAY_NAME,
            "total_pilotos_ativos": len(membros_ativos_ids),
            "patentes": [
                {"id": p.id, "nome": p.nome, "sigla": p.sigla, "ordem": p.ordem}
                for p in patentes
            ],
            "cargos_internos": [
                {"id": c.id, "nome": c.nome, "ordem": c.ordem} for c in cargos
            ],
            "qrus": [{"id": q.id, "nome": q.nome} for q in qrus],
            "apoios": [{"id": a.id, "nome": a.nome} for a in apoios],
        }

    # -------------------------------------------------------------------------
    # 2. GET /api/dashboard
    # -------------------------------------------------------------------------

    async def get_dashboard(
        self,
        *,
        periodo: str = "7d",
        inicio: Optional[str] = None,
        fim: Optional[str] = None,
    ) -> dict[str, Any]:
        guild_id = await self.resolve_guild_id()
        ref_now = now_brt()
        period_spec = resolve_period(periodo, inicio, fim, ref_now_brt=ref_now)

        membros = await self._load_all_membros(guild_id)
        all_apreensoes = await self._load_all_apreensoes(guild_id)
        discord_members = await self.discord_sync.get_guild_members(guild_id)

        membros_ativos = [m for m in membros if m.ativo]
        membros_inativos = [m for m in membros if not m.ativo]
        membros_by_discord = {m.discord_id: m for m in membros}
        active_pilot_ids = {m.discord_id for m in membros_ativos}

        all_ativas = [ap for ap in all_apreensoes if ap.status == "ativa"]
        period_all = [ap for ap in all_apreensoes if _in_period(ap.data_hora, period_spec)]
        period_ativas = [ap for ap in period_all if ap.status == "ativa"]
        period_anuladas = [ap for ap in period_all if ap.status == "anulada"]

        today_start_utc = ref_now.replace(
            hour=0, minute=0, second=0, microsecond=0
        ).astimezone(UTC)
        tomorrow_start_utc = (
            ref_now.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)
        ).astimezone(UTC)
        week_start_utc, week_end_utc = current_week_bounds(ref_now)

        apreensoes_hoje = sum(
            1
            for ap in all_ativas
            if today_start_utc <= ensure_utc(ap.data_hora) < tomorrow_start_utc
        )
        apreensoes_semana = sum(
            1
            for ap in all_ativas
            if week_start_utc <= ensure_utc(ap.data_hora) < week_end_utc
        )

        participants_in_period: set[int] = set()
        for ap in period_ativas:
            participants_in_period.update(_participant_ids(ap))

        total_ativos = len(membros_ativos)
        if total_ativos > 0:
            pilotos_com_apreensao = len(participants_in_period & active_pilot_ids)
            taxa_atividade_pct = round((pilotos_com_apreensao / total_ativos) * 100.0, 1)
            media_por_piloto = round(len(period_ativas) / total_ativos, 2)
        else:
            pilotos_com_apreensao = len(participants_in_period)
            taxa_atividade_pct = 0.0
            media_por_piloto = 0.0

        # Distribuição de efetivo ativo por cargo interno
        cargo_buckets: dict[Optional[int], dict[str, Any]] = {}
        for m in membros_ativos:
            if m.cargo_interno is not None:
                cid: Optional[int] = m.cargo_interno.id
                if cid not in cargo_buckets:
                    cargo_buckets[cid] = {
                        "id": m.cargo_interno.id,
                        "nome": m.cargo_interno.nome,
                        "ordem": m.cargo_interno.ordem,
                        "quantidade": 0,
                    }
                cargo_buckets[cid]["quantidade"] += 1
            else:
                if None not in cargo_buckets:
                    cargo_buckets[None] = {
                        "id": None,
                        "nome": "Sem cargo",
                        "ordem": -1,
                        "quantidade": 0,
                    }
                cargo_buckets[None]["quantidade"] += 1

        por_cargo = sorted(
            cargo_buckets.values(),
            key=lambda item: (
                0 if item["id"] is not None else 1,
                -item["ordem"],
                _normalize_search(item["nome"]),
            ),
        )

        # Distribuição de efetivo ativo por patente
        patente_buckets: dict[int, dict[str, Any]] = {}
        for m in membros_ativos:
            if m.patente is not None:
                pid = m.patente.id
                if pid not in patente_buckets:
                    patente_buckets[pid] = {
                        "id": m.patente.id,
                        "nome": m.patente.nome,
                        "sigla": m.patente.sigla,
                        "ordem": m.patente.ordem,
                        "quantidade": 0,
                    }
                patente_buckets[pid]["quantidade"] += 1

        por_patente = sorted(
            patente_buckets.values(),
            key=lambda item: (-item["ordem"], _normalize_search(item["nome"])),
        )

        top_pilotos = self._build_ranking(
            period_ativas, membros_by_discord, discord_members, limit=15
        )
        por_qru = _aggregate_qrus(period_ativas)
        por_veiculo = _aggregate_vehicles(period_ativas, limit=12)
        por_apoio = _aggregate_apoios(period_ativas)
        serie_temporal = _build_time_series(period_ativas, period_spec, ref_now_brt=ref_now)
        recentes = [
            self._serialize_apreensao(ap, membros_by_discord, discord_members)
            for ap in period_ativas[:10]
        ]

        return {
            "periodo": period_spec.to_dict(),
            "kpis": {
                "total_pilotos_ativos": total_ativos,
                "total_pilotos_inativos": len(membros_inativos),
                "total_apreensoes": len(period_ativas),
                "total_apreensoes_anuladas": len(period_anuladas),
                "apreensoes_hoje": apreensoes_hoje,
                "apreensoes_semana": apreensoes_semana,
                "pilotos_com_apreensao": pilotos_com_apreensao,
                "taxa_atividade_pct": taxa_atividade_pct,
                "media_por_piloto": media_por_piloto,
            },
            "por_cargo": por_cargo,
            "por_patente": por_patente,
            "top_pilotos": top_pilotos,
            "por_qru": por_qru,
            "por_veiculo": por_veiculo,
            "por_apoio": por_apoio,
            "serie_temporal": serie_temporal,
            "recentes": recentes,
        }

    # -------------------------------------------------------------------------
    # 3. GET /api/pilotos
    # -------------------------------------------------------------------------

    async def list_pilotos(
        self,
        *,
        q: Optional[str] = None,
        ordenar: str = "hierarquia",
        cargo_id: Optional[int] = None,
        sem_cargo: bool = False,
        patente_id: Optional[int] = None,
        status: str = "ativos",
    ) -> dict[str, Any]:
        guild_id = await self.resolve_guild_id()
        ref_now = now_brt()
        membros = await self._load_all_membros(guild_id)
        all_apreensoes = await self._load_all_apreensoes(guild_id)
        discord_members = await self.discord_sync.get_guild_members(guild_id)

        ativas = [ap for ap in all_apreensoes if ap.status == "ativa"]
        stats_map = self._compute_pilot_stats_map(ativas, ref_now_brt=ref_now)

        status_clean = (status or "ativos").strip().lower()
        if status_clean in {"ativos", "ativo"}:
            filtered = [m for m in membros if m.ativo]
        elif status_clean in {"inativos", "inativo"}:
            filtered = [m for m in membros if not m.ativo]
        elif status_clean in {"todos", "all"}:
            filtered = list(membros)
        else:
            raise BadRequestError(
                f"Status inválido '{status}'. Use: ativos, inativos ou todos."
            )

        if sem_cargo:
            filtered = [m for m in filtered if m.cargo_interno_id is None]
        elif cargo_id is not None:
            filtered = [m for m in filtered if m.cargo_interno_id == cargo_id]

        if patente_id is not None:
            filtered = [m for m in filtered if m.patente_id == patente_id]

        q_norm = _normalize_search(q)
        if q_norm:
            matched: list[Membro] = []
            for m in filtered:
                d_info = discord_members.get(m.discord_id)
                apelido_oficial = self._apelido_oficial(m.discord_id, m, discord_members)
                haystack = " ".join(
                    part
                    for part in (
                        m.nome_rp,
                        m.passaporte_id,
                        apelido_oficial,
                        str(m.discord_id),
                        d_info.username if d_info else "",
                        d_info.display_name if d_info else "",
                        m.patente.nome if m.patente else "",
                        m.patente.sigla if m.patente else "",
                        m.cargo_interno.nome if m.cargo_interno else "",
                    )
                    if part
                )
                if q_norm in _normalize_search(haystack):
                    matched.append(m)
            filtered = matched

        order_key = (ordenar or "hierarquia").strip().lower()
        if order_key == "hierarquia":
            filtered.sort(key=_pilot_hierarchy_key)
        elif order_key == "nome_asc":
            filtered.sort(key=lambda m: (_normalize_search(m.nome_rp), m.discord_id))
        elif order_key == "nome_desc":
            filtered.sort(
                key=lambda m: (_normalize_search(m.nome_rp), m.discord_id),
                reverse=True,
            )
        elif order_key == "tempo_desc":
            # Mais antigo no grupamento primeiro (menor criado_em)
            filtered.sort(
                key=lambda m: (
                    ensure_utc(m.criado_em),
                    _normalize_search(m.nome_rp),
                    m.discord_id,
                )
            )
        elif order_key == "tempo_asc":
            # Mais recente primeiro (maior criado_em)
            filtered.sort(
                key=lambda m: (
                    -ensure_utc(m.criado_em).timestamp(),
                    _normalize_search(m.nome_rp),
                    m.discord_id,
                )
            )
        elif order_key == "cargo":
            filtered.sort(
                key=lambda m: (
                    0 if m.cargo_interno is not None else 1,
                    -(m.cargo_interno.ordem if m.cargo_interno is not None else 0),
                    _normalize_search(m.cargo_interno.nome if m.cargo_interno else ""),
                    0 if m.patente is not None else 1,
                    -(m.patente.ordem if m.patente is not None else 0),
                    _normalize_search(m.nome_rp),
                    m.discord_id,
                )
            )
        elif order_key == "apreensoes":
            filtered.sort(
                key=lambda m: (
                    -stats_map.get(m.discord_id, {}).get("total", 0),
                    -stats_map.get(m.discord_id, {}).get("semana", 0),
                    *_pilot_hierarchy_key(m),
                )
            )
        else:
            raise BadRequestError(
                f"Ordenação inválida '{ordenar}'. Use: hierarquia, nome_asc, nome_desc, tempo_desc, tempo_asc, cargo ou apreensoes."
            )

        serialized = [
            self._serialize_piloto(
                m, discord_members, stats_map, ref_today_brt=ref_now.date()
            )
            for m in filtered
        ]
        return {
            "total": len(serialized),
            "pilotos": serialized,
        }

    # -------------------------------------------------------------------------
    # 4. GET /api/pilotos/{discord_id}
    # -------------------------------------------------------------------------

    async def get_piloto_detail(self, discord_id: int) -> dict[str, Any]:
        guild_id = await self.resolve_guild_id()
        ref_now = now_brt()
        membros = await self._load_all_membros(guild_id)
        all_apreensoes = await self._load_all_apreensoes(guild_id)
        discord_members = await self.discord_sync.get_guild_members(guild_id)

        membros_by_discord = {m.discord_id: m for m in membros}
        membro = membros_by_discord.get(discord_id)

        pilot_apreensoes = [
            ap
            for ap in all_apreensoes
            if discord_id in _participant_ids(ap) or ap.registrado_por_id == discord_id
        ]

        if membro is None and not pilot_apreensoes:
            raise NotFoundError(f"Piloto {discord_id} não encontrado.")

        all_ativas = [ap for ap in all_apreensoes if ap.status == "ativa"]
        stats_map = self._compute_pilot_stats_map(all_ativas, ref_now_brt=ref_now)
        pilot_ativas = [
            ap for ap in pilot_apreensoes if ap.status == "ativa" and discord_id in _participant_ids(ap)
        ]

        if membro is not None:
            piloto_dict = self._serialize_piloto(
                membro, discord_members, stats_map, ref_today_brt=ref_now.date()
            )
        else:
            d_info = discord_members.get(discord_id)
            earliest = min(ensure_utc(ap.data_hora) for ap in pilot_apreensoes)
            dias = max(0, (ref_now.date() - to_brt(earliest).date()).days)
            p_stats = stats_map.get(
                discord_id, {"hoje": 0, "semana": 0, "mes_30d": 0, "total": 0}
            )
            display_name = d_info.display_name if d_info else f"Usuário {discord_id}"
            piloto_dict = {
                "id": None,
                "discord_id": str(discord_id),
                "discord_username": d_info.username if d_info else None,
                "apelido_discord": d_info.display_name if d_info else None,
                "apelido_oficial": display_name,
                "nome_rp": display_name,
                "passaporte_id": None,
                "avatar_url": self._avatar_for(discord_id, discord_members),
                "patente": None,
                "cargo_interno": None,
                "ativo": False,
                "cadastrado": False,
                "criado_em": earliest.isoformat(),
                "criado_em_brt": format_brt(earliest),
                "dias_no_grupamento": dias,
                "stats": {
                    "hoje": int(p_stats["hoje"]),
                    "semana": int(p_stats["semana"]),
                    "mes_30d": int(p_stats["mes_30d"]),
                    "total": int(p_stats["total"]),
                },
            }

        # Posição no ranking geral (entre pilotos ativos + o próprio piloto se inativo/não cadastrado)
        pool_ids = {m.discord_id for m in membros if m.ativo}
        pool_ids.add(discord_id)

        def _pool_sort_key(uid: int) -> tuple[int, int, int, int, int, int, int, str, int]:
            total = stats_map.get(uid, {}).get("total", 0)
            semana = stats_map.get(uid, {}).get("semana", 0)
            m = membros_by_discord.get(uid)
            if m is not None:
                hc, co, hp, po, nome, did = _pilot_hierarchy_key(m)
                return (-total, -semana, 0, hc, co, hp, po, nome, did)
            info = discord_members.get(uid)
            return (-total, -semana, 1, 1, 0, 1, 0, _normalize_search(info.display_name if info else str(uid)), uid)

        ordered_pool = sorted(pool_ids, key=_pool_sort_key)
        ranking_posicao = ordered_pool.index(discord_id) + 1
        ranking_total = len(ordered_pool)

        # Série 30d do piloto
        period_30d = resolve_period("30d", ref_now_brt=ref_now)
        pilot_ativas_30d = [ap for ap in pilot_ativas if _in_period(ap.data_hora, period_30d)]
        serie_30d = _build_time_series(pilot_ativas_30d, period_30d, ref_now_brt=ref_now)

        top_qrus = _aggregate_qrus(pilot_ativas)
        top_veiculos = _aggregate_vehicles(pilot_ativas, limit=10)

        # Histórico de cargos (carregando todas as patentes e cargos, inclusive soft-deleted)
        historico_cargos: list[dict[str, Any]] = []
        if membro is not None:
            async with self.db.session() as session:
                all_patentes = {
                    p.id: p
                    for p in (
                        await session.scalars(
                            select(Patente).where(Patente.guild_id == guild_id)
                        )
                    ).all()
                }
                all_cargos = {
                    c.id: c
                    for c in (
                        await session.scalars(
                            select(CargoInterno).where(CargoInterno.guild_id == guild_id)
                        )
                    ).all()
                }
                hist_rows = list(
                    (
                        await session.scalars(
                            select(HistoricoCargo)
                            .where(
                                HistoricoCargo.guild_id == guild_id,
                                HistoricoCargo.membro_id == membro.id,
                            )
                            .order_by(HistoricoCargo.criado_em.desc(), HistoricoCargo.id.desc())
                        )
                    ).all()
                )

            def _fmt_pat(pid: Optional[int]) -> Optional[str]:
                if pid is None:
                    return None
                p = all_patentes.get(pid)
                return f"{p.nome} ({p.sigla})" if p else None

            def _fmt_cargo(cid: Optional[int]) -> Optional[str]:
                if cid is None:
                    return None
                c = all_cargos.get(cid)
                return c.nome if c else None

            for h in hist_rows:
                dt_utc = ensure_utc(h.criado_em)
                historico_cargos.append(
                    {
                        "id": h.id,
                        "origem": h.origem,
                        "patente_anterior": _fmt_pat(h.patente_anterior_id),
                        "patente_nova": _fmt_pat(h.patente_nova_id),
                        "cargo_anterior": _fmt_cargo(h.cargo_anterior_id),
                        "cargo_novo": _fmt_cargo(h.cargo_novo_id),
                        "nome_anterior": h.nome_anterior,
                        "nome_novo": h.nome_novo,
                        "passaporte_anterior": h.passaporte_anterior,
                        "passaporte_novo": h.passaporte_novo,
                        "criado_em": dt_utc.isoformat(),
                        "criado_em_brt": format_brt(dt_utc),
                    }
                )

        apreensoes_serialized = [
            self._serialize_apreensao(ap, membros_by_discord, discord_members)
            for ap in pilot_apreensoes
        ]

        return {
            "piloto": piloto_dict,
            "ranking_posicao": ranking_posicao,
            "ranking_total": ranking_total,
            "serie_30d": serie_30d,
            "top_qrus": top_qrus,
            "top_veiculos": top_veiculos,
            "historico_cargos": historico_cargos,
            "apreensoes": apreensoes_serialized,
        }

    # -------------------------------------------------------------------------
    # 5 & 6. GET /api/apreensoes & GET /api/apreensoes/{id}
    # -------------------------------------------------------------------------

    async def list_apreensoes(
        self,
        *,
        q: Optional[str] = None,
        periodo: str = "all",
        inicio: Optional[str] = None,
        fim: Optional[str] = None,
        qru_id: Optional[int] = None,
        apoio_id: Optional[int] = None,
        status: str = "ativa",
        com_foto: Optional[bool] = None,
        piloto_id: Optional[int] = None,
    ) -> dict[str, Any]:
        guild_id = await self.resolve_guild_id()
        period_spec = resolve_period(periodo, inicio, fim)

        membros = await self._load_all_membros(guild_id)
        all_apreensoes = await self._load_all_apreensoes(guild_id)
        discord_members = await self.discord_sync.get_guild_members(guild_id)
        membros_by_discord = {m.discord_id: m for m in membros}

        status_clean = (status or "ativa").strip().lower()
        if status_clean not in {"ativa", "anulada", "todas", "all"}:
            raise BadRequestError(
                f"Status inválido '{status}'. Use: ativa, anulada ou todas."
            )

        filtered: list[Apreensao] = []
        for ap in all_apreensoes:
            if status_clean == "ativa" and ap.status != "ativa":
                continue
            if status_clean == "anulada" and ap.status != "anulada":
                continue
            if not _in_period(ap.data_hora, period_spec):
                continue
            if qru_id is not None and not any(rel.qru_tipo_id == qru_id for rel in ap.qrus):
                continue
            if apoio_id is not None and not any(
                rel.grupamento_id == apoio_id for rel in ap.apoios
            ):
                continue
            tem_foto = bool(ap.anexo_url or ap.anexo_filename)
            if com_foto is True and not tem_foto:
                continue
            if com_foto is False and tem_foto:
                continue
            if piloto_id is not None and piloto_id not in _participant_ids(ap):
                continue
            filtered.append(ap)

        serialized = [
            self._serialize_apreensao(ap, membros_by_discord, discord_members)
            for ap in filtered
        ]

        q_norm = _normalize_search(q)
        if q_norm:
            matched: list[dict[str, Any]] = []
            for item in serialized:
                parts = [
                    item["codigo"],
                    str(item["numero_registro"]),
                    item["veiculo"],
                    item["data_brt"],
                    item["motivo_anulacao"] or "",
                    item["registrado_por"]["apelido"],
                    item["registrado_por"]["discord_id"],
                    *item["qrus"],
                    *item["apoios"],
                ]
                for p in item["participantes"]:
                    parts.extend(
                        [
                            p["apelido"],
                            p["discord_id"],
                            p["cargo_interno"] or "",
                            p["patente_sigla"] or "",
                        ]
                    )
                if q_norm in _normalize_search(" ".join(parts)):
                    matched.append(item)
            serialized = matched

        return {
            "total": len(serialized),
            "apreensoes": serialized,
        }

    async def get_apreensao_detail(self, apreensao_id: int) -> dict[str, Any]:
        guild_id = await self.resolve_guild_id()
        async with self.db.session() as session:
            ap = await session.scalar(
                select(Apreensao)
                .where(Apreensao.id == apreensao_id, Apreensao.guild_id == guild_id)
                .options(
                    selectinload(Apreensao.qrus).joinedload(ApreensaoQru.qru_tipo),
                    selectinload(Apreensao.participantes),
                    selectinload(Apreensao.apoios).joinedload(ApreensaoApoio.grupamento),
                )
            )
        if ap is None:
            raise NotFoundError(f"Apreensão #{apreensao_id} não encontrada.")

        membros = await self._load_all_membros(guild_id)
        discord_members = await self.discord_sync.get_guild_members(guild_id)
        membros_by_discord = {m.discord_id: m for m in membros}
        return self._serialize_apreensao(ap, membros_by_discord, discord_members)

    async def get_apreensao_photo(self, apreensao_id: int) -> tuple[bytes, str]:
        guild_id = await self.resolve_guild_id()
        async with self.db.session() as session:
            ap = await session.scalar(
                select(Apreensao).where(
                    Apreensao.id == apreensao_id, Apreensao.guild_id == guild_id
                )
            )
        if ap is None:
            raise NotFoundError(f"Apreensão #{apreensao_id} não encontrada.")

        image_result = await self.discord_sync.fetch_apreensao_image(ap)
        if image_result is None:
            raise NotFoundError("Foto não disponível para esta apreensão.")
        return image_result

    # -------------------------------------------------------------------------
    # 7. POST /api/relatorios/gerar
    # -------------------------------------------------------------------------

    async def generate_report(
        self,
        *,
        periodo: str = "7d",
        inicio: Optional[str] = None,
        fim: Optional[str] = None,
        categoria: str = "geral",
        filtro_id: Optional[str] = None,
    ) -> dict[str, Any]:
        guild_id = await self.resolve_guild_id()
        cat = (categoria or "geral").strip().lower()
        if cat not in VALID_REPORT_CATEGORIES:
            raise BadRequestError(
                f"Categoria inválida '{categoria}'. Use: geral, piloto, cargo, qru ou apoio."
            )

        ref_now = now_brt()
        period_spec = resolve_period(periodo, inicio, fim, ref_now_brt=ref_now)

        membros = await self._load_all_membros(guild_id)
        all_apreensoes = await self._load_all_apreensoes(guild_id)
        discord_members = await self.discord_sync.get_guild_members(guild_id)
        membros_by_discord = {m.discord_id: m for m in membros}

        period_all = [ap for ap in all_apreensoes if _in_period(ap.data_hora, period_spec)]

        filtro_label = "Grupamento Completo"
        titulo_prefix = "Relatório Geral"
        allowed_ranking_ids: Optional[set[int]] = None
        pool_active_ids = {m.discord_id for m in membros if m.ativo}
        pool_inactive_count = sum(1 for m in membros if not m.ativo)

        clean_filtro = str(filtro_id).strip() if filtro_id is not None else ""

        if cat == "geral":
            scoped_all = period_all
            scoped_all_time = all_apreensoes
        elif cat == "piloto":
            if not clean_filtro or not clean_filtro.isdigit():
                raise BadRequestError("Informe um 'filtro_id' (Discord ID) válido para relatório por piloto.")
            target_uid = int(clean_filtro)
            m_target = membros_by_discord.get(target_uid)
            filtro_label = self._apelido_oficial(target_uid, m_target, discord_members)
            titulo_prefix = f"Relatório Piloto ({filtro_label})"
            scoped_all = [ap for ap in period_all if target_uid in _participant_ids(ap)]
            scoped_all_time = [ap for ap in all_apreensoes if target_uid in _participant_ids(ap)]
            allowed_ranking_ids = {target_uid}
            pool_active_ids = {target_uid} if (m_target and m_target.ativo) else set()
            pool_inactive_count = 1 if (m_target and not m_target.ativo) else 0
        elif cat == "cargo":
            if not clean_filtro or not clean_filtro.isdigit():
                raise BadRequestError("Informe um 'filtro_id' (ID do cargo) válido para relatório por cargo.")
            target_cargo_id = int(clean_filtro)
            async with self.db.session() as session:
                cargo = await session.scalar(
                    select(CargoInterno).where(
                        CargoInterno.guild_id == guild_id,
                        CargoInterno.id == target_cargo_id,
                    )
                )
            if cargo is None:
                raise NotFoundError(f"Cargo interno {target_cargo_id} não encontrado.")
            filtro_label = cargo.nome
            titulo_prefix = f"Relatório Cargo ({filtro_label})"
            cargo_member_ids = {
                m.discord_id for m in membros if m.cargo_interno_id == target_cargo_id
            }
            scoped_all = [
                ap
                for ap in period_all
                if any(uid in cargo_member_ids for uid in _participant_ids(ap))
            ]
            scoped_all_time = [
                ap
                for ap in all_apreensoes
                if any(uid in cargo_member_ids for uid in _participant_ids(ap))
            ]
            allowed_ranking_ids = cargo_member_ids
            pool_active_ids = {
                m.discord_id
                for m in membros
                if m.ativo and m.cargo_interno_id == target_cargo_id
            }
            pool_inactive_count = sum(
                1
                for m in membros
                if (not m.ativo) and m.cargo_interno_id == target_cargo_id
            )
        elif cat == "qru":
            if not clean_filtro or not clean_filtro.isdigit():
                raise BadRequestError("Informe um 'filtro_id' (ID da QRU) válido para relatório por QRU.")
            target_qru_id = int(clean_filtro)
            async with self.db.session() as session:
                qru = await session.scalar(
                    select(QruTipo).where(
                        QruTipo.guild_id == guild_id, QruTipo.id == target_qru_id
                    )
                )
            if qru is None:
                raise NotFoundError(f"QRU {target_qru_id} não encontrada.")
            filtro_label = qru.nome
            titulo_prefix = f"Relatório QRU ({filtro_label})"
            scoped_all = [
                ap
                for ap in period_all
                if any(rel.qru_tipo_id == target_qru_id for rel in ap.qrus)
            ]
            scoped_all_time = [
                ap
                for ap in all_apreensoes
                if any(rel.qru_tipo_id == target_qru_id for rel in ap.qrus)
            ]
        else:  # cat == "apoio"
            if not clean_filtro or not clean_filtro.isdigit():
                raise BadRequestError("Informe um 'filtro_id' (ID do apoio) válido para relatório por apoio.")
            target_apoio_id = int(clean_filtro)
            async with self.db.session() as session:
                apoio = await session.scalar(
                    select(GrupamentoApoio).where(
                        GrupamentoApoio.guild_id == guild_id,
                        GrupamentoApoio.id == target_apoio_id,
                    )
                )
            if apoio is None:
                raise NotFoundError(f"Grupamento de apoio {target_apoio_id} não encontrado.")
            filtro_label = apoio.nome
            titulo_prefix = f"Relatório Apoio ({filtro_label})"
            scoped_all = [
                ap
                for ap in period_all
                if any(rel.grupamento_id == target_apoio_id for rel in ap.apoios)
            ]
            scoped_all_time = [
                ap
                for ap in all_apreensoes
                if any(rel.grupamento_id == target_apoio_id for rel in ap.apoios)
            ]

        scoped_ativas = [ap for ap in scoped_all if ap.status == "ativa"]
        scoped_anuladas = [ap for ap in scoped_all if ap.status == "anulada"]
        scoped_ativas_all_time = [ap for ap in scoped_all_time if ap.status == "ativa"]

        today_start_utc = ref_now.replace(
            hour=0, minute=0, second=0, microsecond=0
        ).astimezone(UTC)
        tomorrow_start_utc = (
            ref_now.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)
        ).astimezone(UTC)
        week_start_utc, week_end_utc = current_week_bounds(ref_now)

        apreensoes_hoje = sum(
            1
            for ap in scoped_ativas_all_time
            if today_start_utc <= ensure_utc(ap.data_hora) < tomorrow_start_utc
        )
        apreensoes_semana = sum(
            1
            for ap in scoped_ativas_all_time
            if week_start_utc <= ensure_utc(ap.data_hora) < week_end_utc
        )

        participants_in_scope: set[int] = set()
        for ap in scoped_ativas:
            for uid in _participant_ids(ap):
                if allowed_ranking_ids is None or uid in allowed_ranking_ids:
                    participants_in_scope.add(uid)

        total_ativos_pool = len(pool_active_ids)
        if total_ativos_pool > 0:
            pilotos_com_apreensao = len(participants_in_scope & pool_active_ids)
            taxa_atividade_pct = round((pilotos_com_apreensao / total_ativos_pool) * 100.0, 1)
            media_por_piloto = round(len(scoped_ativas) / total_ativos_pool, 2)
        else:
            pilotos_com_apreensao = len(participants_in_scope)
            taxa_atividade_pct = 0.0
            media_por_piloto = 0.0

        ranking = self._build_ranking(
            scoped_ativas,
            membros_by_discord,
            discord_members,
            allowed_discord_ids=allowed_ranking_ids,
        )

        # Participações em apreensões agrupadas por cargo interno
        cargo_activity: dict[Optional[int], dict[str, Any]] = {}
        for ap in scoped_ativas:
            for uid in _participant_ids(ap):
                if allowed_ranking_ids is not None and uid not in allowed_ranking_ids:
                    continue
                m = membros_by_discord.get(uid)
                if m is not None and m.cargo_interno is not None:
                    cid: Optional[int] = m.cargo_interno.id
                    if cid not in cargo_activity:
                        cargo_activity[cid] = {
                            "id": m.cargo_interno.id,
                            "nome": m.cargo_interno.nome,
                            "ordem": m.cargo_interno.ordem,
                            "quantidade": 0,
                        }
                    cargo_activity[cid]["quantidade"] += 1
                else:
                    if None not in cargo_activity:
                        cargo_activity[None] = {
                            "id": None,
                            "nome": "Sem cargo",
                            "ordem": -1,
                            "quantidade": 0,
                        }
                    cargo_activity[None]["quantidade"] += 1

        por_cargo = sorted(
            cargo_activity.values(),
            key=lambda item: (
                -item["quantidade"],
                0 if item["id"] is not None else 1,
                -item["ordem"],
                _normalize_search(item["nome"]),
            ),
        )

        return {
            "titulo_sugerido": f"{titulo_prefix} · {period_spec.label}",
            "categoria": cat,
            "filtro_label": filtro_label,
            "periodo": period_spec.to_dict(),
            "gerado_em_brt": format_brt(ref_now),
            "kpis": {
                "total_pilotos_ativos": total_ativos_pool,
                "total_pilotos_inativos": pool_inactive_count,
                "total_apreensoes": len(scoped_ativas),
                "total_apreensoes_anuladas": len(scoped_anuladas),
                "apreensoes_hoje": apreensoes_hoje,
                "apreensoes_semana": apreensoes_semana,
                "pilotos_com_apreensao": pilotos_com_apreensao,
                "taxa_atividade_pct": taxa_atividade_pct,
                "media_por_piloto": media_por_piloto,
            },
            "ranking": ranking,
            "por_qru": _aggregate_qrus(scoped_ativas),
            "por_veiculo": _aggregate_vehicles(scoped_ativas),
            "por_apoio": _aggregate_apoios(scoped_ativas),
            "por_cargo": por_cargo,
            "serie_temporal": _build_time_series(scoped_ativas, period_spec, ref_now_brt=ref_now),
            "apreensoes": [
                self._serialize_apreensao(ap, membros_by_discord, discord_members)
                for ap in scoped_ativas
            ],
        }

    # -------------------------------------------------------------------------
    # 8. CRUD /api/relatorios/salvos
    # -------------------------------------------------------------------------

    def _serialize_relatorio_salvo_summary(self, item: RelatorioSalvo) -> dict[str, Any]:
        criado_utc = ensure_utc(item.criado_em)
        return {
            "id": item.id,
            "titulo": item.titulo,
            "categoria": item.categoria,
            "filtro_label": item.filtro_label,
            "periodo_label": item.periodo_label,
            "inicio_iso": item.inicio_iso,
            "fim_iso": item.fim_iso,
            "total_apreensoes": int(item.total_apreensoes),
            "total_pilotos": int(item.total_pilotos),
            "criado_em": criado_utc.isoformat(),
            "criado_em_brt": format_brt(criado_utc),
        }

    async def list_relatorios_salvos(self, *, q: Optional[str] = None) -> dict[str, Any]:
        guild_id = await self.resolve_guild_id()
        try:
            async with self.db.session() as session:
                rows = list(
                    (
                        await session.scalars(
                            select(RelatorioSalvo)
                            .where(RelatorioSalvo.guild_id == guild_id)
                            .order_by(RelatorioSalvo.criado_em.desc(), RelatorioSalvo.id.desc())
                        )
                    ).all()
                )
        except OperationalError as exc:
            if "no such table" in str(exc).lower():
                return {"total": 0, "relatorios": []}
            raise

        q_norm = _normalize_search(q)
        if q_norm:
            rows = [
                r
                for r in rows
                if q_norm
                in _normalize_search(
                    f"{r.titulo} {r.categoria} {r.filtro_label} {r.periodo_label}"
                )
            ]

        items = [self._serialize_relatorio_salvo_summary(r) for r in rows]
        return {"total": len(items), "relatorios": items}

    async def create_relatorio_salvo(
        self,
        *,
        titulo: str,
        categoria: str,
        filtro_label: str,
        periodo_label: str,
        inicio_iso: Optional[str],
        fim_iso: Optional[str],
        payload: dict[str, Any],
        total_apreensoes: Optional[int] = None,
        total_pilotos: Optional[int] = None,
    ) -> dict[str, Any]:
        guild_id = await self.resolve_guild_id()
        clean_titulo = " ".join((titulo or "").strip().split())
        if not clean_titulo:
            raise BadRequestError("Informe um título válido para salvar o relatório.")

        cat = (categoria or "geral").strip().lower()
        if cat not in VALID_REPORT_CATEGORIES:
            raise BadRequestError(
                f"Categoria inválida '{categoria}'. Use: geral, piloto, cargo, qru ou apoio."
            )

        kpis = payload.get("kpis") if isinstance(payload, dict) else {}
        if not isinstance(kpis, dict):
            kpis = {}

        if total_apreensoes is None:
            raw_ap = kpis.get("total_apreensoes")
            if isinstance(raw_ap, int):
                total_apreensoes = raw_ap
            else:
                ap_list = payload.get("apreensoes") if isinstance(payload, dict) else []
                total_apreensoes = len(ap_list) if isinstance(ap_list, list) else 0

        if total_pilotos is None:
            raw_pil = kpis.get("pilotos_com_apreensao")
            if isinstance(raw_pil, int):
                total_pilotos = raw_pil
            else:
                rk_list = payload.get("ranking") if isinstance(payload, dict) else []
                total_pilotos = len(rk_list) if isinstance(rk_list, list) else 0

        item = RelatorioSalvo(
            guild_id=guild_id,
            titulo=clean_titulo[:160],
            categoria=cat[:40],
            filtro_label=(" ".join((filtro_label or "").strip().split()) or "Grupamento Completo")[:160],
            periodo_label=(" ".join((periodo_label or "").strip().split()) or "Personalizado")[:120],
            inicio_iso=inicio_iso[:40] if inicio_iso else None,
            fim_iso=fim_iso[:40] if fim_iso else None,
            total_apreensoes=int(total_apreensoes),
            total_pilotos=int(total_pilotos),
            payload_json=json.dumps(payload, ensure_ascii=False),
            criado_em=now_utc(),
        )
        async with self.db.session() as session:
            session.add(item)
            await session.flush()
            await session.refresh(item)

        result = self._serialize_relatorio_salvo_summary(item)
        result["payload"] = payload
        return result

    async def get_relatorio_salvo(self, relatorio_id: int) -> dict[str, Any]:
        guild_id = await self.resolve_guild_id()
        try:
            async with self.db.session() as session:
                item = await session.scalar(
                    select(RelatorioSalvo).where(
                        RelatorioSalvo.id == relatorio_id,
                        RelatorioSalvo.guild_id == guild_id,
                    )
                )
        except OperationalError as exc:
            if "no such table" in str(exc).lower():
                raise NotFoundError(f"Relatório #{relatorio_id} não encontrado.") from exc
            raise

        if item is None:
            raise NotFoundError(f"Relatório #{relatorio_id} não encontrado.")

        result = self._serialize_relatorio_salvo_summary(item)
        try:
            result["payload"] = json.loads(item.payload_json)
        except json.JSONDecodeError:
            result["payload"] = {}
        return result

    async def delete_relatorio_salvo(self, relatorio_id: int) -> dict[str, bool]:
        guild_id = await self.resolve_guild_id()
        async with self.db.session() as session:
            item = await session.scalar(
                select(RelatorioSalvo).where(
                    RelatorioSalvo.id == relatorio_id,
                    RelatorioSalvo.guild_id == guild_id,
                )
            )
            if item is None:
                raise NotFoundError(f"Relatório #{relatorio_id} não encontrado.")
            await session.delete(item)
        return {"ok": True}

    # -------------------------------------------------------------------------
    # 9. POST /api/sync-discord
    # -------------------------------------------------------------------------

    async def sync_discord(self) -> dict[str, Any]:
        guild_id = await self.resolve_guild_id()
        count = await self.discord_sync.sync_guild(guild_id)
        return {"ok": True, "sincronizados": int(count)}
