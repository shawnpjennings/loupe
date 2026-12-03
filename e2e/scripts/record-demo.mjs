// Record the README demo (lo-pi0q): the real app, the core loop, on a throwaway
// workspace holding the public demo seed. Called by make-demo-gif.sh; writes a
// .webm video into the directory given as the 3rd argument.
//
//   node scripts/record-demo.mjs <client url> <screenshot png> <video dir>
import { chromium } from '@playwright/test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [url, shot, videoDir] = process.argv.slice(2);
if (!url || !shot || !videoDir) {
  console.error('usage: node scripts/record-demo.mjs <client url> <screenshot png> <video dir>');
  process.exit(2);
}

const W = 1366;
const H = 820;
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: W, height: H },
  recordVideo: { dir: videoDir, size: { width: W, height: H } },
});

// Headless video has no mouse pointer; draw one that follows the mouse.
await context.addInitScript(() => {
  addEventListener('DOMContentLoaded', () => {
    const dot = document.createElement('div');
    dot.style.cssText =
      'position:fixed;z-index:99999;pointer-events:none;left:-40px;top:-40px;width:18px;height:18px;' +
      'margin:-9px 0 0 -9px;border-radius:50%;background:rgba(255,255,255,.9);' +
      'box-shadow:0 0 0 2px rgba(0,0,0,.6);transition:transform .08s';
    document.body.appendChild(dot);
    addEventListener('mousemove', (e) => {
      dot.style.left = `${e.clientX}px`;
      dot.style.top = `${e.clientY}px`;
    });
    addEventListener('mousedown', () => (dot.style.transform = 'scale(.7)'));
    addEventListener('mouseup', () => (dot.style.transform = ''));
  });
});

const t0 = Date.now();
const page = await context.newPage();

// Every frame's text comes from the page: at each step, nothing real may be visible (lo-pi0q).
// Terms private to one machine (other project names, hostnames) go in the gitignored
// e2e/.demo-forbidden.local, one per line, so they never ship in this file.
const LOCAL_TERMS = join(dirname(fileURLToPath(import.meta.url)), '..', '.demo-forbidden.local');
const localForbidden = existsSync(LOCAL_TERMS)
  ? readFileSync(LOCAL_TERMS, 'utf-8')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .map((l) => new RegExp(l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'))
  : [];
const FORBIDDEN = [
  ...localForbidden,
  /\/home\//,
  /\blo-[a-z0-9]{3,4}(\.\d+)?\b/,
  /[a-z0-9._-]+@(?!vandalway\.example)[a-z0-9-]+(\.[a-z0-9-]+)+/i,
];
async function audit(step) {
  const text = await page.evaluate(() => document.body.innerText);
  for (const re of FORBIDDEN) {
    const m = text.match(re);
    if (m) throw new Error(`demo frame check failed at '${step}': found '${m[0]}'`);
  }
  const ws = (await page.getByTestId('active-workspace').textContent())?.trim().toLowerCase();
  if (ws !== 'still-here')
    throw new Error(`demo frame check failed at '${step}': workspace '${ws}'`);
}
const pause = (ms) => page.waitForTimeout(ms);
let mouse = { x: W / 2, y: H / 2 };
async function moveTo(x, y, steps = 25) {
  await page.mouse.move(x, y, { steps });
  mouse = { x, y };
}
async function moveToEl(locator) {
  const b = await locator.boundingBox();
  if (!b) throw new Error('element not visible');
  await moveTo(b.x + b.width / 2, b.y + b.height / 2);
  return b;
}

await page.goto(url);
await page.getByTestId('active-workspace').waitFor({ timeout: 30_000 });
await page.getByTestId('canvas-panel').waitFor();
await moveTo(W / 2, H / 2, 1);
await pause(1500);
await audit('loaded');
// The GIF starts here: before this the page is still loading ('No active workspace').
writeFileSync(
  join(videoDir, 'start-seconds.txt'),
  String(Math.max(0, (Date.now() - t0 - 400) / 1000)),
);

// 1. Upload a screenshot onto the canvas.
const upload = page.getByTestId('upload-screenshot-canvas');
await moveToEl(upload);
const chooser = page.waitForEvent('filechooser');
await upload.click();
await (await chooser).setFiles(shot);
await page.getByTestId('capture-canvas').waitFor();
await pause(1200);
await audit('uploaded');

// 2. Arrow tool, then draw an arrow at the 'Send an intern' button (lower right of the image).
await moveToEl(page.getByTestId('tool-arrow'));
await page.getByTestId('tool-arrow').click();
await pause(300);
const stage = await page.locator('[data-testid="capture-canvas"] .konvajs-content').boundingBox();
if (!stage) throw new Error('canvas stage not visible');
// The image is fitted into the stage; aim by fractions of the image area.
const img = await page.evaluate(() => {
  const s = window.Konva?.stages?.[0];
  const n = s?.findOne('Image');
  if (!n) return null;
  const r = n.getClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
const box = img ?? { x: 0, y: 0, w: stage.width, h: stage.height };
const at = (fx, fy) => ({ x: stage.x + box.x + box.w * fx, y: stage.y + box.y + box.h * fy });
// From the lower left up to the 'Send an intern' button's left edge.
const from = at(0.4, 0.93);
const to = at(0.685, 0.77);
await moveTo(from.x, from.y);
await page.mouse.down();
await moveTo(to.x, to.y, 30);
await page.mouse.up();
await pause(900);
await audit('annotated');

// 3. Title, priority, create with Ctrl+Enter.
const title = page.getByTestId('issue-title');
await moveToEl(title);
await title.click();
await page.keyboard.type("'Send an intern' button should be gone", { delay: 45 });
await pause(400);
const p1 = page.getByTestId('priority-p1');
if (await p1.isVisible().catch(() => false)) {
  await moveToEl(p1);
  await p1.click();
  await pause(400);
}
await page.keyboard.press('Control+Enter');
await page.getByTestId('bead-created').waitFor({ timeout: 30_000 });
await pause(1500);
await audit('created');

// 4. The new bead in the list.
const id = (await page.getByTestId('created-bead-id').textContent())?.trim();
if (id) {
  const row = page.getByTestId(`issue-${id}`);
  await row.waitFor({ timeout: 30_000 });
  await row.scrollIntoViewIfNeeded();
  // Point at the new row from the side: hovering it opens a preview card.
  const b = await row.boundingBox();
  if (b) await moveTo(b.x + b.width + 40, b.y + b.height / 2);
}
await pause(2500);
await audit('end');

await context.close();
await browser.close();
console.log(`RECORDED bead=${id ?? '?'}`);
