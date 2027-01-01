# Visual Design Contract

`AGENTS.md` is the canonical statement of the blank-canvas rule — check
`app/routes/_index.tsx` and `app/global.css`, preserve any real UI/brand
already there, and only treat the canvas as blank when those files still show
the starter's placeholder. This file does not restate that rule; it records
**this app's** visual direction. The fields below are the source of truth for
that direction: once filled in, read and preserve them on every build; while
they are still empty, the first substantial UI pass fills them in.

## Non-negotiable: impress by default

When this app is still a blank canvas, every app generated from this template
must look **spectacular on first load**, even when the build prompt gives no
design direction. "Looks like a clean, intentional product" is the floor, not
the goal. When no direction is supplied, you still commit to one — do not
default to safe gray SaaS:

- Commit to one concrete visual world (see the `frontend-design` skill and its
  `references/visual-direction.md`). Do not ship the neutral placeholder theme.
- Choose a product-fitting accent family and set it in the `app/global.css`
  tokens for **both** light and dark. Never leave the 0%-saturation default as
  the shipped palette.
- Establish a clear type hierarchy, a consistent spacing rhythm, and one
  signature detail (a considered empty state, a distinctive header, a crafted
  primary action) that makes the surface feel designed for its domain.
- Get focus, hover, empty, loading, and dark-mode states right — that polish is
  the difference between an AI demo and a product.

Pick a direction and execute it fully; never average toward generic SaaS. Once
a direction is established and recorded below, preserve and extend it rather
than starting over unless otherwise directed to.

## Fill in before building the first surface

Once the fields below are filled in, they describe this app's established
visual direction — read and preserve them on every subsequent build; do not
re-derive a new direction. The first UI pass must fill these fields in as
part of that build, not leave them as an empty template.

- Product mode: `operate`
- Audience and cadence: Reward collectors checking in daily.
- Visual world (name + the feeling it creates): Mesobe after dark; festive, friendly, and rewarding.
- Palette family + neutral undertone: Vivid lime and warm gold against deep forest-green neutrals.
- Type treatment: Rounded, highly legible sans serif with bold numerical emphasis.
- Composition: Mobile-first stacked dashboard with a persistent bottom navigation.
- Shape language: Soft rounded cards, pill actions, and glowing circular icons.
- Anti-references (defaults this app must not drift toward): Flat gray enterprise dashboards and stark, clinical finance interfaces.

## Telegram broadcasts

Authorized admins can create a text broadcast or attach a JPEG/PNG image, then send it to the current wallet registry (including users already known before `/start` tracking is added). New bot `/start` updates are recorded for future broadcasts. The admin explicitly starts a delivery; each request handles a bounded batch and persists per-recipient state. Keep the composer in the existing admin workspace and show queued, sent, failed, and interrupted/uncertain counts distinctly. If Telegram rate-limits, pause and resume after its retry delay. Never automatically resend a delivery left `sending` after an interrupted request; it may already have reached Telegram, so an admin must resolve it as sent or explicitly retry with duplicate-risk warning. Image bytes must use configured durable upload storage and never SQL/base64. If storage is unavailable, image selection fails visibly and text-only remains usable.

Decision log: (1) Synchronous loop in one route: rejected because serverless request limits can interrupt sends and leave partial results. (2) Untracked loop in a persistent app process: rejected because hosting includes serverless/sleeping environments. (3) SQL-backed per-recipient queue processed in bounded admin-triggered requests: selected because it can resume after a browser/server interruption and avoids automatic duplicate retries. `/start` is the recipient signal because this bot cannot message a private account before the user has opened the bot. Existing wallet IDs are included only in the initial migration of recipients as selected by the admin. A `/stop` opt-out flow was not chosen because the user explicitly selected all `/start` users and did not request subscriptions.

## Admin operations workspace

Audience: authorized operators reviewing deposits, payouts, and redeem codes. The `/admin` route is the overview; its three existing sections remain the source of truth for review and code creation. Choose a wide responsive operations workspace with a compact navigation rail on desktop and horizontally scrollable section links on small screens, preserving Mesobe's forest, lime, and gold palette. Review queues use status filters, fast local search over the loaded records, explicit loading/error/empty states, and reason capture for rejects. Financial approval/payment actions require a confirmation dialog. Search only narrows the server's existing recent-record result; it does not imply pagination or a complete historical search.

Decision log: (1) Expand the existing mobile wallet canvas: rejected because the 560px ceiling and decorative mobile layout make queue review inefficient. (2) Replace it with a neutral enterprise console: rejected because it conflicts with the app's established Mesobe identity. (3) Extend the existing routes and APIs into a responsive operations workspace: selected because it preserves access checks, business operations, and brand while improving queue clarity and speed. The separate `/api/admin/me` check gates all rendered admin data; failures remain explicit and retryable. The overview distinguishes completed social claims from all-time and today’s credited ad tasks; today uses the app’s UTC day boundary. `/admin/social-tasks` lets authorized operators fund TikTok and Instagram campaigns from their MESOBE wallet, then review private screenshots and same-platform profile links before MESOBE is credited. Users cash out through the existing withdrawal queue. New mutation types, desktop authentication, pagination, and destructive code-management flows are intentionally outside this UI completion.

## Required channel access

Use a focused, non-dismissible dialog over the current screen when required Telegram channel membership is missing. Keep the existing forest, lime, and gold styling; list the channel links before the verify action. Show checking and retry states in place, and let the dialog scroll on narrow or short screens. Membership is checked again on app entry; an unavailable check must offer retry instead of suggesting success. A full-screen replacement was rejected because it hides the user's destination; a dismissible notice was rejected because access is required.

## Agent-Native is structural, not visual

This shell already meets the Agent-Native contract: data in SQL, actions as the
single source of truth, application state for navigation/selection, and
real-time sync. **Chat and the agent rail are opt-in, not default.** Build the
product UI first. Add an `AgentSidebar`, a full-page chat route, or
`sendToAgentChat` handoffs only when the user asks for agent interaction — and
when you do, follow `agent-native-toolkit` and `frontend-design` → Agent
Surface And Page Boundaries so the surfaces are wired correctly.

## Guardrails

- Keep semantic token names and shared component seams intact; express the
  direction through token _values_, type, spacing, and composition — not by
  forking the design system.
- Density comes from data, not prose. Subtract explanatory chrome; never
  subtract the visual craft that makes the app impressive.
- Compare against real products in the chosen mode, not against the starter.
- Style with Tailwind utilities on the elements themselves. The preview reloads
  on every file write, so markup that depends on classes you haven't written
  yet renders unstyled mid-build. If a surface genuinely needs custom CSS in
  `app/global.css`, write it before, or in the same step as, the markup that
  uses it.
