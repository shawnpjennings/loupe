import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import { join } from 'node:path';

/**
 * Start / stop Loupe's own dev commands from a spec (lo-h3n3, lo-7zdn), so a test
 * can check the real `npm run dev` wiring: ports, proxy target, host binding.
 * Every process runs in its own group and is stopped as a group.
 */
export const REPO_ROOT = join(__dirname, '..', '..');

/** Env vars a spawned dev command must not inherit from the test runner (it runs with PORT=30xx etc.). */
const SCRUB = [
  'PORT',
  'VITE_API_PORT',
  'VITE_PORT',
  'LOUPE_CLIENT_PORT',
  'LOUPE_HOST',
  'LOUPE_ALLOWED_HOSTS',
  'LOUPE_HOME',
];

export async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

export interface DevProcess {
  proc: ChildProcess;
  output: () => string;
  stop: () => Promise<void>;
}

/** Spawn `cmd args` in the repo root with a scrubbed env plus `env`; wait until `readyText` is printed. */
export async function startDevProcess(
  cmd: string,
  args: string[],
  env: Record<string, string>,
  readyText: RegExp,
  timeoutMs = 60_000,
): Promise<DevProcess> {
  const childEnv: NodeJS.ProcessEnv = { ...process.env };
  for (const k of SCRUB) delete childEnv[k];
  childEnv.NO_COLOR = '1';
  childEnv.FORCE_COLOR = '0';
  Object.assign(childEnv, env);
  const proc = spawn(cmd, args, { cwd: REPO_ROOT, env: childEnv, detached: true });
  let out = '';
  // Strip ANSI colour codes, so readiness patterns like /ready in \d+/ match.
  const add = (d: Buffer) => (out += d.toString().replace(/\x1b\[[0-9;]*m/g, ''));
  proc.stdout?.on('data', add);
  proc.stderr?.on('data', add);

  const stop = async (): Promise<void> => {
    if (proc.exitCode !== null || !proc.pid) return;
    const exited = new Promise<void>((r) => proc.once('exit', () => r()));
    try {
      process.kill(-proc.pid, 'SIGTERM');
    } catch {
      return;
    }
    const timer = new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), 8000));
    if ((await Promise.race([exited, timer])) === 'timeout') {
      try {
        process.kill(-proc.pid, 'SIGKILL');
      } catch {
        /* already gone */
      }
    }
  };

  const deadline = Date.now() + timeoutMs;
  while (!readyText.test(out)) {
    if (proc.exitCode !== null) throw new Error(`${cmd} exited early:\n${out}`);
    if (Date.now() > deadline) {
      await stop();
      throw new Error(`${cmd} not ready after ${timeoutMs} ms:\n${out}`);
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return { proc, output: () => out, stop };
}

/** A tiny HTTP server that answers every request with {"decoy": name} and counts hits. */
export async function startDecoy(
  name: string,
): Promise<{ port: number; hits: () => number; close: () => Promise<void> }> {
  let hits = 0;
  const srv = http.createServer((_req, res) => {
    hits += 1;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ decoy: name }));
  });
  const port = await freePort();
  await new Promise<void>((r) => srv.listen(port, '127.0.0.1', () => r()));
  return {
    port,
    hits: () => hits,
    close: () => new Promise<void>((r) => srv.close(() => r())),
  };
}
