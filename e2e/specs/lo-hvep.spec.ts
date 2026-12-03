import { test, expect } from '../fixtures';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * lo-hvep — design tokens are hex CSS vars, so Tailwind used to emit NO rule for
 * `bg-<token>/NN` (and text/border): ~100 tints, washes and muted texts silently
 * fell back to transparent / inherited / default-gray. Tokens are now defined in
 * tailwind.config.ts via color-mix(), so the alpha modifier works on any var.
 *
 * The class list is discovered from client/src at test time (not hardcoded), so
 * a new opacity-modified token class is covered automatically.
 * Per-site audit: docs/audits/lo-hvep-sites-2026-10-03.md
 */
const CLIENT_SRC = join(__dirname, '..', '..', 'client', 'src');
const CLASS_RE = /(?:[a-z-]+:)*(?:bg|text|border)-(?:shell|loupe|priority|status)-[a-z0-9-]+\/\d+/g;

/** Tailwind token name → CSS var (mirrors client/tailwind.config.ts). */
const VARS: Record<string, string> = {
  'loupe-bg': '--shell-bg',
  'loupe-accent': '--loupe-accent',
  'loupe-slate': '--shell-border-soft',
  'loupe-text': '--shell-fg',
  'loupe-muted': '--shell-muted',
  'loupe-surface': '--shell-bg',
  'loupe-border': '--shell-border-soft',
  'shell-bg': '--shell-bg',
  'shell-void': '--shell-void',
  'shell-border': '--shell-border',
  'shell-border-soft': '--shell-border-soft',
  'shell-fg': '--shell-fg',
  'shell-muted': '--shell-muted',
  'shell-faint': '--shell-faint',
  'shell-inv': '--shell-inv',
  'shell-wash': '--shell-wash',
  'priority-critical': '--priority-critical',
  'priority-high': '--priority-high',
  'priority-medium': '--priority-medium',
  'priority-low': '--priority-low',
  'status-progress': '--status-in-progress',
  'status-blocked': '--status-blocked',
};
const SKINS: Array<[string, string]> = [
  ['dark', 'chalkboard'],
  ['light', 'chalkboard'],
  ['dark', 'carbon'],
  ['light', 'carbon'],
];

/** Alpha channel of any computed CSS color (rgb/rgba/color()/oklab()). */
function alphaOf(color: string): number {
  const slash = color.match(/\/\s*([\d.]+)\s*\)$/);
  if (slash) return Number(slash[1]);
  const rgba = color.match(/^rgba\([^)]*,\s*([\d.]+)\)$/);
  if (rgba) return Number(rgba[1]);
  return color === 'transparent' ? 0 : 1;
}

function sourceClasses(): string[] {
  const found = new Set<string>();
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(tsx|ts)$/.test(name) && !/\.test\./.test(name)) {
        for (const m of readFileSync(p, 'utf-8').matchAll(CLASS_RE)) found.add(m[0]);
      }
    }
  };
  walk(CLIENT_SRC);
  return [...found].sort();
}

