# App — Agent Guide

This starter ships as a blank Agent-Native app canvas — that describes its
initial state, not necessarily its current one. See `DEVELOPING.md` before
making any source code change.

## Skills

Search with `rg --hidden --follow`; read the exact linked guide before deeper work. `.agents/skills/build-an-app/SKILL.md` — start here for vague requests to create a domain app. `.agents/skills/adding-a-feature/SKILL.md` — cross-area feature checklist. Data/integrations: `.agents/skills/actions/SKILL.md`, `.agents/skills/storing-data/SKILL.md`, `.agents/skills/security/SKILL.md`, `.agents/skills/secrets/SKILL.md`, `.agents/skills/sharing/SKILL.md`. UI: `.agents/skills/frontend-design/SKILL.md`, `.agents/skills/shadcn-ui/SKILL.md`, `.agents/skills/client-side-routing/SKILL.md`. Agent context/workflows: `.agents/skills/context-awareness/SKILL.md`, `.agents/skills/real-time-sync/SKILL.md`, `.agents/skills/reliable-mutations/SKILL.md`, `.agents/skills/performance/SKILL.md`, `.agents/skills/delegate-to-agent/SKILL.md`. Framework: `.agents/skills/agent-native-docs/SKILL.md`, `.agents/skills/agent-native-toolkit/SKILL.md`, `.agents/skills/customizing-agent-native/SKILL.md`.

Use local docs only (no web research): `pnpm action docs-search --query "<topic>"`, `pnpm action docs-search --slug "<slug>"`, `pnpm action docs-search --list`, `pnpm action source-search --query "<pattern>"`, `pnpm action source-search --path <path>`, or `pnpm action source-search --list`. For external-agent integrations, read `pnpm action docs-search --slug "external-agents"`.

This repo is a single standalone app (`agent-native.scaffold.shape:
"standalone"`), not a workspace root. If the user asks for a workspace, a
platform or suite of apps, a second app, an app shell or launcher, or Dispatch,
read the `multi-app-workspace` skill before touching the repo layout.

## Core rules

- UI feedback: target 100 ms, never exceed 400 ms; acknowledge before network work.
- Normal app data must flow through actions. Keep actions deterministic and focused; use agent chat/AgentSidebar for AI work and follow-ups in the same thread. Keep structured state in SQL and large files in configured storage; persist references only.
- For external integrations, inspect the workspace/provider connection catalog first; reuse its scoped resolver. Never hardcode credentials, webhook URLs, or private/customer data.
- Never fabricate. Report failures and recover; verify writes by reading the row or screen. Navigation is in `<current-screen>`; use `view-screen` for fresh visible-record details.

For custom branding, keep `server/plugins/agent-native-email-branding.ts` aligned: `app.name` appears in transactional email and optional `app.logoUrl` must be an absolute HTTPS URL.

## Application state

- `navigation` describes the view and selected ids. The default home view is
  `home` at `/` (blank app canvas). No agent rail or chat is mounted by
  default; add one only when the user asks.
- Use `navigate` when supported and `view-screen` for a fresh read of visible details; basic navigation is already in `<current-screen>`.

## Admin overview

The signed Telegram admin-only overview reports unique users, completed social claims, and credited ad-task completions (all-time and today in UTC). Pending and cancelled ad sessions do not count.

## TikTok and Instagram social tasks

Authorized admins manage external social tasks at `/admin/social-tasks`. `POST /api/admin/social-tasks` creates and funds a TikTok or Instagram task from the admin's MESOBE wallet using the standard campaign escrow and fee. Users submit a same-platform username and a screenshot through `POST /api/social/task-proof-image`, which forwards it to the private Telegram proof channel and returns a user-owned upload id; `POST /api/social/campaigns/:id/submit` consumes it with the username and stores the canonical platform profile URL. Neon stores Telegram file, chat, message, MIME, and upload-time references only, never screenshot bytes. Admins view images through the protected `/api/admin/social-task-submissions/:id/image` proxy, which calls Telegram's `getFile` server-side. Only pending proof is credited after `POST /api/admin/social-task-submissions/:id/review` approves it. Rejected proof can be submitted again. The resulting MESOBE goes to the user's wallet; cash/crypto withdrawal remains in the normal admin payout queue. Configure `TELEGRAM_BOT_TOKEN` and `TELEGRAM_PROOF_CHANNEL_ID` in the deployment environment, and make the bot an admin in the private channel.

## Telegram broadcasts

The `/admin/broadcasts` UI creates text or uploaded-image messages for registered bot users. Existing wallet users are backfilled once; future recipients are captured when the webhook receives `/start`, and users who block the bot are excluded from later broadcasts. `create-telegram-broadcast`, `list-telegram-broadcasts`, `process-telegram-broadcast-batch`, `retry-failed-telegram-deliveries`, and `resolve-telegram-broadcast-delivery` are UI-only actions (`agentTool: false`) and require signed Telegram admin headers. The multipart `POST /api/admin/broadcast-image` route also checks `requireAdmin` and fails closed when durable file storage is unavailable. Delivery is batched and persisted; do not automatically retry `sending`/`uncertain` deliveries because Telegram may already have accepted them. A retry of an uncertain delivery can duplicate a message and requires an explicit admin confirmation.

## Building a domain app

Choose the primary workflow and route before editing. Build on the blank canvas in `app/routes/_index.tsx` or add domain routes under `app/routes/`. This starter has no Chat route, sidebar, header, or agent rail; add only the navigation the product needs. Set `app.homePath` in the existing `defineAppConfig` in `server/plugins/config.ts` as `DEVELOPING.md` describes.

Use `adding-a-feature` for functional parity and `frontend-design` for a user-facing screen. Keep feature guidance here and update `README.md` as `DEVELOPING.md` describes. After all edits, run one typecheck, one doctor check, and one browser smoke of the primary workflow and its authenticated landing. Skip production build and extra test suites.

Before building common workspace or agent UI, read `agent-native-toolkit`; for supported customization, read `customizing-agent-native`.

- Guarded verification: run `pnpm agent-native:doctor`; fix findings before done.

## App quality

Apply the five stages in `app-quality-bar` before presenting changed workflows as ready. Keep the design decisions in `DESIGN.md` and routing and actions in `app.manifest.ts`. Use the 12-row blind visual review and 60-second Playwright walkthrough against the running app.
