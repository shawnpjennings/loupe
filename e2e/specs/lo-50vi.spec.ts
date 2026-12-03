import { test, expect } from '../fixtures';

/**
 * lo-50vi — the draft "Restore unsaved draft?" banner appeared on every fresh
 * load. The autosave counted the AC field as content, but AC is non-empty by
 * default (CODE/BROWSER PASS on), so a pristine form autosaved a boilerplate
 * draft that then nagged forever. Fix: only save/restore drafts with real
 * content (title or description).
 */
const DRAFT_KEY = 'loupe-draft-seed';

function clearDrafts() {
  return (page: import('@playwright/test').Page) =>
    page.evaluate(() => {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith('loupe-draft-')) localStorage.removeItem(k);
      }
    });
}

test.describe('Draft restore banner only for real content [lo-50vi]', () => {
  test.afterEach(async ({ page }) => {
    await clearDrafts()(page);
  });

  test('a boilerplate-only draft (no title/description) does NOT show the banner', async ({
    page,
  }) => {
    await page.goto('/');
    await page.evaluate((key) => {
      const boilerplate = {
        title: '',
        priority: 2,
        issueType: 'bug',
        description: '',
        ac: '- [ ] CODE PASS\n- [ ] BROWSER PASS',
        labels: [],
        relatedBeads: [],
        annotationJson: null,
        savedAt: new Date(0).toISOString(),
      };
      localStorage.setItem(key, JSON.stringify(boilerplate));
    }, DRAFT_KEY);

    await page.reload();
    await expect(page.getByTestId('recent-issues')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('draft-banner')).toHaveCount(0);
  });

  test('a draft with a real title DOES show the banner', async ({ page }) => {
    await page.goto('/');
    await page.evaluate((key) => {
      const real = {
        title: 'Real unsaved bug',
        priority: 2,
        issueType: 'bug',
        description: 'was typing this',
        ac: '- [ ] CODE PASS',
        labels: [],
        relatedBeads: [],
        annotationJson: null,
        savedAt: new Date().toISOString(),
      };
      localStorage.setItem(key, JSON.stringify(real));
    }, DRAFT_KEY);

    await page.reload();
    await expect(page.getByTestId('draft-banner')).toBeVisible({ timeout: 20000 });
  });
});
