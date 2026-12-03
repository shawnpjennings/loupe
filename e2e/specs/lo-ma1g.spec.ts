import { test, expect } from '../fixtures';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { freePort } from '../helpers/dev-process';

/**
 * lo-ma1g — the stranger test found the README's verify step (`npm run test:e2e`)
 * and the demo-GIF step (`start-dev.sh`) force-free :3002/:5180, and the e2e
 * `kill-ports` script hard-coded 3002 5180 5176: a user who already runs Loupe
 * would lose it. Test ports now default to 3013/5191 and kill-ports.sh refuses
 * the dev ports. Everything here is a dry run or uses a decoy port: this suite
 * itself runs on 3013/5191, and a real Loupe may be on 3002/5176.
 */
const E2E_DIR = join(__dirname, '..');

function listening(port: number): boolean {
  return spawnSync('ss', ['-tln'], { encoding: 'utf-8' }).stdout.includes(`:${port} `);
}

function killPorts(args: string[], env: Record<string, string>) {
  const base: NodeJS.ProcessEnv = { ...process.env };
  delete base.LOUPE_PROTECTED_PORTS;
  delete base.LOUPE_KILL_PROTECTED;
  delete base.KILL_PORTS_DRY_RUN;
  const r = spawnSync('bash', ['scripts/kill-ports.sh', ...args], {
    cwd: E2E_DIR,
    encoding: 'utf-8',
    env: { ...base, ...env },
    timeout: 30_000,
  });
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
}

test.describe('The e2e runner never kills the dev ports [lo-ma1g]', () => {
  test('kill-ports refuses a protected port and its listener survives', async () => {
    const port = await freePort();
    const decoy = spawn(
      process.execPath,
      ['-e', `require('net').createServer().listen(${port}, '127.0.0.1')`],
      { stdio: 'ignore' },
    );
    try {
      await expect.poll(() => listening(port), { timeout: 5_000 }).toBe(true);
      const r = killPorts([String(port)], { LOUPE_PROTECTED_PORTS: String(port) });
      expect(r.status).toBe(2);
      expect(r.out).toContain(`REFUSED: port ${port}`);
      expect(listening(port)).toBe(true);
    } finally {
      decoy.kill('SIGKILL');
    }
  });

  test('3002 and 5176 are protected by default (checked before any kill)', () => {
    for (const port of ['3002', '5176']) {
      const r = killPorts([port], { KILL_PORTS_DRY_RUN: '1' });
      expect(r.status, r.out).toBe(2);
      expect(r.out).toContain(`REFUSED: port ${port}`);
    }
  });

  test('with no ports given it frees only the test ports 3013 and 5191', () => {
    const r = killPorts([], { KILL_PORTS_DRY_RUN: '1' });
    expect(r.status).toBe(0);
    expect(r.out).toContain('Would free: 3013 5191');
  });

  test('npm run test:e2e with no PORT set uses the test ports', () => {
    const stateDir = mkdtempSync(join(tmpdir(), 'lo-ma1g-'));
    try {
      const env: NodeJS.ProcessEnv = { ...process.env };
      delete env.PORT;
      delete env.VITE_PORT;
      const r = spawnSync('bash', ['scripts/run-tests.sh', '--list', 'specs/lo-ma1g.spec.ts'], {
        cwd: E2E_DIR,
        encoding: 'utf-8',
        timeout: 60_000,
        env: { ...env, KILL_PORTS_DRY_RUN: '1', E2E_RUN_STATE_DIR: stateDir },
      });
      const out = `${r.stdout}\n${r.stderr}`;
      expect(out).toContain('Would free: 3013 5191');
      expect(out).not.toMatch(/\b(3002|5176|5180)\b.*free|free.*\b(3002|5176|5180)\b/);
    } finally {
      rmSync(stateDir, { recursive: true, force: true });
    }
  });

  test('no script or config hard-codes the dev ports as test ports', () => {
    const pkg = JSON.parse(readFileSync(join(E2E_DIR, 'package.json'), 'utf-8')) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts['kill-ports']).not.toMatch(/\b(3002|5176|5180)\b/);
    const config = readFileSync(join(E2E_DIR, 'playwright.config.ts'), 'utf-8');
    expect(config).toContain("process.env.PORT ||= '3013'");
    expect(config).toContain("process.env.VITE_PORT ||= '5191'");
    const startDev = readFileSync(join(E2E_DIR, 'scripts', 'start-dev.sh'), 'utf-8');
    expect(startDev).toContain('PORT="${PORT:-3013}"');
    expect(startDev).toContain('VITE_PORT="${VITE_PORT:-5191}"');
  });
});
