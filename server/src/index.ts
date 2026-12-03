import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from 'dotenv';
import workspaceRouter from './routes/workspace.js';
import configRouter from './routes/config.js';
import imagesRouter from './routes/images.js';
import issuesRouter from './routes/issues.js';
import filesystemRouter from './routes/filesystem.js';
import exportsRouter from './routes/exports.js';
import canvasRouter from './routes/canvas.js';
import { stopAllDoltServers, ensureDoltForWorkspace } from './services/dolt-manager.js';
import { detectWorkspace, registerWorkspace } from './services/workspace.js';
import { setActiveWorkspace, getActiveWorkspace } from './services/active-workspace.js';
import { warmIssuesCache } from './services/issues-cache.js';
import { bdHealthCheck, findBdBinary } from './services/bd-cli.js';
import { applyBdEnvDefaults } from './services/bd-env-defaults.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..', '..');

config({ path: path.join(repoRoot, '.env') });
// Every bd child (bd-cli, dolt-manager, setup wizard, beads-sdk) inherits this env (lo-sacp).
applyBdEnvDefaults(process.env);

const PORT = Number(process.env.PORT) || 3002;

const app = express();

app.use(cors());
app.use(express.json({ limit: '50mb' }));

app.get('/health', async (_req, res) => {
  const workspace = getActiveWorkspace();
  let bd: Awaited<ReturnType<typeof bdHealthCheck>> | null = null;
  if (workspace) {
    try {
      bd = await bdHealthCheck(workspace.root);
    } catch {
      bd = { available: false, initialized: false, message: 'bd health check failed' };
    }
  }
  res.json({
    status: 'ok',
    workspace: workspace?.root ?? process.cwd(),
    bd,
  });
});

// API routes
app.use('/api/workspace', workspaceRouter);
app.use('/api/config', configRouter);
app.use('/api/images', imagesRouter);
app.use('/api/issues', issuesRouter);
app.use('/api/filesystem', filesystemRouter);
app.use('/api/exports', exportsRouter);
app.use('/api/canvas', canvasRouter);

// In production, serve the built Vite client as static files
if (process.env.NODE_ENV === 'production') {
  // From server/dist/index.js -> ../../client/dist
  const clientDistPath = path.resolve(__dirname, '..', '..', 'client', 'dist');
  app.use(express.static(clientDistPath));

  // Catch-all: serve index.html for client-side routing
  app.get('*', (_req, res) => {
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

const HOST = process.env.HOST || '127.0.0.1';

// lo-imft: when the user runs `loupe` from a directory that contains a
// `.beads/` workspace (or whose ancestor does), set that as the active
// workspace on startup. This OVERWRITES whatever was previously persisted
// in ~/.loupe/active-workspace.json so the natural CLI invocation
// (`cd /path/to/project && loupe`) auto-opens to that project's beads
// instead of whichever was last viewed.
//
// If cwd has no detectable beads workspace, leave the persisted active
// workspace alone — falling back to the previous behavior. Tests that
// drive the server from arbitrary cwds (e.g., e2e/global-setup) keep
// their explicit setup since they call setActiveWorkspace directly.
//
// lo-ffsn: opt-in via LOUPE_OPEN_CWD=1, which only `loupe start` (bin/loupe.js)
// and the e2e servers set. A dev server (`tsx watch`) runs from server/, so its
// cwd is always this repo — applying the override there reset the user's chosen
// workspace on every hot restart.
const cwdWorkspace = process.env.LOUPE_OPEN_CWD === '1' ? detectWorkspace(process.cwd()) : null;
if (cwdWorkspace) {
  setActiveWorkspace(cwdWorkspace);
  registerWorkspace(cwdWorkspace.root);
  console.log(`Loupe: active workspace = ${cwdWorkspace.root} (from cwd)`);
}

// lo-6ct5: warm the issue-list cache for the active workspace at startup so
// the first GET /api/issues/all doesn't pay the cold bd-CLI cost (~28s for a
// large workspace). Fire-and-forget — a failure is harmless because the
// request path falls back to a synchronous fetch on a cold miss.
const activeForWarm = getActiveWorkspace();
if (activeForWarm) {
  ensureDoltForWorkspace(activeForWarm.root)
    .then(() => warmIssuesCache(activeForWarm.root))
    .catch(() => {
      /* warm-up is best-effort */
    });
}

try {
  const bdBin = findBdBinary();
  console.log(`Loupe: bd CLI = ${bdBin}`);
  const activeForBd = getActiveWorkspace();
  if (activeForBd) {
    void bdHealthCheck(activeForBd.root).then((health) => {
      if (!health.available) {
        console.warn(`Loupe: bd unavailable — ${health.message ?? 'unknown'}`);
      } else if (!health.initialized) {
        console.warn(`Loupe: bd workspace not initialized — ${health.message ?? 'unknown'}`);
      }
    });
  }
} catch (err) {
  console.warn(`Loupe: bd CLI — ${err instanceof Error ? err.message : String(err)}`);
}

app.listen(PORT, HOST, () => {
  console.log(`Loupe server listening on http://${HOST}:${PORT}`);
});

// Graceful shutdown: stop any managed Dolt servers
process.on('SIGTERM', () => {
  stopAllDoltServers();
  process.exit(0);
});
process.on('SIGINT', () => {
  stopAllDoltServers();
  process.exit(0);
});

export default app;
