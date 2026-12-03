import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, basename } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  isDoltInitialized,
  isDoltDirEmpty,
  initDolt,
  startDoltServer,
  isPortInUse,
  getManagedPort,
} from './dolt-manager.js';
import { findBdBinary } from './bd-cli.js';
import {
  BD_INIT_NO_INTEGRATION,
  hasBeadsDatabase,
  isBdInitialized,
  isEmbeddedBdWorkspace,
} from './beads-init-guard.js';

const execFileAsync = promisify(execFile);

export type SetupStep =
  | 'check_beads_dir'
  | 'check_dolt_init'
  | 'init_dolt'
  | 'start_dolt_server'
  | 'configure_bd_port'
  | 'init_bd'
  | 'complete';

export interface SetupStepResult {
  step: SetupStep;
  success: boolean;
  message: string;
  skipped?: boolean;
}

export interface SetupResult {
  success: boolean;
  steps: SetupStepResult[];
  port: number | null;
  prefix: string;
  message: string;
}

/**
 * Run the full BEADS/Dolt setup wizard for a project directory.
 *
 * This automates the painful manual sequence:
 * 1. Check if .beads/ exists
 * 2. Check if .beads/dolt/ is initialized (has .dolt/ inside)
 * 3. Run `dolt init` if needed
 * 4. Start dolt sql-server on an available port
 * 5. Configure bd to use that port
 * 6. Run `bd init --prefix <prefix> --server --server-port <port>` unless
 *    metadata.json already names a dolt_database (lo-1p6v)
 */
