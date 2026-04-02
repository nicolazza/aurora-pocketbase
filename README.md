# Aurora PocketBase -- Shared Backend

PocketBase hooks, schema, and server-side logic for the Aurora app ecosystem (GM, FM, PM). Provides authentication, permissions, AI integration, file processing, external service bridges, and real-time subscriptions.

Originally built by [CoFinca Aurora](https://www.cofincaurora.org) for managing community grants in rural Panama.

---

## Table of Contents

- [What is PocketBase?](#what-is-pocketbase)
- [Hooks](#hooks)
- [Collections](#collections)
- [Setup](#setup)
- [Environment and API Keys](#environment-and-api-keys)
- [Real-Time Subscriptions](#real-time-subscriptions)
- [Sibling Repositories](#sibling-repositories)
- [License](#license)

---

## What is PocketBase?

[PocketBase](https://pocketbase.io) is an open-source backend consisting of an embedded SQLite database, a REST API, user authentication, file storage, and real-time subscriptions -- all in a single binary. Aurora uses PocketBase as the shared backend for all three frontend apps.

---

## Hooks

Aurora extends PocketBase with custom JavaScript hooks placed in the `pb_hooks/` directory. These run server-side and handle file processing, AI integration, external service bridges, report generation, and permission enforcement.

### Hook Descriptions

| File | Description |
|------|-------------|
| `heic_convert.pb.js` | Auto-converts HEIC/HEIF photo uploads to JPEG for browser compatibility |
| `heic_lib.js` | Helper library for HEIC conversion routines |
| `step_report.pb.js` | Two endpoints: `/api/reports/step-completion` (AI-generated summary with budget tables) and `/api/reports/proof-document` (formal proof PDF). Requires OpenAI API key. Uses WeasyPrint and pdfunite for PDF generation if available on the system |
| `trello_import.pb.js` | Processes Trello board JSON exports and creates PM cards, lists, and labels |
| `trello_lib.js` | Helper library for Trello import parsing and mapping |
| `public_api.pb.js` | Two unauthenticated endpoints: `/api/public/card/:id` (bilingual description parsing with `---EN---`/`---ES---` markers, photos, labels) and `/api/public/board/:id/cards` (card picker for external map builder). Requires the board `is_public` flag to be set |
| `openai_proxy.pb.js` | Proxies OpenAI API calls from frontends, keeping API keys server-side |
| `ai_chat.pb.js` | AI chat assistant backend with context management. Guest rate limit: 20 requests/hour/IP. Authenticated requests route to `/api/aurora/chat` |
| `whatsapp_bridge.pb.js` | WhatsApp messaging bridge for card discussion sync and notifications |
| `whatsapp_lib.js` | Helper library for WhatsApp API interaction (Whapi) |
| `permissions.pb.js` | Enforces per-user board access and role-based collection rules across all apps |
| `permissions_lib.js` | Permission evaluation helper library |
| `rate_limit.pb.js` | API rate limiting to prevent abuse on public and guest endpoints |
| `rate_limit_lib.js` | Rate limiting helper library (token bucket implementation) |
| `fm_wallet_balance.pb.js` | Supplementary balance caching on transaction changes. Note: balance reconciliation is primarily handled app-side; this hook provides a server-side cache for cross-app queries |

### Required vs Optional Hooks

| Hook | Required | Notes |
|------|----------|-------|
| `permissions.pb.js` + `permissions_lib.js` | Yes | Core access control for all apps |
| `heic_convert.pb.js` + `heic_lib.js` | Recommended | Without this, HEIC uploads from iPhones will not display in browsers |
| `fm_wallet_balance.pb.js` | Recommended | Required if using Aurora FM; provides supplementary balance cache |
| `rate_limit.pb.js` + `rate_limit_lib.js` | Recommended | Protects public and guest endpoints from abuse |
| `step_report.pb.js` | Optional | Requires OpenAI API key; optionally requires WeasyPrint + pdfunite |
| `trello_import.pb.js` + `trello_lib.js` | Optional | Only needed for Trello migration in Aurora PM |
| `public_api.pb.js` | Optional | Only needed if exposing card data to external tools |
| `openai_proxy.pb.js` | Optional | Required for AI features across apps; needs OpenAI API key |
| `ai_chat.pb.js` | Optional | Required for AI chat in GM and PM; needs OpenAI API key |
| `whatsapp_bridge.pb.js` + `whatsapp_lib.js` | Optional | Only needed for WhatsApp notification integration |

---

## Collections

Aurora's data schema is organized into collection groups by app. Collections are created through the PocketBase Admin UI or imported from a schema file.

### GM Collections

| Collection | Purpose |
|------------|---------|
| `projects` | Grant projects with scoring, risk model, and lifecycle state |
| `tiers` | Steps/tiers within a project (budget, proof requirements, status) |
| `categories` | Project categories with colors and bilingual names |
| `cost_types` | Budget cost type definitions |
| `photos` | Project and step photos |
| `gm_donors` | Donor records with contribution history |
| `gm_budget_events` | Audit log of budget changes |
| `settings` | GM application settings (theme, algorithm thresholds, OpenAI key) |
| `wallets` | GM-level wallet references |
| `transactions` | GM-level transaction records |

### FM Collections

| Collection | Purpose |
|------------|---------|
| `fm_wallets` | Wallet definitions (cash, bank, digital) with opening balance |
| `fm_transactions` | Income, expense, and transfer records |
| `fm_labor_logs` | In-kind and community labor entries |
| `fm_wallet_categories` | Transaction categories with icons, colors, bilingual names, and GM cost type flags |
| `fm_labels` | Transaction labels (independent tagging) |
| `fm_user_wallet_access` | Per-user wallet access control records |

### PM Collections

| Collection | Purpose |
|------------|---------|
| `pm_boards` | Board definitions (type, category, colors, settings) |
| `pm_lists` | Lists within boards (type, sort order, auto-assign rules) |
| `pm_cards` | Cards with description, dates, members, labels, location |
| `pm_labels` | Board-scoped labels with colors and automation config |
| `pm_card_comments` | Comments on cards with reactions and pin status |
| `pm_card_attachments` | File and image attachments on cards |
| `pm_threads` | Threaded discussion entries |
| `pm_interventions` | Intervention records for GM step completion |
| `pm_custom_fields` | Custom field definitions (15 types) per board |
| `pm_notifications` | User notification records |
| `pm_activity_log` | Card and board activity history |
| `pm_inbox_state` | Per-user inbox read/unread state |
| `pm_gm_metadata` | Mirrored GM data (scoring, checklists, status) on PM cards |
| `pm_mindmaps` | Mind map data per card (JSON structure) |
| `pm_field_notes` | Per-user, per-board field notes |
| `pm_models` | Card model/template definitions |
| `pm_settings` | PM application settings (WhatsApp config, AI prompts, AssemblyAI key) |
| `pm_map_projects` | Map project locations for research boards |

### Shared Collections

| Collection | Purpose |
|------------|---------|
| `users` | User accounts with roles, 2FA, and profile data |
| `error_logs` | Client-side error reports from all apps |
| `rate_limit_blocks` | Rate limiting state (blocked IPs and timestamps) |
| `ai_conversations` | AI chat conversation history |

---

## Setup

### 1. Download PocketBase

Download the latest PocketBase binary for your platform from [pocketbase.io/docs](https://pocketbase.io/docs/).

### 2. Install Hooks

Clone this repository and copy the hooks into PocketBase's hooks directory:

```bash
git clone https://github.com/nicolazza/aurora-pocketbase.git
cp aurora-pocketbase/pb_hooks/* /path/to/pocketbase/pb_hooks/
```

### 3. Import Schema

If a `pb_schema.json` file is provided, import it through the PocketBase Admin UI under Settings > Import Collections. Otherwise, create the collections manually following the tables above.

### 4. Start PocketBase

```bash
./pocketbase serve
```

PocketBase will be available at `http://127.0.0.1:8090`. The admin UI is at `http://127.0.0.1:8090/_/`.

---

## Environment and API Keys

Aurora stores API keys in PocketBase collections rather than system environment variables. This keeps configuration portable and editable through the admin UI.

| Key | Stored In | Used By |
|-----|-----------|---------|
| OpenAI API key | `settings` collection | `openai_proxy.pb.js`, `ai_chat.pb.js`, `step_report.pb.js` |
| Whapi API token (`whapi_api_token`) | `pm_settings` collection | `whatsapp_bridge.pb.js` |
| AssemblyAI API key | `pm_settings` collection | Meeting transcription in Aurora PM |

No system-level environment variables are required. All configuration is read from the database at runtime by the hooks that need it.

**Optional system dependencies** (not required but enhance functionality):
- **WeasyPrint** -- used by `step_report.pb.js` for HTML-to-PDF rendering
- **pdfunite** -- used by `step_report.pb.js` to merge multi-page PDFs

---

## Real-Time Subscriptions

PocketBase provides WebSocket-based real-time subscriptions. In the Aurora ecosystem, real-time subscriptions are primarily used by **Aurora PM** for:

- Live card updates (flash/blink animations when data changes)
- Board-level change notifications
- FM Link custom field (live transaction totals)
- Inbox and notification delivery

Aurora GM and FM use standard REST polling for data refresh.

---

## Sibling Repositories

| App | Description |
|-----|-------------|
| [aurora-gm](https://github.com/nicolazza/aurora-gm) | Grants Management -- project scoring, step lifecycles, dashboards |
| [aurora-fm](https://github.com/nicolazza/aurora-fm) | Finance Manager -- multi-wallet income/expense tracking with labor logs |
| [aurora-pm](https://github.com/nicolazza/aurora-pm) | Project Manager -- kanban boards, Gantt charts, automations, and mind maps |

---

## License

[MIT](LICENSE)
