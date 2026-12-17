from __future__ import annotations

import asyncio
import logging
import mimetypes
import time
from dataclasses import dataclass
from typing import Any, Optional
from urllib.parse import urlparse

import aiohttp

from core.ui import DEFAULT_BANNER_FILENAME, DEFAULT_LOGO_FILENAME
from database.models import Apreensao

logger = logging.getLogger(__name__)

DISCORD_API_BASE = "https://discord.com/api/v10"
DISCORD_CDN_BASE = "https://cdn.discordapp.com"
IGNORED_MEDIA_FILENAMES = frozenset({DEFAULT_LOGO_FILENAME, DEFAULT_BANNER_FILENAME})


@dataclass(frozen=True)
class DiscordMemberInfo:
    discord_id: int
    username: str
    global_name: Optional[str]
    nick: Optional[str]
    avatar_url: str

    @property
    def display_name(self) -> str:
        return self.nick or self.global_name or self.username


@dataclass(frozen=True)
class DiscordGuildInfo:
    guild_id: int
    name: str
    icon_url: Optional[str]


def default_discord_avatar_url(discord_id: int, discriminator: Optional[str] = None) -> str:
    """Retorna o avatar padrão oficial do Discord para um usuário."""
    if discriminator and discriminator != "0" and discriminator.isdigit():
        idx = int(discriminator) % 5
    else:
        idx = (int(discord_id) >> 22) % 6
    return f"{DISCORD_CDN_BASE}/embed/avatars/{idx}.png"


def build_member_avatar_url(guild_id: int, member_payload: dict[str, Any]) -> str:
    """Resolve avatar do membro priorizando avatar do servidor > avatar global > padrão."""
    user = member_payload.get("user") or {}
    raw_uid = user.get("id") or member_payload.get("id") or 0
    uid = int(raw_uid)

    guild_avatar = member_payload.get("avatar")
    if guild_avatar:
        ext = "gif" if str(guild_avatar).startswith("a_") else "png"
        return f"{DISCORD_CDN_BASE}/guilds/{guild_id}/users/{uid}/avatars/{guild_avatar}.{ext}?size=256"

    user_avatar = user.get("avatar")
    if user_avatar:
        ext = "gif" if str(user_avatar).startswith("a_") else "png"
        return f"{DISCORD_CDN_BASE}/avatars/{uid}/{user_avatar}.{ext}?size=256"

    return default_discord_avatar_url(uid, user.get("discriminator"))


def build_guild_icon_url(guild_id: int, icon_hash: Optional[str]) -> Optional[str]:
    if not icon_hash:
        return None
    ext = "gif" if str(icon_hash).startswith("a_") else "png"
    return f"{DISCORD_CDN_BASE}/icons/{guild_id}/{icon_hash}.{ext}?size=256"


def extract_media_url_from_message_json(message_payload: dict[str, Any]) -> Optional[str]:
    """
    Extrai a URL renovada da foto de apreensão do payload JSON da API REST do Discord.
    Ignora `logo_gar.png` e `banner_gar.png`.
    Suporta `attachments` tradicionais e componentes Components V2 (`MediaGallery` type=12).
    """
    attachments = message_payload.get("attachments") or []
    for att in attachments:
        if not isinstance(att, dict):
            continue
        filename = str(att.get("filename") or "").strip().lower()
        url = att.get("url")
        if not url:
            continue
        if filename in IGNORED_MEDIA_FILENAMES:
            continue
        if any(ignored in str(url).lower() for ignored in IGNORED_MEDIA_FILENAMES):
            continue
        return str(url)

    def _walk_components(nodes: Any) -> Optional[str]:
        fallback_url: Optional[str] = None
        if isinstance(nodes, dict):
            nodes = [nodes]
        if not isinstance(nodes, list):
            return None

        for comp in nodes:
            if not isinstance(comp, dict):
                continue
            # MediaGallery (Components V2 type=12)
            if comp.get("type") == 12:
                for item in comp.get("items") or []:
                    if not isinstance(item, dict):
                        continue
                    media = item.get("media") or {}
                    url = media.get("url")
                    if not url:
                        continue
                    url_str = str(url)
                    if any(ignored in url_str.lower() for ignored in IGNORED_MEDIA_FILENAMES):
                        continue
                    if media.get("attachment_id") is not None:
                        return url_str
                    if fallback_url is None:
                        fallback_url = url_str

            for key in ("components", "items", "accessory"):
                child = comp.get(key)
                if child:
                    found = _walk_components(child)
                    if found:
                        return found
        return fallback_url

    return _walk_components(message_payload.get("components") or [])


