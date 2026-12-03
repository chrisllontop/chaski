# Workflow

Facts for the workflow skills (`npx skills add chrisllontop/skills`). Each line states something an agent cannot find by looking; config files, scripts and the other guides stay the source for everything else.

## Project

- Phase: published on npm as `chaskijs` since `0.1.0`, with Workers that apps deploy and that apply `migrations/` from the package. A release can't be pulled back from the Chaski projects that installed it, so storage changes follow `schema-change` and never edit a migration a release shipped (`.agents/database.md`, Changing schema); releases follow `release`.
- Product decisions: in the description of the pull request that builds them; the repository keeps no `docs/` folder. Technical conventions live in the guides in `.agents/`.
- Coding guides: `.agents/`, listed in `AGENTS.md` (Guides).
- Schema guide: `.agents/database.md`; new migration: `pnpm drizzle-kit generate --name <name>`.

## Apps

- Dashboard
  - Folder: `src/dashboard`, served by the Chaski Worker at `/`
  - Platforms: web
  - Sizes: desktop 1440×900
- chaski.sh (landing and docs)
  - Folder: `site/`
  - Platforms: web
  - Sizes: desktop 1440×900, phone 390×844

## Design

- Tool: Rhn Platform, Platform's desktop app, and its design canvas Designs. The app, open and signed in, serves the Designs MCP at `http://127.0.0.1:31764/mcp`, registered as the `rhn-platform` server (Claude Code; Codex: `codex mcp add rhn-platform --url http://127.0.0.1:31764/mcp`). An agent reads `get_guide({ topic: "paper-mcp-instructions" })` before any other Designs tool.
- Project: Chaski, `b58ef3b1-6140-448e-afc8-19d764376183`. Every file of the project uses its one design system, and every Designs write answers the values outside it with the nearest allowed ones (`list_flags` lists them for a page or a file).
- Product file: Chaski `8c08a13b-92e5-4d7d-acfd-de4f4cde4460`, with the pages chaski.sh (landing, docs, social card), Dashboard (one column per sidebar screen, its states stacked below) and Light mode (the light twins of a few dashboard screens). Copied from the Paper file «chaski dashboard» on 2026-12-03; the Paper files stay as they were, read-only.
- Design system: file Design system `c1448209-32bb-433f-b204-185d82057ffd` (kind `system`), page `Design system` (Logo, Color, Type, Components). Tokens and components belong to it, not to a product file, and a change reaches every file at once; a change to be tried first is made in a proposal. It has one mode: the dashboard's dark tokens are `--color-*` and its light ones `--color-light-*`, mirroring `src/dashboard/styles.css`; chaski.sh's own colors keep the names of `site/src/styles.css` (`--color-prose`, `--color-callout`, `--color-signal-ink`…), with `site-` before the code colors the dashboard also names (`--color-site-code-keyword`).
- Proposals: one Platform proposal per feature (`create_proposal` on the product file), named `Chaski · Propuesta · <tema>`, a new file linked to the product file, in the same folder and on the same design system. Every part of the same feature goes in that one proposal, one `Propuesta · <part>` page per part, also when several agents draw the parts at once (each on its own page).
- Approval and promotion: Christian's approval is recorded with `approve_proposal`, in his words, by the agent he gives it to, as soon as he gives it. A later change to what the proposal holds (its pages, frames, tokens or components) clears it; renaming the proposal, moving it, reordering its pages and comments don't. An approved proposal is promoted by following `get_guide({ topic: "promote-proposal" })`.
- Proposal and code: a feature's server code (the engine, its services, storage, the admin API, Workers, Durable Objects and Workflows) may be built while its proposal is drawn and reviewed. None of its UI is built before the proposal is approved.
- Promotion beside the build: once a proposal is approved, one agent builds its UI while another promotes the approved design into the product file, and into the design system when it adds or changes a part, at the same time. The pull request is marked ready only when both the code and the promotion are done, so merging it never leaves the product file behind the code.
- Proposal review: when a proposal is ready, share the file, its pages and screenshots, and stop there. Christian reviews it first and may ask questions; ask him to choose (question tool included) only once he says he is ready to decide.
- Languages: UI copy in English (`.agents/copy.md`); proposal pages in Spanish (page and artboard names, titles, labels, captions).
- Comments: a Designs comment thread from Christian counts as approved once it is fixed, in the product file or a proposal. Reply with what changed and mark it resolved (`reply_to_comment_thread`, `set_comment_thread_status`) in the same pass. In a proposal, the part it changed reads as decided, approved by Christian on the comment's date; when the proposal was already approved, the fix clears that approval, so the agent that fixed the thread records it again with `approve_proposal`, with the comment's words as the note. A thread stays open only when its target is ambiguous or it needs a choice its text doesn't make; say which and why.

## Delivery

- Gate: `pnpm check` and `pnpm build` before every push, including a push to an open PR; CI's Verify runs the same two (`AGENTS.md`, CI).
- Repo: `chrisllontop/chaski` (public), default branch `main`. Commit and PR conventions: `.agents/git.md`.
- Stacking: `gh stack`.
- Release labels: Release Drafter's, explained in `AGENTS.md` (CI): `breaking`, `feature` or `enhancement`, patch by default.
- Merges: Christian
- Release: publishing a GitHub `v*` release publishes `chaskijs` to npm through the Release workflow, never from a local machine (`AGENTS.md`, CI). A merge to `main` deploys chaski.sh through Workers Builds.

## Local run

- Fresh worktree: `pnpm i`, then `pnpm build:dashboard` before typechecking or testing.
- Seed: apply the migrations (`pnpm wrangler d1 migrations apply CHASKI_DB --local -c test/fixture/wrangler.jsonc`), start `pnpm dev`, then `curl -X POST localhost:8787/dev/seed` (`AGENTS.md`, Run it).
- Test accounts: none; `pnpm dev` signs in the identity under `access.dev` in `test/fixture/wrangler.jsonc`, as Cloudflare Access would.
- Invented emails: always invented, on `@example.com`; Wrangler keeps every email on disk under `test/fixture/.wrangler/tmp/email/` and sends none.
- Start (dashboard): `pnpm dev`, on port 8787, with no hot reload: rerun it after a dashboard change.

## Agents

- Scratch area: `~/.t3/scratch/<date>-chaski-<topic>/`, outside the repository, for logs, briefs and outputs.
- Strong-tier areas: the delivery engine (queue, retries, idempotency, held and dead deliveries); channel adapters and the encrypted channel settings (`CHASKI_SECRET`); Durable Objects, the scheduler Workflow and realtime events; Cloudflare Access and the user routes' recipient header; schema migrations and stored formats; the published contract (`src/contract`) and the `chaskijs` command, which edits a project's `wrangler.jsonc`.

## Tests

- Layers: Vitest's `worker`, `browser` and `node` projects (`AGENTS.md`, Tests). The dashboard's screens have no tests: check them in `pnpm dev`.
