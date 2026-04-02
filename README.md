# Aurora PocketBase — Shared Backend

PocketBase hooks and schema for the Aurora app ecosystem (GM, FM, PM).

Originally built by [CoFinca Aurora](https://www.cofincaurora.org) for managing community grants in rural Panama.

---

## What is PocketBase?

[PocketBase](https://pocketbase.io) is an open-source backend consisting of an embedded SQLite database, a REST API, user authentication, file storage, and realtime subscriptions — all in a single binary. Aurora uses PocketBase as the shared backend for all three frontend apps.

---

## Hooks

Aurora extends PocketBase with custom JavaScript hooks placed in the `pb_hooks/` directory. These run server-side and handle file processing, AI integration, external service bridges, and permission logic.

### Hook Descriptions

| File | Description |
|------|-------------|
| `heic_convert.pb.js` | Auto-converts HEIC/HEIF photo uploads to JPEG for browser compatibility |
| `heic_lib.js` | Helper library for HEIC conversion routines |
| `step_report.pb.js` | Generates AI-powered PDF reports for grant step completion |
| `trello_import.pb.js` | Processes Trello board JSON exports and creates PM cards, lists, and labels |
| `trello_lib.js` | Helper library for Trello import parsing and mapping |
| `public_api.pb.js` | Unauthenticated API endpoints exposing public card data (used by external map builder integrations) |
| `openai_proxy.pb.js` | Proxies OpenAI API calls from frontends, keeping API keys server-side |
| `ai_chat.pb.js` | AI chat assistant backend with context management and response streaming |
| `whatsapp_bridge.pb.js` | WhatsApp messaging bridge for notifications and updates |
| `whatsapp_lib.js` | Helper library for WhatsApp API interaction |
| `permissions.pb.js` | Role-based permission system controlling collection-level access |
| `permissions_lib.js` | Permission evaluation helper library |
| `rate_limit.pb.js` | API rate limiting to prevent abuse |
| `rate_limit_lib.js` | Rate limiting helper library (token bucket implementation) |
| `fm_wallet_balance.pb.js` | Auto-calculates and caches FM wallet balances on transaction changes |

### Required vs Optional Hooks

| Hook | Required | Notes |
|------|----------|-------|
| `permissions.pb.js` + `permissions_lib.js` | Yes | Core access control for all apps |
| `heic_convert.pb.js` + `heic_lib.js` | Recommended | Without this, HEIC uploads from iPhones will not display in browsers |
| `fm_wallet_balance.pb.js` | Recommended | Required if using Aurora FM; keeps wallet balances accurate |
| `rate_limit.pb.js` + `rate_limit_lib.js` | Recommended | Protects public endpoints from abuse |
| `step_report.pb.js` | Optional | Requires OpenAI API key for PDF generation |
| `trello_import.pb.js` + `trello_lib.js` | Optional | Only needed for Trello migration in Aurora PM |
| `public_api.pb.js` | Optional | Only needed if exposing card data to external tools |
| `openai_proxy.pb.js` | Optional | Required for AI features across apps; needs OpenAI API key |
| `ai_chat.pb.js` | Optional | Required for AI chat in GM and PM; needs OpenAI API key |
| `whatsapp_bridge.pb.js` + `whatsapp_lib.js` | Optional | Only needed for WhatsApp notification integration |

---

## Setup

### 1. Download PocketBase

Download the latest PocketBase binary for your platform from [pocketbase.io/docs](https://pocketbase.io/docs/).

### 2. Install Hooks

Clone this repository and place the hooks in PocketBase's hooks directory:

```bash
git clone https://github.com/nicolazza/aurora-pocketbase.git
cp aurora-pocketbase/pb_hooks/* /path/to/pocketbase/pb_hooks/
```

### 3. Configure Environment

Hooks that call external services require environment variables. Set these before starting PocketBase or place them in a `.env` file:

```bash
# Required for AI features (openai_proxy, ai_chat, step_report)
OPENAI_API_KEY=sk-...

# Required for WhatsApp bridge
WHATSAPP_API_TOKEN=your_token
WHATSAPP_PHONE_ID=your_phone_id

# Required for AssemblyAI transcription (used by PM)
ASSEMBLYAI_API_KEY=your_key
```

### 4. Start PocketBase

```bash
./pocketbase serve
```

PocketBase will be available at `http://127.0.0.1:8090`. The admin UI is at `http://127.0.0.1:8090/_/`.

---

## Collections

Aurora's data schema is defined as PocketBase collections. Collections can be created through the PocketBase Admin UI or imported from a schema file if one is provided.

Key collection groups:

- **GM collections** — `projects`, `tiers`, `photos`, `donors`, `scores`, and related tables for grants lifecycle management
- **FM collections** — `fm_wallets`, `fm_transactions`, `fm_labor_logs`, `fm_categories`, `fm_transfers` for financial tracking
- **PM collections** — `pm_boards`, `pm_lists`, `pm_cards`, `pm_threads`, `pm_checklists`, `pm_fields`, `pm_automations`, `pm_gm_metadata` for project management
- **Shared collections** — `users`, `notifications`, `settings`, `ai_conversations` used across all apps

---

## Sibling Repositories

| App | Description |
|-----|-------------|
| [aurora-gm](https://github.com/nicolazza/aurora-gm) | Grants Management — project scoring, step lifecycles, dashboards |
| [aurora-fm](https://github.com/nicolazza/aurora-fm) | Finance Manager — multi-wallet income/expense tracking |
| [aurora-pm](https://github.com/nicolazza/aurora-pm) | Project Manager — kanban boards, Gantt charts, and automations |

---

## License

[MIT](LICENSE)
