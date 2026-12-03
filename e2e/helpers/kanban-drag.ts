import type { Page, Request } from '@playwright/test';

/**
 * Kanban drag helpers (lo-k9no / lo-nfhz).
 *
 * `useFixtureBoard` serves a fixed issue list and intercepts EVERY write, so
 * drag specs are deterministic (known empty / non-empty columns) and can never
 * change real beads: writes are recorded, then answered with a 500.
 */
export interface RecordedWrite {
  method: string;
  path: string;
  body: string | null;
}

const NOW = new Date().toISOString();
const fixtureIssue = (id: string, status: string) => ({
  id,
  title: `kanban fixture ${id}`,
  description: '',
  status,
  priority: 2,
  issue_type: 'task',
  labels: [],
  created_at: NOW,
  updated_at: NOW,
});

/** open: 2 cards · in_progress: 1 · blocked: 0 (empty) · closed: 1 */
export const FIXTURE_ISSUES = [
  fixtureIssue('kfx-open-1', 'open'),
  fixtureIssue('kfx-open-2', 'open'),
  fixtureIssue('kfx-prog-1', 'in_progress'),
  fixtureIssue('kfx-closed-1', 'closed'),
];

export async function useFixtureBoard(page: Page): Promise<RecordedWrite[]> {
  const writes: RecordedWrite[] = [];
  await page.route('**/api/**', async (route) => {
    const req: Request = route.request();
    const url = new URL(req.url());
    if (req.method() !== 'GET') {
      writes.push({ method: req.method(), path: url.pathname, body: req.postData() });
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: '{"error":"kanban spec: write intercepted"}',
      });
    }
    if (url.pathname === '/api/issues/stream') return route.abort();
    if (url.pathname === '/api/issues/all' || url.pathname === '/api/issues/recent') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ issues: FIXTURE_ISSUES }),
      });
    }
    return route.continue();
  });
  return writes;
}

export async function openBoard(page: Page, collapsed: string[] = []): Promise<void> {
  await page.goto('/kanban');
  await page.getByTestId('kanban-card-kfx-open-1').waitFor({ state: 'visible', timeout: 30_000 });
  // Collapse via the column's own toggle, as a user would. (The shared fixture
  // clears 'loupe-kanban-collapsed' on every load, so seeding storage can't work.)
  for (const status of collapsed) {
    await page.getByTestId(`kanban-collapse-${status}`).click();
    await page
      .locator(`[data-testid="kanban-column-${status}"].w-10`)
      .waitFor({ state: 'visible', timeout: 10_000 });
  }
}

/**
 * Press on a card's centre, move past the 5px activation distance, then glide
 * to the middle of the target column. Returns with the mouse still down.
 */
export async function dragCardOver(
  page: Page,
  cardId: string,
  columnStatus: string,
): Promise<void> {
  const card = page.getByTestId(`kanban-card-${cardId}`).first();
  const cb = await card.boundingBox();
  if (!cb) throw new Error(`card ${cardId} not visible`);
  const sx = cb.x + cb.width / 2;
  const sy = cb.y + cb.height / 2;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(sx + i * 4, sy + i * 2);
  const tb = await page.getByTestId(`kanban-column-${columnStatus}`).first().boundingBox();
  if (!tb) throw new Error(`column ${columnStatus} not visible`);
  const tx = tb.x + tb.width / 2;
  const ty = tb.y + Math.min(150, tb.height / 2);
  for (let i = 1; i <= 30; i++)
    await page.mouse.move(sx + ((tx - sx) * i) / 30, sy + ((ty - sy) * i) / 30);
}