test.describe('Opacity modifiers on design tokens render [lo-hvep]', () => {
  test('every token/NN class in client/src resolves to token × alpha in all 4 skins', async ({
    page,
  }) => {
    const classes = sourceClasses();
    expect(classes.length, 'discovered opacity-modified token classes').toBeGreaterThan(0);

    await page.goto('/');
    await expect(page.getByTestId('recent-issues')).toBeVisible({ timeout: 30_000 });

    const failures = await page.evaluate(
      ({ classes, VARS, SKINS }) => {
        const html = document.documentElement;
        const orig = [html.getAttribute('data-theme'), html.getAttribute('data-palette')];
        const parse = (s: string): number[] | null => {
          let m = s.match(/^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
          if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
          m = s.match(/^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+))?\)/);
          if (m) return [+m[1] * 255, +m[2] * 255, +m[3] * 255, m[4] === undefined ? 1 : +m[4]];
          return null;
        };
        const hex = (h: string) => {
          let s = h.trim().replace('#', '');
          if (s.length === 3)
            s = s
              .split('')
              .map((c) => c + c)
              .join('');
          return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
        };
        const rules: CSSStyleRule[] = [];
        const walk = (list: CSSRuleList) => {
          for (const r of Array.from(list)) {
            if (r instanceof CSSStyleRule) rules.push(r);
            else if ('cssRules' in r) walk((r as CSSGroupingRule).cssRules);
          }
        };
        for (const sh of Array.from(document.styleSheets)) {
          try {
            walk(sh.cssRules);
          } catch {
            /* cross-origin sheet */
          }
        }
        const fails: string[] = [];
        for (const [theme, palette] of SKINS) {
          html.setAttribute('data-theme', theme);
          html.setAttribute('data-palette', palette);
          for (const cls of classes) {
            const base = cls.replace(/^([a-z-]+:)+/, '');
            const m = base.match(/^(bg|text|border)-(.+)\/(\d+)$/);
            if (!m) continue;
            const [, kind, tok, a] = m;
            const prop =
              kind === 'bg' ? 'background-color' : kind === 'text' ? 'color' : 'border-color';
            const sel = '.' + CSS.escape(cls);
            const rule = rules.find((r) =>
              r.selectorText.split(',').some((s) => s.trim().startsWith(sel)),
            );
            const decl = rule?.style.getPropertyValue(prop) ?? '';
            if (!decl) {
              fails.push(`${theme}/${palette} ${cls}: no CSS rule generated`);
              continue;
            }
            const el = document.createElement('div');
            el.style.setProperty(prop, decl);
            el.style.borderStyle = 'solid';
            document.body.appendChild(el);
            const cs = getComputedStyle(el);
            const got = parse(
              kind === 'bg' ? cs.backgroundColor : kind === 'text' ? cs.color : cs.borderTopColor,
            );
            el.remove();
            const raw = getComputedStyle(html).getPropertyValue(VARS[tok]).trim();
            const tokenColor = raw.startsWith('#') ? [...hex(raw), 1] : parse(raw);
            if (!got || !tokenColor) {
              fails.push(`${theme}/${palette} ${cls}: unparseable (${raw})`);
              continue;
            }
            const want = [tokenColor[0], tokenColor[1], tokenColor[2], tokenColor[3] * (+a / 100)];
            const ok =
              Math.abs(got[3] - want[3]) < 0.011 &&
              [0, 1, 2].every((i) => Math.abs(got[i] - want[i]) <= 2);
            if (!ok) fails.push(`${theme}/${palette} ${cls}: got ${got} want ${want}`);
          }
        }
        if (orig[0] === null) html.removeAttribute('data-theme');
        else html.setAttribute('data-theme', orig[0]);
        if (orig[1] === null) html.removeAttribute('data-palette');
        else html.setAttribute('data-palette', orig[1]);
        return fails;
      },
      { classes, VARS, SKINS },
    );
    expect(failures).toEqual([]);
  });

  test('live sites: selected P0 tint and the submit-error banner render translucent', async ({
    page,
  }) => {
    // Nothing is written: Create is answered with a fake 500.
    await page.route('**/api/issues', (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: '{"error":"lo-hvep probe","message":"lo-hvep probe"}',
          })
        : route.continue(),
    );
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 30_000 });

    await page.getByTestId('priority-p0').click();
    await page.mouse.move(0, 0); // leave hover; let transition-colors settle
    // bg-priority-critical/15 — a real tint (alpha 0.15), not transparent and not opaque.
    await expect
      .poll(async () =>
        alphaOf(
          await page
            .getByTestId('priority-p0')
            .evaluate((el) => getComputedStyle(el).backgroundColor),
        ),
      )
      .toBeCloseTo(0.15, 2);

    await page.getByTestId('issue-title').fill('lo-hvep submit error probe');
    const form = page.getByTestId('issue-form');
    await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.getByTestId('create-bead').click();
    const banner = page.getByTestId('submit-error');
    await expect(banner).toBeVisible({ timeout: 15_000 });
    // bg-priority-critical/10 — before the fix this computed to transparent.
    await expect
      .poll(async () =>
        alphaOf(await banner.evaluate((el) => getComputedStyle(el).backgroundColor)),
      )
      .toBeCloseTo(0.1, 2);
  });
});