export async function runSetupWizard(projectDir: string, prefix?: string): Promise<SetupResult> {
  const steps: SetupStepResult[] = [];
  const effectivePrefix = prefix ?? `${basename(projectDir)}-`;
  const beadsDir = join(projectDir, '.beads');
  const doltDir = join(beadsDir, 'dolt');

  // Step 1: Check/create .beads directory
  let createdBeadsDir = false;
  try {
    if (!existsSync(beadsDir)) {
      mkdirSync(beadsDir, { recursive: true });
      createdBeadsDir = true;
      steps.push({ step: 'check_beads_dir', success: true, message: 'Created .beads/ directory' });
    } else {
      steps.push({
        step: 'check_beads_dir',
        success: true,
        message: '.beads/ directory exists',
        skipped: true,
      });
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    steps.push({
      step: 'check_beads_dir',
      success: false,
      message: `Failed to create .beads/: ${msg}`,
    });
    return {
      success: false,
      steps,
      port: null,
      prefix: effectivePrefix,
      message: 'Setup failed at .beads/ creation',
    };
  }

  // A workspace bd already set up in embedded mode (bd 1.0.3's default, and
  // what Loupe's first-run init makes from a seed) needs no Dolt server: there
  // is nothing to do. Running `dolt init` here failed on machines with no Dolt
  // identity and reported "Setup failed" for a workspace that worked (lo-zu9f).
  if (isEmbeddedBdWorkspace(projectDir)) {
    steps.push({
      step: 'init_bd',
      success: true,
      message:
        'Already set up: bd keeps this workspace in its embedded database (no Dolt server needed)',
      skipped: true,
    });
    steps.push({ step: 'complete', success: true, message: 'BEADS workspace already set up' });
    return {
      success: true,
      steps,
      port: null,
      prefix: effectivePrefix,
      message: 'Workspace already set up (bd embedded database)',
    };
  }

  // Step 2: Check if dolt is initialized
  const doltAlreadyInitialized = isDoltInitialized(doltDir);
  if (doltAlreadyInitialized) {
    steps.push({
      step: 'check_dolt_init',
      success: true,
      message: 'Dolt database already initialized',
      skipped: true,
    });
  } else {
    const empty = isDoltDirEmpty(doltDir);
    steps.push({
      step: 'check_dolt_init',
      success: true,
      message: empty
        ? 'Dolt directory exists but is empty — needs init'
        : 'Dolt directory does not exist — needs init',
    });
  }

  // Step 3: Initialize Dolt if needed
  if (!doltAlreadyInitialized) {
    try {
      const init = await initDolt(doltDir, projectDir);
      steps.push({
        step: 'init_dolt',
        success: true,
        message: init.identityFrom
          ? `Dolt database initialized. Dolt had no user set, so this database uses your git identity (${init.identityFrom.name} <${init.identityFrom.email}>)`
          : 'Dolt database initialized',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      steps.push({ step: 'init_dolt', success: false, message: msg });
      // Leave the folder as Setup found it, not half set up: a bare .beads/
      // would later get an embedded store from Loupe's automatic init (lo-zu9f).
      if (createdBeadsDir) rmSync(beadsDir, { recursive: true, force: true });
      return {
        success: false,
        steps,
        port: null,
        prefix: effectivePrefix,
        message: 'Setup failed at dolt init',
      };
    }
  } else {
    steps.push({ step: 'init_dolt', success: true, message: 'Already initialized', skipped: true });
  }

  // Step 4: Start Dolt server
  let port: number | null = getManagedPort(projectDir);
  if (port && (await isPortInUse(port, '127.0.0.1'))) {
    steps.push({
      step: 'start_dolt_server',
      success: true,
      message: `Dolt server already running on port ${port}`,
      skipped: true,
    });
  } else {
    try {
      const result = await startDoltServer(doltDir, projectDir);
      port = result.port;
      steps.push({ step: 'start_dolt_server', success: true, message: result.message });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      steps.push({ step: 'start_dolt_server', success: false, message: msg });
      return {
        success: false,
        steps,
        port: null,
        prefix: effectivePrefix,
        message: 'Setup failed at dolt sql-server start',
      };
    }
  }

  // bd init writes metadata.json's dolt_database; that is the only reliable
  // "already initialized" signal. Run no bd command before init: on bd 1.0.3,
  // `bd list` / `bd config set` in a folder with no bd config exit 0 and
  // quietly create .beads/embeddeddolt, which made setup skip `bd init` and
  // leave a workspace with no issue_prefix (lo-1p6v).
  const bdAlreadyInitialized = isBdInitialized(projectDir);

  // Step 5: Configure bd to use the correct port (only once bd is initialized;
  // otherwise the port goes to `bd init --server-port` below)
  if (port && bdAlreadyInitialized) {
    try {
      const bin = findBdBinary();
      await execFileAsync(bin, ['config', 'set', 'dolt.port', String(port)], {
        cwd: projectDir,
        timeout: 10000,
      });
      steps.push({
        step: 'configure_bd_port',
        success: true,
        message: `Configured bd to use port ${port}`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      steps.push({
        step: 'configure_bd_port',
        success: true,
        message: `Port config skipped: ${msg}`,
      });
    }
  } else if (port) {
    steps.push({
      step: 'configure_bd_port',
      success: true,
      message: `Port ${port} will be set by bd init`,
      skipped: true,
    });
  }

  // Step 6: Initialize bd if needed
  try {
    const bin = findBdBinary();

    // Not initialized, but a database is on disk: never init over it (lo-bk26).
    if (!bdAlreadyInitialized && hasBeadsDatabase(projectDir)) {
      steps.push({
        step: 'init_bd',
        success: false,
        message:
          'bd could not read this workspace, but a beads database already exists — refusing to re-initialize it',
      });
      return {
        success: false,
        steps,
        port,
        prefix: effectivePrefix,
        message: 'Setup stopped: existing beads database is unreadable (not re-initialized)',
      };
    }

    if (bdAlreadyInitialized) {
      steps.push({
        step: 'init_bd',
        success: true,
        message: 'bd already initialized',
        skipped: true,
      });
    } else {
      // Server mode on the Dolt server started above, so bd uses that one
      // server instead of creating an embedded store beside it.
      const initArgs = ['init', '--prefix', effectivePrefix, '--quiet', ...BD_INIT_NO_INTEGRATION];
      if (port) initArgs.push('--server', '--server-port', String(port));

      try {
        await execFileAsync(bin, initArgs, { cwd: projectDir, timeout: 60000 });
      } catch {
        // Older bd without --server: plain init (never --force — no database
        // exists here, checked above), then point it at the port.
        await execFileAsync(bin, ['init', '--prefix', effectivePrefix], {
          cwd: projectDir,
          timeout: 60000,
        });
      }

      // Set port config after init
      if (port) {
        try {
          await execFileAsync(bin, ['config', 'set', 'dolt.port', String(port)], {
            cwd: projectDir,
            timeout: 10000,
          });
        } catch {
          // Best effort
        }
      }

      // Never report "ready" for a workspace bd can't use.
      if (!isBdInitialized(projectDir)) {
        steps.push({
          step: 'init_bd',
          success: false,
          message: 'bd init finished but the workspace still has no beads database',
        });
        return {
          success: false,
          steps,
          port,
          prefix: effectivePrefix,
          message: 'Setup failed at bd init',
        };
      }

      steps.push({
        step: 'init_bd',
        success: true,
        message: `bd initialized with prefix "${effectivePrefix}"`,
      });
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    steps.push({ step: 'init_bd', success: false, message: msg });
    return {
      success: false,
      steps,
      port,
      prefix: effectivePrefix,
      message: 'Setup failed at bd init',
    };
  }

  steps.push({ step: 'complete', success: true, message: 'BEADS workspace fully configured' });

  return {
    success: true,
    steps,
    port,
    prefix: effectivePrefix,
    message: `Workspace ready! Dolt on port ${port}, prefix: ${effectivePrefix}`,
  };
}