def _guess_content_type(header_ct: Optional[str], url: Optional[str], filename: Optional[str]) -> str:
    if header_ct:
        cleaned = header_ct.split(";")[0].strip().lower()
        if cleaned and cleaned != "application/octet-stream":
            return cleaned
    for candidate in (filename, urlparse(url).path if url else None):
        if candidate:
            guessed, _ = mimetypes.guess_type(candidate)
            if guessed:
                return guessed
    return "image/png"


class DiscordSyncClient:
    """
    Cliente leve de sincronização com a API REST do Discord com cache em memória.
    Opera com fallback gracioso quando o token está ausente ou sem conectividade.
    """

    def __init__(
        self,
        token: str = "",
        *,
        member_ttl_seconds: int = 300,
        image_ttl_seconds: int = 600,
        request_timeout: float = 10.0,
    ) -> None:
        self.token = (token or "").strip()
        self.member_ttl_seconds = member_ttl_seconds
        self.image_ttl_seconds = image_ttl_seconds
        self.request_timeout = request_timeout

        self._session: Optional[aiohttp.ClientSession] = None
        self._lock = asyncio.Lock()

        # guild_id -> (expires_at_monotonic, {discord_id: DiscordMemberInfo})
        self._members_cache: dict[int, tuple[float, dict[int, DiscordMemberInfo]]] = {}
        # guild_id -> (expires_at_monotonic, Optional[DiscordGuildInfo])
        self._guild_cache: dict[int, tuple[float, Optional[DiscordGuildInfo]]] = {}
        # apreensao_id -> (expires_at_monotonic, bytes, content_type)
        self._image_cache: dict[int, tuple[float, bytes, str]] = {}

    @property
    def enabled(self) -> bool:
        return bool(self.token)

    def _auth_headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bot {self.token}",
            "User-Agent": "GAR-Dashboard/1.0 (https://github.com/gar-bot)",
        }

    async def _get_session(self) -> aiohttp.ClientSession:
        if self._session is None or self._session.closed:
            timeout = aiohttp.ClientTimeout(total=self.request_timeout)
            self._session = aiohttp.ClientSession(timeout=timeout)
        return self._session

    async def close(self) -> None:
        if self._session is not None and not self._session.closed:
            await self._session.close()
        self._session = None

    def invalidate_cache(self, guild_id: Optional[int] = None) -> None:
        """Invalida cache de membros/guild (e imagens se guild_id for None)."""
        if guild_id is None:
            self._members_cache.clear()
            self._guild_cache.clear()
            self._image_cache.clear()
        else:
            self._members_cache.pop(guild_id, None)
            self._guild_cache.pop(guild_id, None)

    async def get_guild_info(
        self, guild_id: int, *, force_refresh: bool = False
    ) -> Optional[DiscordGuildInfo]:
        now = time.monotonic()
        if not force_refresh and guild_id in self._guild_cache:
            expires_at, cached = self._guild_cache[guild_id]
            if expires_at > now:
                return cached

        if not self.enabled:
            return None

        async with self._lock:
            now = time.monotonic()
            if not force_refresh and guild_id in self._guild_cache:
                expires_at, cached = self._guild_cache[guild_id]
                if expires_at > now:
                    return cached

            info = await self._fetch_guild_info(guild_id)
            ttl = self.member_ttl_seconds if info is not None else 60
            self._guild_cache[guild_id] = (time.monotonic() + ttl, info)
            return info

    async def _fetch_guild_info(self, guild_id: int) -> Optional[DiscordGuildInfo]:
        try:
            session = await self._get_session()
            url = f"{DISCORD_API_BASE}/guilds/{guild_id}"
            async with session.get(url, headers=self._auth_headers()) as resp:
                if resp.status != 200:
                    logger.warning(
                        "Discord API GET /guilds/%s retornou status %s",
                        guild_id,
                        resp.status,
                    )
                    return None
                data = await resp.json()
                return DiscordGuildInfo(
                    guild_id=guild_id,
                    name=str(data.get("name") or f"Servidor {guild_id}"),
                    icon_url=build_guild_icon_url(guild_id, data.get("icon")),
                )
        except Exception as exc:
            logger.warning("Falha ao buscar metadados da guild %s no Discord: %s", guild_id, exc)
            return None

    async def get_guild_members(
        self, guild_id: int, *, force_refresh: bool = False
    ) -> dict[int, DiscordMemberInfo]:
        now = time.monotonic()
        if not force_refresh and guild_id in self._members_cache:
            expires_at, cached = self._members_cache[guild_id]
            if expires_at > now:
                return cached

        if not self.enabled:
            return {}

        async with self._lock:
            now = time.monotonic()
            if not force_refresh and guild_id in self._members_cache:
                expires_at, cached = self._members_cache[guild_id]
                if expires_at > now:
                    return cached

            members, ok = await self._fetch_guild_members(guild_id)
            ttl = self.member_ttl_seconds if ok else 60
            self._members_cache[guild_id] = (time.monotonic() + ttl, members)
            return members

    async def _fetch_guild_members(
        self, guild_id: int
    ) -> tuple[dict[int, DiscordMemberInfo], bool]:
        result: dict[int, DiscordMemberInfo] = {}
        after: Optional[str] = None

        try:
            session = await self._get_session()
            while True:
                params: dict[str, str] = {"limit": "1000"}
                if after:
                    params["after"] = after
                url = f"{DISCORD_API_BASE}/guilds/{guild_id}/members"
                async with session.get(url, headers=self._auth_headers(), params=params) as resp:
                    if resp.status != 200:
                        logger.warning(
                            "Discord API GET /guilds/%s/members retornou status %s",
                            guild_id,
                            resp.status,
                        )
                        return result, False
                    batch = await resp.json()

                if not isinstance(batch, list) or not batch:
                    break

                last_id: Optional[str] = None
                for item in batch:
                    if not isinstance(item, dict):
                        continue
                    user = item.get("user") or {}
                    raw_uid = user.get("id")
                    if not raw_uid:
                        continue
                    uid = int(raw_uid)
                    last_id = str(raw_uid)
                    result[uid] = DiscordMemberInfo(
                        discord_id=uid,
                        username=str(user.get("username") or str(uid)),
                        global_name=(
                            str(user["global_name"]) if user.get("global_name") else None
                        ),
                        nick=str(item["nick"]) if item.get("nick") else None,
                        avatar_url=build_member_avatar_url(guild_id, item),
                    )

                if len(batch) < 1000 or not last_id:
                    break
                after = last_id

            return result, True
        except Exception as exc:
            logger.warning("Falha ao sincronizar membros da guild %s no Discord: %s", guild_id, exc)
            return result, False

    async def sync_guild(self, guild_id: int) -> int:
        """Força recarga do cache de guild e membros; retorna quantidade sincronizada."""
        self.invalidate_cache(guild_id)
        await self.get_guild_info(guild_id, force_refresh=True)
        members = await self.get_guild_members(guild_id, force_refresh=True)
        return len(members)

    async def _download_url(
        self, url: str, filename_hint: Optional[str] = None
    ) -> Optional[tuple[bytes, str]]:
        try:
            session = await self._get_session()
            async with session.get(url) as resp:
                if resp.status != 200:
                    return None
                data = await resp.read()
                if not data:
                    return None
                ct = _guess_content_type(resp.headers.get("Content-Type"), url, filename_hint)
                return data, ct
        except Exception as exc:
            logger.debug("Falha ao baixar imagem %s: %s", url, exc)
            return None

    async def _fetch_refreshed_media_url(
        self, canal_id: int, mensagem_id: int
    ) -> Optional[str]:
        if not self.enabled:
            return None
        try:
            session = await self._get_session()
            url = f"{DISCORD_API_BASE}/channels/{canal_id}/messages/{mensagem_id}"
            async with session.get(url, headers=self._auth_headers()) as resp:
                if resp.status != 200:
                    logger.warning(
                        "Discord API GET /channels/%s/messages/%s retornou status %s",
                        canal_id,
                        mensagem_id,
                        resp.status,
                    )
                    return None
                payload = await resp.json()
                if not isinstance(payload, dict):
                    return None
                return extract_media_url_from_message_json(payload)
        except Exception as exc:
            logger.warning(
                "Falha ao renovar URL da mensagem %s/%s: %s",
                canal_id,
                mensagem_id,
                exc,
            )
            return None

    async def fetch_apreensao_image(
        self, apreensao: Apreensao
    ) -> Optional[tuple[bytes, str]]:
        """
        Retorna `(bytes, content_type)` da imagem da apreensão com cache de 10 minutos.
        Se a URL salva expirou (403/404), renova automaticamente via mensagem original no Discord.
        """
        if not (apreensao.anexo_url or apreensao.anexo_filename):
            return None

        now = time.monotonic()
        cached = self._image_cache.get(apreensao.id)
        if cached and cached[0] > now:
            return cached[1], cached[2]

        result: Optional[tuple[bytes, str]] = None
        if apreensao.anexo_url:
            result = await self._download_url(
                apreensao.anexo_url, filename_hint=apreensao.anexo_filename
            )

        if result is None and apreensao.canal_id and apreensao.mensagem_id:
            refreshed_url = await self._fetch_refreshed_media_url(
                apreensao.canal_id, apreensao.mensagem_id
            )
            if refreshed_url:
                result = await self._download_url(
                    refreshed_url, filename_hint=apreensao.anexo_filename
                )

        if result is not None:
            data, content_type = result
            self._image_cache[apreensao.id] = (
                time.monotonic() + self.image_ttl_seconds,
                data,
                content_type,
            )
            return data, content_type

        return None
