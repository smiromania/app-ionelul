import { downloaded } from './support/images.js';
import { expect, test } from './fixtures.js';

const digits = async (locator) => Number((await locator.innerText()).replace(/\D/g, ''));

test.describe('Romanian salary calculator', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-22T10:00:00'));
    await page.goto('/salary-calculator');
  });

  for (const [gross, net, cost] of [
    [4325, 2699, 4418],
    [5000, 2981, 5113],
    [6325, 3700, 6467],
  ]) {
    test(`works out the net pay and the employer's cost of ${gross} lei gross`, async ({ page }) => {
      // Given the rules of the second half of 2026
      await expect(page.getByLabel('Period')).toHaveValue('2026-2');

      // When a gross salary is entered
      await page.getByLabel('Amount per month (lei)').fill(String(gross));

      // Then the net pay and the total cost match the published examples
      expect(await digits(page.getByTestId('salary-result'))).toBe(net);
      expect(await digits(page.locator('tr', { hasText: 'Total employer cost' }).locator('td').first())).toBe(cost);
    });
  }

  test('finds the gross salary for a wanted net pay', async ({ page }) => {
    // Given a reader who knows the net pay
    await page.getByLabel('I know the').selectOption('net');

    // When 2,981 lei are entered
    await page.getByLabel('Amount per month (lei)').fill('2981');

    // Then the gross salary gives exactly that net pay
    const gross = await digits(page.getByTestId('salary-result'));
    await page.getByLabel('I know the').selectOption('gross');
    await page.getByLabel('Amount per month (lei)').fill(String(gross));
    expect(await digits(page.getByTestId('salary-result'))).toBe(2981);
  });

  test('raises the net pay with dependants, age under 26 and children in school', async ({ page }) => {
    // Given a gross salary of 5,000 lei
    await page.getByLabel('Amount per month (lei)').fill('5000');
    const net = page.getByTestId('salary-result');
    const plain = await digits(net);

    // When a dependant, the age and a child in school are added
    await page.getByLabel('Dependants').selectOption('1');
    const withDependant = await digits(net);
    await page.getByLabel('I am under 26').check();
    const young = await digits(net);
    await page.getByLabel('Children in school (under 18)').fill('1');

    // Then each of them leaves more money
    expect(withDependant).toBeGreaterThan(plain);
    expect(young).toBeGreaterThan(withDependant);
    expect(await digits(net)).toBe(young + 10);
  });

  test('uses the smaller tax-free amount and minimum wage of each period', async ({ page }) => {
    // Given the first half of 2026
    await page.getByLabel('Period').selectOption('2026-1');

    // When the minimum wage is used
    await page.getByRole('button', { name: /Use the minimum wage/ }).click();

    // Then the 300 lei tax-free amount of that period applies
    await expect(page.getByLabel('Amount per month (lei)')).toHaveValue('4050');
    expect(await digits(page.locator('tr', { hasText: 'Tax-free amount' }).locator('td').first())).toBe(300);
    expect(await digits(page.getByTestId('salary-result'))).toBe(2574);
  });

  test('compares a sole trader with a company', async ({ page }) => {
    // Given the business tab
    await page.getByRole('tab', { name: 'PFA or SRL' }).click();

    // When a year's income and expenses are entered
    await page.getByLabel('Income per year (lei)').fill('300000');
    await page.getByLabel('Expenses per year (lei)').fill('120000');

    // Then every way of working shows what is left
    const net = (plan) => digits(page.getByTestId(`plan-${plan}`).locator('.sal-plan-net'));
    expect(await net('micro')).toBe(138960);
    expect(await net('profit')).toBe(117288);
    expect(await net('pfa')).toBe(180000 - 24300 - 18000 - 13770);
    await expect(page.getByTestId('plan-micro')).toHaveClass(/sal-best/);
    await expect(page.getByTestId('plan-employee')).toBeVisible();
  });

  test('shows euros and downloads the table', async ({ page }) => {
    // Given a salary and an exchange rate
    await page.getByLabel('Amount per month (lei)').fill('5000');
    await page.getByLabel('Lei for 1 euro').fill('5');

    // When the table is downloaded
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'CSV' }).click();

    // Then the page shows euros and the file has the month and the year
    await expect(page.locator('.sal-total')).toContainText('596 €');
    expect((await downloaded(await download)).toString('utf8')).toContain('"Net salary","2981","35772"');
  });
});
