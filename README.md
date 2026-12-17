<p align="center">
  <img src="assets/og_painel_gar.png" alt="Painel Tático G.A.R · 1º BPM" width="100%" />
</p>

# Painel Tático Web — G.A.R · 1º BPM (GTA V RP)

Interface web operacional e analítica (**React + TypeScript + Tailwind v4 + FastAPI**) criada para o desenvolvimento e organização de **Roleplay (GTA RP) no GTA V**, voltada ao acompanhamento de efetivo, produtividade, boletins de apreensão e emissão de relatórios em **PDF A4 vetorial** de uma corporação policial fictícia (**Grupamento de Apoio Rápido — 1º BPM**).

> [!NOTE]
> Projeto desenvolvido exclusivamente para fins de **Roleplay (GTA RP / GTA V)** e organização de comunidades no Discord, sem qualquer vínculo com instituições policiais reais.

> [!IMPORTANT]
> **Dependência obrigatória do Bot Discord (`gar-bot`):**
> Este painel **funciona em conjunto com o bot [`ronizada/gar-bot`](https://github.com/ronizada/gar-bot)**. O painel opera em modo **somente leitura e geração de relatórios** — é o bot no Discord quem gerencia e grava cadastros de pilotos, hierarquia, configurações do servidor e boletins de apreensão no banco de dados compartilhado (`PostgreSQL` ou `SQLite`).
> Sem o `gar-bot` conectado à mesma `DATABASE_URL`, o painel iniciará normalmente, porém sem dados operacionais.

---

## Telas e Recursos

- **Dashboard Operacional:**
  - Faixa de KPIs em tempo real com recorte por período (`24h`, `7d`, `30d`, `Tudo` e `Personalizado`).
  - Série temporal de apreensões, medidor radial de atividade do efetivo e barra segmentada de distribuição por cargo interno.
  - Análise operacional detalhada em abas (**Crimes / QRU**, **Veículos** e **Grupamentos de Apoio**) com paleta determinística sincronizada 1-para-1 com os códigos `#XXXX` dos boletins.
  - Destaques do período e feed de últimas apreensões.
- **Efetivo (Pilotos) & Perfil Individual:**
  - Visualização em **Lista/Tabela** (padrão) e **Grade**, ordenação por hierarquia ou produtividade, busca instantânea e filtros por cargo, patente e status.
  - Página de perfil completo do integrante com histórico de apreensões, participação semanal e tempo na G.A.R.
  - Sincronização sob demanda com a API do Discord para avatares e apelidos atualizados.
- **Boletins de Apreensão:**
  - Modo **Lista** compacto (padrão) e modo **Grade** com comprovantes fotográficos.
  - Badges `#XXXX` coloridos conforme o crime principal, busca avançada, filtros por período/QRU/apoio/piloto/foto e modal detalhado com lightbox.
  - Proxy de imagens no backend que renova automaticamente links expirados de anexos do Discord.
- **Relatórios Oficiais (PDF A4 Vetorial & PNG):**
  - Geração de relatórios gerais ou filtrados por piloto, cargo interno, crime (QRU) ou grupamento de apoio.
  - Pré-visualização fiel em formato **A4** com alternância **Papel A4 (claro)** / **Tático escuro**.
  - Exportação em **PDF vetorial nativo** (texto selecionável, gráfico vetorial, paginação automática e visto do Comando) e **PNG** em proporção A4, além de arquivo de relatórios salvos no banco.
- **Design System Precision Dark / Prata G.A.R:**
  - Alternância instantânea entre tema **Escuro** e **Claro** diretamente na barra lateral, busca global integrada e controles 100% customizados.

---

## Stack & Arquitetura

- **Frontend (`dashboard/`):** React 18, TypeScript, Vite 6, Tailwind CSS v4, Recharts, `jspdf` e `html-to-image`
- **Backend (`dashboard_api/`):** FastAPI, Uvicorn, SQLAlchemy `2.0` Async (`aiosqlite` / `asyncpg`), `aiohttp`
- **Camada Compartilhada (`database/` + `core/`):** mesmos modelos ORM e regras de timezone/apelido do **[`gar-bot`](https://github.com/ronizada/gar-bot)**

```text
gar-painel/
├── web_server.py                 # Entrypoint de produção (Uvicorn servindo API + SPA + /assets)
├── config.py                     # Leitura do .env e normalização de DATABASE_URL
├── dashboard/                    # Frontend React + TypeScript + Tailwind v4 (Vite)
│   ├── index.html                # Meta tags Open Graph / Twitter Card e fontes
│   └── src/
│       ├── pages/                # Dashboard, Pilotos, Perfil do Piloto, Apreensões e Relatórios
│       ├── components/           # Layout, gráficos, gauges, modais e documento A4
│       └── lib/                  # Cliente API, cores de crime e exportação PDF/PNG
├── dashboard_api/
│   ├── main.py                   # Rotas REST, CORS, /health, proxy de fotos e SPA fallback
│   ├── service.py                # Regras de agregação, filtros, rankings e relatórios
│   └── discord_sync.py           # Sincronização de avatares e renovação de anexos do Discord
├── database/                     # Modelos ORM e repositórios compartilhados com o gar-bot
├── core/                         # Helpers compartilhados (timezone, apelidos, UI)
├── assets/                       # Brasão e banners servidos em /assets
└── tests/                        # Suíte de testes da API e sincronização Discord
```

---

## Principais Endpoints da API

| Método | Rota | Descrição |
| --- | --- | --- |
| `GET` | `/health` | Healthcheck do serviço |
| `GET` | `/api/meta` | Metadados do servidor, cargos, patentes, QRUs e apoios |
| `GET` | `/api/dashboard` | KPIs, séries temporais, rankings e análises por período |
| `GET` | `/api/pilotos` | Lista filtrável e ordenável do efetivo |
| `GET` | `/api/pilotos/{discord_id}` | Perfil completo e histórico de apreensões de um piloto |
| `GET` | `/api/apreensoes` | Lista filtrável de boletins de apreensão |
| `GET` | `/api/apreensoes/{id}/foto` | Proxy da foto da apreensão com renovação automática de CDN |
| `POST` | `/api/relatorios/gerar` | Gera payload estruturado para o documento oficial A4 |
| `GET`/`POST`/`DELETE` | `/api/relatorios/salvos` | Gerenciamento do arquivo de relatórios salvos |
| `POST` | `/api/sync-discord` | Força sincronização de avatares e nomes com o Discord |

---

## Como Executar Localmente

### 1. Pré-requisitos
- Python `3.11+`
- Node.js `20+` e `npm`
- Banco de dados criado/populado pelo **[`gar-bot`](https://github.com/ronizada/gar-bot)** (SQLite ou PostgreSQL).

### 2. Backend Python
```bash
git clone https://github.com/ronizada/gar-painel.git
cd gar-painel

python -m venv .venv
# Windows (PowerShell):
.\.venv\Scripts\Activate.ps1
# Linux / macOS:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
```

Edite o `.env` apontando `DATABASE_URL` para o **mesmo banco usado pelo `gar-bot`**:

```env
DATABASE_URL=sqlite+aiosqlite:///./gar_bot.db
# Produção (PostgreSQL compartilhado com o gar-bot):
# DATABASE_URL=postgresql+asyncpg://usuario:senha@host:5432/gar_bot

DISCORD_TOKEN=
CORS_ORIGINS=https://seu-painel.discloud.dev
PORT=8080
```

> **Dica:** preencher `DISCORD_TOKEN` (o mesmo token do `gar-bot`) é opcional para subir o painel, mas necessário para carregar avatares dos pilotos e renovar URLs expiradas das fotos de apreensões.

### 3. Build do Frontend & Execução
```bash
cd dashboard
npm install
npm run build
cd ..

python web_server.py
```
Acesse em `http://127.0.0.1:8080`. *(No Windows, você também pode usar `iniciar_dashboard.bat`.)*

Para desenvolvimento com hot-reload do frontend:
```bash
# Terminal 1 (API na porta 8000):
uvicorn dashboard_api.main:app --reload --port 8000

# Terminal 2 (Vite na porta 5173):
cd dashboard && npm run dev
```

### 4. Rodar os testes
```bash
pytest -v
```

---

## Deploy em Produção (Discloud / VPS)

O modelo recomendado é rodar **`gar-bot`** e **`gar-painel`** como aplicações separadas conectadas ao **mesmo PostgreSQL**:

1. Execute `npm run build` dentro de `dashboard/` para gerar `dashboard/dist/`.
2. Renomeie `discloud.config.example` para `discloud.config` e ajuste o campo `ID=` para o seu subdomínio.
3. Configure `DATABASE_URL`, `DISCORD_TOKEN` e `CORS_ORIGINS` nas variáveis de ambiente da host (mesma rede privada/VLAN do PostgreSQL, se usar Discloud).
4. Verifique `https://seu-subdominio.discloud.dev/health` → `{"ok": true, "service": "gar-dashboard"}`.

---

## Privacidade & Dados

Este repositório público **não contém** tokens, credenciais, bancos de dados reais, domínios privados de produção ou dados pessoais de integrantes. Todos os testes utilizam exclusivamente registros fictícios.

## Licença

Distribuído sob a licença **MIT**. Consulte [`LICENSE`](LICENSE) para mais detalhes.
