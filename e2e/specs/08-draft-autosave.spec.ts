import { test, expect } from '../fixtures';

test.describe('Draft Autosave', () => {
  test('saves draft to localStorage and restores on reload', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('issue-title').waitFor({ state: 'visible', timeout: 10000 });

    const title = `Draft test ${Date.now()}`;

    // 1. Plant a draft directly in localStorage (simulating what autosave does)
    await page.evaluate((draftTitle) => {
      const draft = {
        title: draftTitle,
        priority: 0,
        issueType: 'bug',
        description: 'Plenty of detail in the description.',
        ac: 'Custom AC for test',
        labels: ['ui'],
        relatedBeads: [],
        annotationJson: null,
        savedAt: new Date().toISOString(),
      };
      localStorage.setItem('loupe-draft-.', JSON.stringify(draft));
    }, title);

    // 2. Reload the page to trigger draft detection
    await page.reload();
    await page.getByTestId('issue-title').waitFor({ state: 'visible', timeout: 10000 });

    // 3. Verify the draft banner appears
    const banner = page.getByTestId('draft-banner');
    await expect(banner).toBeVisible({ timeout: 5000 });

    // 4. Click Restore
    await page.getByTestId('draft-restore').click();

    // 5. Verify the form is populated with the draft data
    await expect(page.getByTestId('issue-title')).toHaveValue(title);

    // 6. Banner should be gone
    await expect(banner).not.toBeVisible();
  });

  test('dismiss draft removes banner and clears localStorage', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('issue-title').waitFor({ state: 'visible', timeout: 10000 });

    // Plant a draft in localStorage
    await page.evaluate(() => {
      const draft = {
        title: 'Draft to dismiss',
        priority: 2,
        issueType: 'bug',
        description: '',
        ac: '',
        labels: [],
        relatedBeads: [],
        annotationJson: null,
        savedAt: new Date().toISOString(),
      };
      localStorage.setItem('loupe-draft-.', JSON.stringify(draft));
    });

    // Reload to trigger draft detection
    await page.reload();
    await page.getByTestId('issue-title').waitFor({ state: 'visible', timeout: 10000 });

    const banner = page.getByTestId('draft-banner');
    await expect(banner).toBeVisible({ timeout: 5000 });

    // Click dismiss
    await page.getByTestId('draft-dismiss').click();

    // Banner gone
    await expect(banner).not.toBeVisible();

    // Verify localStorage is cleared
    const draftExists = await page.evaluate(() => {
      return localStorage.getItem('loupe-draft-.') !== null;
    });
    expect(draftExists).toBe(false);
  });
});
