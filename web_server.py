from __future__ import annotations

import os
import sys

import uvicorn

from config import load_settings


def main() -> None:
    """Entrypoint de produção do Dashboard Web da G.A.R (Discloud TYPE=site, porta 8080)."""
    settings = load_settings()
    host = os.getenv("HOST", "0.0.0.0").strip() or "0.0.0.0"
    raw_port = os.getenv("PORT", "8080").strip()
    port = int(raw_port) if raw_port.isdigit() else 8080

    if not settings.discord_token or settings.discord_token == "SEU_TOKEN_AQUI":
        print(
            "[AVISO] DISCORD_TOKEN não definido — avatares e sincronização ao vivo do Discord ficarão limitados.",
            file=sys.stderr,
        )

    db_kind = "PostgreSQL" if settings.database_url.startswith("postgresql") else "SQLite"
    print(
        f"[G.A.R Dashboard] Iniciando servidor web em http://{host}:{port} (banco: {db_kind})",
        flush=True,
    )
    uvicorn.run(
        "dashboard_api.main:app",
        host=host,
        port=port,
        log_level=settings.log_level.lower(),
        proxy_headers=True,
        forwarded_allow_ips="*",
    )


if __name__ == "__main__":
    main()
