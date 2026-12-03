# AGENTS.md — How to work in the Loupe repo

Loupe is a local web app for filing visual bugs into [BEADS](https://github.com/gastownhall/beads): paste a
screenshot, annotate it, and create a structured bead. What it is and how to run it → `README.md`. Design
authority → `DESIGN.md`. How agents consume Loupe's beads → `docs/AGENT_CONSUMERS.md`. What's next →
`ROADMAP.md`. `CLAUDE.md` is a symlink to this file.

## Commands

```bash
# Install (root workspaces + the separate e2e package)
npm install && (cd e2e && npm install && npx playwright install chromium)

# Dev: API on :3002, client on :5176 (see README "Configuration" to move them)
npm run dev

# Unit tests (Vitest, client + server)
npx vitest run

# Browser tests (Playwright). Test stacks use their own ports (3013/5191) and their own
# throwaway bead workspace, so they never touch your running Loupe or your trackers.
npm run test:e2e                                        # full suite, ~30 min
cd e2e && npm run test:spec -- specs/<name>.spec.ts     # one spec
npm run test:e2e:failed                                 # rerun last failures
# Without a terminal: e2e/.agent-last-run.log, e2e/test-results/.last-run.json

# Quality
(cd client && npx tsc --noEmit) && (cd server && npx tsc --noEmit) && npx eslint .
```

## Conventions

1. **Nothing is done until it works in a real browser.** A user-facing change is verified in the browser
   and gets a Playwright spec in `e2e/specs/` that reproduces it. Unit tests alone don't count.
2. **Work is tracked as beads.** Pass acceptance criteria in the structured field:
   ```bash
   bd create --title "..." --description "Why this exists." \
     --acceptance "- [ ] CODE PASS — <check>
   - [ ] BROWSER PASS — <user-facing check>" --type=bug --priority=2
   ```
   Name a bead's spec `e2e/specs/<bead-id>.spec.ts`; commit as `fix: thing [<bead-id>]`.
3. **TypeScript:** no `any`, no skipped tests, no hard-coded ports (read `PORT` / `VITE_PORT`).
4. **Design:** read `DESIGN.md` first. Never hard-code colour; use the `--shell-*`, `--priority-*` and
   `--loupe-*` tokens. The accent is mustard.

## Writing e2e specs

- Specs run against the suite's own workspace, `TEST_WORKSPACE` from `e2e/helpers/test-workspace.ts`
  (built fresh by `e2e/scripts/start-dev.sh`: prefix `lo`, seeded with the STILL HERE demo set). Use it for
  `bd` calls and `docs/ticket_images`; never the repo root. Create the beads a spec needs (through
  `POST /api/issues`, which refreshes the server's list) and delete them in `afterAll`.
- A second workspace: `e2e/helpers/alt-workspace.ts`. Clean up everything a spec creates.
- Only one Playwright run at a time (`e2e/.e2e-run.lock`): test stacks share Dolt and CPU.
- Tricks: Konva state via `window.Konva.stages`; canvas Clear uses `window.confirm`
  (`page.once('dialog', d => d.accept())`); select a bead by dispatching `loupe:select-bead`; wait for
  `live-indicator` before testing live (SSE) updates.
- Shared bridges, reuse them: `loupe:canvas-image` (push an image to the canvas), `loupe:annotation-created`
  (annotation → form). Portaled or fixed overlays need `z-[1000]` or higher (z-scale in `client/src/index.css`).

## Guardrails

- The e2e scripts free only their own test ports, and `e2e/scripts/kill-ports.sh` refuses the dev ports
  (3002/5176, or what your `.env` sets) and any process that isn't this repo's.
- One dev server at a time: stale `tsx watch` processes fight over the API port.
- The server has one active workspace; switching it from a test or script switches it for every open tab.
