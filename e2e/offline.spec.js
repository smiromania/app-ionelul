import { expect, test } from './fixtures.js';

test.use({ serviceWorkers: 'allow' });

/** Visits the home page and waits until the service worker controls it. */
async function installOfflineCache(page) {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    }
  });
}

test.describe('Offline', () => {
  test('reopens a tool visited earlier with no connection', async ({ page, context }) => {
    // Given the Word Counter was opened once while online
    await installOfflineCache(page);
    await page.goto('/word-counter');
    await expect(page.getByRole('heading', { level: 1, name: 'Word & Character Counter' })).toBeVisible();

    // When the connection drops and the page is opened again
    await context.setOffline(true);
    await page.reload();

    // Then the tool loads and still counts words
    await expect(page.getByRole('heading', { level: 1, name: 'Word & Character Counter' })).toBeVisible();
    await page.getByLabel('Your text').fill('one two three');
    const words = page.locator('dl > div').filter({ has: page.getByRole('term').getByText('Words', { exact: true }) }).getByRole('definition');
    await expect(words).toHaveText('3');
  });

  test('falls back to the home page for a page never visited', async ({ page, context }) => {
    // Given the site was opened once while online
    await installOfflineCache(page);

    // When a page never visited is opened with no connection
    await context.setOffline(true);
    await page.goto('/changelog');

    // Then the app still starts and routes to it in the browser
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Changelog');
    await expect(page).toHaveURL(/\/changelog$/);
  });
});
