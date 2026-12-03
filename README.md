<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/loupe-wordmark-dark.svg">
    <img src="docs/brand/loupe-wordmark-light.svg" alt="Loupe" width="440">
  </picture>
</h1>

Visual bug capture and BEADS issue creation — paste a screenshot, annotate it, and create a structured issue in under 60 seconds.

![Loupe on its demo data: a screenshot goes onto the canvas, an arrow is drawn on it, a title is typed, and Ctrl+Enter files the new bead into the list](docs/demo.gif)

## Demo

The GIF above shows the core loop: **paste or upload a screenshot → annotate it → type a title → `Ctrl+Enter`**. The annotated image is attached to the new bead for you. Loupe keeps capture, the issue form and your bead list visible at once, so you never context-switch mid-bug.

## Features

- **Screenshot capture** — paste from clipboard (`Ctrl+V`) or upload directly onto the canvas void
- **Annotation tools** — rectangles, arrows, text, freehand, eraser with undo/redo
- **Multi-screenshot** — attach multiple images per bead; filmstrip on the canvas
- **Type-driven form** — bug / task / feature / epic / chore / decision icon grid with dynamic fields; new beads start with CODE and BROWSER acceptance-criteria checks filled in, which you can edit or remove
- **Panel shell** — List, Detail and Canvas by default; Table, Kanban and Mission panels toggle on from the header; drag and resize them (`react-grid-layout`)
- **Kanban board** — screenshot hero cards, line column headers, drag-and-drop status, unified filter bar
- **List view** — sortable table with click-to-copy bead IDs
- **Command palette** — `⌘K` for views, recent beads, and quick actions
- **COPY CONTEXT** — one-click prompt for Claude Code / Cursor agents (claim → reproduce → test → close)
- **HTML export** — self-contained chalkboard-themed bead export (offline-safe, no CDN)
- **Light / dark theme** — chalkboard minimal aesthetic; preference persisted in `localStorage`
- **Draft autosave** — form state survives reloads
- **Keyboard shortcuts** — full set with `?` overlay; `F11` focus mode

## Tech Stack

| Layer          | Choice                                        |
| -------------- | --------------------------------------------- |
| Server         | Node.js 20+, TypeScript, Express 4            |
| Client         | React 18, TypeScript, Vite 8, Tailwind CSS v3 |
| Annotation     | react-konva + Konva.js                        |
| Kanban DnD     | @dnd-kit                                      |
| Issue tracking | BEADS (`bd` CLI) + @herbcaudill/beads-sdk     |
| Tests          | Vitest (unit) + Playwright (e2e)              |

## Installation

### Prerequisites

