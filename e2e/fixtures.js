import { test as base, expect } from '@playwright/test';

/** True once React has hydrated the page's controls (a whole boundary at a time); input before that is lost. */
const hydrated = () =>
  [...document.querySelectorAll('main input, main button, main select, main textarea, main summary')].some((el) =>
    Object.keys(el).some((key) => key.startsWith('__reactProps$')),
  );

export const test = base.extend({
  // Keeps runs offline, waits for hydration after navigation, and fails any test whose page throws.
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
    const goto = page.goto.bind(page);
    page.goto = async (url, options) => {
      const response = await goto(url, options);
      await page.waitForFunction(hydrated);
      return response;
    };
    await use(page);
    expect(errors, 'uncaught errors on the page').toEqual([]);
  },
});

export { expect };