- **Node.js 20+** (developed on 24) and npm 10+
- **Git**
- **`bd` CLI** — the [BEADS](https://github.com/gastownhall/beads) issue tracker (formerly `steveyegge/beads`). Loupe shells out to `bd`, so it must be installed and on your `PATH`. Loupe auto-detects `~/.local/bin/bd` and `~/bin/bd`; if `bd` lives elsewhere, point Loupe at it with `BD_BIN` (see [Configuration](#configuration)).

Install `bd` with one of the commands from the [BEADS README](https://github.com/gastownhall/beads):

```bash
brew install beads          # macOS / Linux (BEADS' recommended way)
npm install -g @beads/bd    # or with npm
```

- **Dolt** (only for **Setup** on a new project) — [install Dolt](https://docs.dolthub.com/introduction/installation).
  Opening the demo workspace or a project that already uses BEADS doesn't need it: `bd` keeps those in its built-in
  database. Setup runs a Dolt server for the project, and Dolt needs to know who you are. If you've never used Dolt:

  ```bash
  dolt config --global --add user.name "Your Name"
  dolt config --global --add user.email "you@example.com"
  ```

  (If you skip this, Setup uses the project's git name and email for that project's database only, or tells you
  these two commands.)

Verify the prerequisites:

```bash
node --version    # v20+   (v24 recommended)
bd version        # any 1.x
dolt version      # only needed for Setup on a new project
```

### Install

```bash
git clone https://github.com/shawnpjennings/loupe.git
cd loupe
cp .env.example .env   # optional — only if bd isn't auto-detected or you want non-default ports
npm install            # installs the server + client workspaces
```

`npm install` also sets up this clone's git hooks (husky, via the `prepare` script).

### Run in development

```bash
npm run dev            # API on :3002 · client on :5176 (open this one); other ports: see Configuration
```

If either port is already taken (for example by another Loupe), `npm run dev` stops with "Port … is already in use". Pick other ports: `PORT=3702 LOUPE_CLIENT_PORT=5702 npm run dev`, or set them in `.env`.

Vite proxies `/api` to the server, so open **http://localhost:5176**. The `dev` script puts `~/.local/bin` and `~/bin` on `PATH` and reads `.env` (values you set on the command line win), so `bd` resolves even when your shell PATH isn't inherited.

### First run

Loupe shows the beads of one **workspace** at a time: a project folder with a `.beads/` directory. The
first time you run it from this repo it opens the repo's own workspace (shown by its folder name, e.g. **loupe**,
in the workspace menu), which ships with the beads of a small demo project, **STILL HERE**, so there is something to
click on. On first start Loupe sets up its database
from `.beads/issues.jsonl` by itself (`bd init`), with no Dolt server needed.

To work on your own project, open the workspace menu (the name at the top left):

- **SETUP** starts BEADS in a folder that doesn't have it yet (needs Dolt, see [Prerequisites](#prerequisites)). On a folder that already uses BEADS it changes nothing and says it is ready.
- **SCAN** looks through a folder you name (`~/projects` by default) and adds every BEADS workspace it finds.
- **BROWSE** opens a folder picker to add one folder that already uses BEADS.

Below those, once you have more than one workspace, the menu lists them with their open-bead count and when you
last used them. Click a name to switch to it; hover a row to rename it or remove it from the list. Switching
changes the workspace in every open Loupe tab.

`bd` may warn that `.beads` has permissions `0775`; Loupe works either way (`chmod 700 .beads` silences it).

**Where Loupe keeps your settings:** the list of workspaces you added and the last one you opened live in
`~/.loupe/` (set `LOUPE_HOME` to use another folder); `bd` and Dolt keep their own settings in `~/.dolt/`.
Deleting `~/.loupe/` resets Loupe to a fresh start; your beads are untouched (they live in each project's `.beads/`).

### Run in production

```bash
npm run build          # builds server/dist + client/dist
npm start              # serves the built app on http://localhost:3001
```

`npm start` is shorthand for the bundled CLI. Use it directly to pick a port or auto-open a browser:

```bash
node bin/loupe.js start --port 4000 --open
node bin/loupe.js --help
```

`loupe start` refuses to run until `npm run build` has produced `server/dist` and `client/dist`.

## Verify your install

Confirm everything is wired up before filing your first bug:

```bash
# 1. Unit tests (server + client, Vitest)
npm test

# 2. Browser tests (optional; Playwright — e2e is a separate package)
(cd e2e && npm install && npx playwright install chromium)
npm run test:e2e       # full suite, about 30 minutes; test servers on :3013 / :5191 (PORT / VITE_PORT to change)

# 3. Smoke test the running app
npm run dev            # then open http://localhost:5176
#   → paste a screenshot (Ctrl+V), type a title, press Ctrl+Enter
#   → the new bead appears in the LIST panel and via `bd list`
```

The browser tests start their own API and client on the test ports **3013** and **5191**, and free those two ports first (stopping whatever an earlier test run left there). They never touch the dev ports: the port-freeing script refuses **3002** and **5176**, and the `PORT` / `LOUPE_CLIENT_PORT` in your `.env` if you moved them, so a Loupe you already have running is safe. It also only stops a Node process started from this repo: if something else holds 3013 or 5191, the run stops and says so; free the port or pick others (`PORT=… VITE_PORT=… npm run test:e2e`).

The browser tests never open this repo's `.beads/` or your own projects. Each run builds a throwaway bead workspace under `/tmp` (`/tmp/loupe-e2e-main-<port>/loupe`), fills it with the demo beads, and runs a Dolt server for it, so they need [Dolt](https://docs.dolthub.com/introduction/installation) installed. Loupe's own settings come from a temporary copy of `~/.loupe`, so your workspace list is not changed.

If `bd version` works but Loupe shows "Server unreachable", the API process isn't running or `bd` isn't on its `PATH` — set `BD_BIN` in `.env` and restart.

## Updating

Loupe is run from a git checkout, so updates are a pull plus a reinstall:

```bash
git pull
npm install            # picks up dependency changes
npm run build          # only if you run the production server (npm start)
```

Then restart whichever server you run (`npm run dev` or `npm start`). Your beads live in BEADS/Dolt and your screenshots in your workspace, so updating Loupe never touches your data. To update the `bd` CLI itself, follow the [BEADS](https://github.com/gastownhall/beads) release notes.

## Keyboard Shortcuts

Press `?` (or click **? SHORTCUTS** in the footer) for this list in the app.

| Key                             | Action                                                                    |
| ------------------------------- | ------------------------------------------------------------------------- |
| `Ctrl+V`                        | Paste screenshot                                                          |
| `Ctrl+S`                        | Save images to project                                                    |
| `Ctrl+Enter`                    | Create / save bead                                                        |
| `Ctrl+Z` / `Ctrl+Shift+Z`       | Undo / Redo                                                               |
| `Ctrl+K` / `⌘K`                 | Command palette                                                           |
| `/`                             | Search beads (List panel)                                                 |
| `V` `R` `A` `T` `F` `E` `N` `B` | Select, Rectangle, Arrow, Text, Freehand, Eraser, Number, Numbered region |
| `F11`                           | Focus mode                                                                |
| `Escape`                        | Exit focus / close a dialog                                               |
| `?`                             | Shortcuts overlay                                                         |

## Agent Workflow

Loupe beads are structured for AI agents. Use **COPY CONTEXT** in the Detail panel to copy a ready-made prompt
for one bead, or have an agent find the beads you filed with a screenshot (Loupe adds the `has-screenshot` label
on its own; it adds no other label):

```bash
bd list --label has-screenshot --status open --json
```

See [docs/AGENT_CONSUMERS.md](./docs/AGENT_CONSUMERS.md) for the screenshot paths, the description sections for
each bead type, the acceptance-criteria field and the `bd show --json` shape.

## Project Structure

```
client/src/
  components/
    shell/             # AppChrome, PanelShell and the 6 panels (List, Detail, Canvas, Table, Kanban, Mission)
    CaptureCanvas/     # Konva annotation canvas
    IssueForm/         # Type-driven create form
    Kanban/            # Board view + chalkboard cards
    ListView/          # Sortable table
    BeadEditor.tsx     # Detail panel + COPY CONTEXT
server/src/
  routes/              # Express API
  services/            # BEADS CLI, image storage, HTML export
e2e/specs/             # Playwright browser tests
DESIGN.md              # Visual source of truth: tokens, type, components
```

## Configuration

Copy `.env.example` to `.env` to override defaults. All values are optional — Loupe runs with sensible defaults out of the box. A value set on the command line wins over `.env` (`PORT=3702 LOUPE_CLIENT_PORT=5702 npm run dev`).

| Variable              | Default              | Purpose                                                                                  |
| --------------------- | -------------------- | ---------------------------------------------------------------------------------------- |
| `BD_BIN`              | auto-detected        | Full path to the `bd` CLI when it isn't on the inherited `PATH`                          |
| `PORT`                | `3002`               | API server port in development. The dev client's `/api` proxy follows it                 |
| `LOUPE_CLIENT_PORT`   | `5176`               | Dev client (Vite) port                                                                   |
| `LOUPE_HOST`          | empty (localhost)    | Dev client listens on localhost only. Set `0.0.0.0` to reach it from your LAN or tailnet |
| `LOUPE_ALLOWED_HOSTS` | empty                | Extra hostnames the dev client answers to (comma-separated), e.g. a tailnet name         |
| `VITE_API_PORT`       | `PORT`               | Overrides the port the dev proxy sends `/api` to                                         |
| `VITE_API_BASE`       | empty (Vite proxies) | Set only for direct API calls when not using the dev proxy                               |
| `NODE_ENV`            | `development`        | Standard Node environment flag                                                           |
| `BD_EXPORT_GIT_ADD`   | `false`              | `true` lets bd `git add` `.beads/issues.jsonl` after each write, as bd does on its own   |

The API server always listens on `127.0.0.1`. With `LOUPE_HOST` set, anyone who can reach the dev client can read and edit your beads through its `/api` proxy, so only expose it on networks you trust.

Screenshot location is a per-workspace setting (`.loupe.json`), not an environment variable — see below.

### Image storage

Screenshots save to `docs/ticket_images/` relative to your workspace root, so the image a bead links to lives in the
same repo as the bead. A screenshot (pasted, uploaded from either **Upload Screenshot** button, or sent by Flameshot) stays
on the canvas until you create the bead; then the annotated image is saved, once. Override the location per-workspace
with a `.loupe.json` in the workspace root (for example `"screenshotDir": ".loupe-shots"`, then add that folder to your
`.gitignore` to keep screenshots out of git):

```json
{ "screenshotDir": "docs/ticket_images" }
```

### What using Loupe changes in your project

After you create a bead with a screenshot, `git status` in that project shows:

- `.beads/issues.jsonl` **modified, not staged**: bd keeps this export of your beads up to date. Commit it when you
  want your beads in git. (bd on its own would also `git add` it after every write; Loupe turns that off for the `bd`
  it runs. Set `BD_EXPORT_GIT_ADD=true` in `.env` to get bd's behaviour back.)
- the new screenshot, **untracked**, under `docs/ticket_images/` (or your `screenshotDir`).

bd's database and local files (`.beads/embeddeddolt/`, `backup/`, `export-state.json` and the like) are covered by the
`.gitignore` bd writes in `.beads/`. A project set up by an older bd may have a shorter `.beads/.gitignore`; if those
show up as untracked, add them to it. Loupe never commits for you; the one exception is **Setup** on a brand-new project,
which runs `bd init`, and bd makes its usual first commit.

## Flameshot → canvas (optional)

Loupe can receive a screenshot straight onto the canvas from any tool that pipes
an image to a command — most usefully [Flameshot](https://flameshot.org/), so you
annotate with Flameshot's tools and let Loupe handle capture + bead creation.
`POST /api/canvas/ingest` accepts a raw image (or `{ "data": "<base64>" }` JSON)
and pushes it to every open Loupe canvas over SSE — nothing is written to disk
until you create the bead. Wire it to a Flameshot keybind:

```bash
flameshot gui --raw | curl --data-binary @- "http://localhost:${PORT:-3002}/api/canvas/ingest"
```

No extra setup is needed for the manual path: Flameshot → copy to clipboard →
focus Loupe → `Ctrl+V` already works.

## Design

**Chalkboard minimal** — see [DESIGN.md](./DESIGN.md).

| Token    | Dark                 | Light              |
| -------- | -------------------- | ------------------ |
| Canvas   | `#000000`            | void `#0a0a0a`     |
| Shell bg | `#000000`            | `#f5f4f0`          |
| Border   | `#ffffff`            | `rgba(0,0,0,0.22)` |
| Type     | Sora + IBM Plex Mono |                    |

Toggle theme via ◐ in the header (`data-testid="theme-toggle"`).

## Contributing

### Regenerate the demo GIF

A recording of the real app on the demo data. The script starts its own throwaway Loupe (ports 3072/5272,
its own `LOUPE_HOME`, the demo seed from `docs/demo-seed/public/`), records the capture loop with Playwright,
converts it with ffmpeg (needed), and stops. It doesn't touch a Loupe you already run or your workspaces.

```bash
cd e2e && npm run demo:gif            # writes docs/demo.gif
```

## License

MIT — Shawn Paul Jennings

---

_A collaboration with Claude (Est. Opus 4.6)_
