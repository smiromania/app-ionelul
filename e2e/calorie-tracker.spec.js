import bwipjs from 'bwip-js/node';
import { downloaded } from './support/images.js';
import { expect, test } from './fixtures.js';

const OFF = 'https://world.openfoodfacts.org/api/v2/product/**';
const COLA = {
  status: 1,
  product: {
    code: '5449000000996',
    product_name: 'Coca-Cola Original',
    brands: 'Coca-Cola',
    serving_quantity: 330,
    nutriments: { 'energy-kcal_100g': 42, proteins_100g: 0, carbohydrates_100g: 10.6, fat_100g: 0 },
  },
};

async function setGoal(page) {
  await page.getByRole('tab', { name: 'Goals' }).click();
  await page.getByRole('button', { name: 'Use as my goal' }).click();
  await page.getByRole('tab', { name: 'Diary' }).click();
}

test.describe('Calorie tracker', () => {
  test('calculates the daily target from the profile', async ({ page }) => {
    // Given the goals of a 30-year-old woman, 165 cm and 65 kg, lightly active
    await page.goto('/calorie-tracker');
    await page.getByRole('tab', { name: 'Goals' }).click();

    // Then the Mifflin-St Jeor target and the macros are shown
    await expect(page.getByRole('tab', { name: 'Goals' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: 'Diary' })).toHaveAttribute('aria-selected', 'false');
    await expect(page.locator('.ct-targets .uc-result strong')).toHaveText('1,884 kcal');
    await expect(page.locator('.ts-row', { hasText: 'Protein' })).toContainText('104 g');
    await expect(page.locator('.ts-row', { hasText: 'Body mass index' })).toContainText('23.9 · healthy weight');

    // When she aims to lose weight with 80 kg
    await page.getByLabel('Weight (kg)').fill('80');
    await page.getByLabel('Goal', { exact: true }).selectOption('lose');

    // Then 500 kcal come off and the weekly change is shown
    await expect(page.locator('.ct-targets .uc-result strong')).toHaveText('1,590 kcal');
    await expect(page.getByText('About -0.45 kg a week.')).toBeVisible();

    // When the weight is out of range
    await page.getByLabel('Weight (kg)').fill('20');

    // Then the range is explained instead of a target
    await expect(page.getByRole('alert')).toHaveText('Enter a weight between 35 and 300 kg.');
  });

  test('logs a food from the list in portions and removes it', async ({ page }) => {
    // Given a goal is set
    await page.goto('/calorie-tracker');
    await setGoal(page);

    // When a banana is added to breakfast
    await page.getByLabel('Meal', { exact: true }).selectOption('breakfast');
    await page.getByLabel('Search foods').fill('banan');
    await page.getByRole('button', { name: /^Banana/ }).click();
    await expect(page.getByLabel('Portions')).toHaveValue('1');
    await expect(page.getByText('118 g: 105 kcal, 1 g protein')).toBeVisible();
    await page.getByRole('button', { name: 'Add to Breakfast' }).click();

    // Then it is in the diary and counted against the target
    const entry = page.locator('.ct-entry', { hasText: 'Banana' });
    await expect(entry).toContainText('118 g');
    await expect(entry).toContainText('105 kcal');
    await expect(page.locator('.ct-remaining')).toHaveText('1,779 kcal left');

    // When it is removed
    await entry.getByRole('button', { name: 'Remove' }).click();

    // Then the day is empty again
    await expect(page.getByText('Nothing logged for this day yet.')).toBeVisible();
    await expect(page.locator('.ct-remaining')).toHaveText('1,884 kcal left');
  });

  test('keeps the diary after a reload', async ({ page }) => {
    // Given 150 g of cooked rice logged for lunch
    await page.goto('/calorie-tracker');
    await page.getByLabel('Meal', { exact: true }).selectOption('lunch');
    await page.getByLabel('Search foods').fill('white rice');
    await page.getByRole('button', { name: /^White rice/ }).click();
    await page.getByLabel('Unit').selectOption('g');
    await page.getByLabel('Grams').fill('150');
    await page.getByRole('button', { name: 'Add to Lunch' }).click();

    // When the page is reloaded
    await page.reload();
    await page.waitForFunction(() => document.querySelector('.ct-entry'));

    // Then the entry is still there
    await expect(page.locator('.ct-entry', { hasText: 'White rice (cooked)' })).toContainText('195 kcal');
  });

  test('finds a packaged product by its barcode number', async ({ page }) => {
    // Given Open Food Facts knows the product
    const requests = [];
    await page.route(OFF, (route) => {
      requests.push(route.request().url());
      return route.fulfill({ json: COLA });
    });
    await page.goto('/calorie-tracker');

    // When its barcode is typed
    await page.getByLabel('Barcode number').fill('5449000000996');
    await page.getByRole('button', { name: 'Find product' }).click();

    // Then a can is offered and added
    await expect(page.locator('.ct-picked strong')).toHaveText('Coca-Cola Original (Coca-Cola)');
    await expect(page.getByText('330 g: 139 kcal, 0 g protein')).toBeVisible();
    await page.getByRole('button', { name: /^Add to/ }).click();
    await expect(page.locator('.ct-entry', { hasText: 'Coca-Cola Original' })).toContainText('139 kcal');

    // And only the code went out
    expect(requests).toHaveLength(1);
    expect(new URL(requests[0]).pathname).toBe('/api/v2/product/5449000000996.json');

    // When the product is searched again
    await page.getByLabel('Search foods').fill('coca');

    // Then it comes from this device, without another request
    await expect(page.getByRole('button', { name: /Coca-Cola Original/ })).toBeVisible();
    expect(requests).toHaveLength(1);
  });

  test('reads the barcode from a photo', async ({ page }) => {
    // Given a photo of an EAN-13 barcode and Open Food Facts knowing it
    await page.route(OFF, (route) => route.fulfill({ json: COLA }));
    const png = await bwipjs.toBuffer({ bcid: 'ean13', text: '5449000000996', scale: 4, height: 20, includetext: true, paddingwidth: 20, paddingheight: 20, backgroundcolor: 'FFFFFF' });
    await page.goto('/calorie-tracker');

    // When the photo is chosen
    await page.locator('.ct-scan input[type="file"]').setInputFiles({ name: 'barcode.png', mimeType: 'image/png', buffer: png });

    // Then the product is found
    await expect(page.locator('.ct-picked strong')).toHaveText('Coca-Cola Original (Coca-Cola)');
  });

  test('lets an unknown product be entered from its label', async ({ page }) => {
    // Given Open Food Facts doesn't know the product
    await page.route(OFF, (route) => route.fulfill({ status: 404, json: { status: 0 } }));
    await page.goto('/calorie-tracker');

    // When its barcode is typed
    await page.getByLabel('Barcode number').fill('5940000000017');
    await page.getByRole('button', { name: 'Find product' }).click();

    // Then the label can be typed in instead
    await expect(page.getByRole('status').filter({ hasText: 'not in Open Food Facts' })).toBeVisible();
    await page.getByLabel('Name', { exact: true }).fill('Biscuiți Eugenia');
    await page.getByLabel('Calories per 100 g').fill('480');
    await page.getByLabel('Protein per 100 g').fill('6');
    await page.getByRole('button', { name: 'Save food' }).click();
    await page.getByLabel('Grams').fill('36');
    await page.getByRole('button', { name: /^Add to/ }).click();

    // Then it is logged
    await expect(page.locator('.ct-entry', { hasText: 'Biscuiți Eugenia' })).toContainText('173 kcal');
  });

  test('suggests recipes for what is left and logs a serving', async ({ page }) => {
    // Given a goal and nothing eaten yet
    await page.goto('/calorie-tracker');
    await setGoal(page);

    // When dinner ideas are asked for
    await page.getByRole('tab', { name: 'Recipes' }).click();
    await page.getByLabel('Meal', { exact: true }).selectOption('dinner');

    // Then they fit the day and show their steps
    await expect(page.getByText('Picked for what is left today: 1,884 kcal and 104 g of protein.')).toBeVisible();
    const first = page.locator('.ct-recipe').first();
    await first.getByText('Ingredients and steps').click();
    await expect(first.locator('ol li')).toHaveCount(3);
    const name = await first.locator('h3').textContent();

    // When one serving is added
    await first.getByRole('button', { name: 'Add one serving to the diary' }).click();

    // Then it is in the diary under dinner
    await page.getByRole('tab', { name: 'Diary' }).click();
    await expect(page.locator('.ct-meal', { hasText: 'Dinner' }).locator('.ct-entry')).toContainText(name);
  });

  test('exports, clears and imports the diary', async ({ page }) => {
    // Given an egg logged for breakfast
    await page.goto('/calorie-tracker');
    await page.getByLabel('Meal', { exact: true }).selectOption('breakfast');
    await page.getByLabel('Search foods').fill('egg');
    await page.getByRole('button', { name: /^Egg\b/ }).first().click();
    await page.getByRole('button', { name: 'Add to Breakfast' }).click();
    await page.getByRole('tab', { name: 'Your data' }).click();

    // When it is exported as CSV and JSON
    const csvDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export for spreadsheets (CSV)' }).click();
    const csv = (await downloaded(await csvDownload)).toString('utf8');
    const jsonDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export (JSON)' }).click();
    const json = await downloaded(await jsonDownload);

    // Then the CSV has the entry
    expect(csv).toMatch(/^date,meal,food,grams,kcal,protein,carbs,fat,fiber\n\d{4}-\d{2}-\d{2},Breakfast,Egg,50,71\.5,6\.3,0\.4,4\.8,0\n$/);

    // When everything is deleted and the JSON imported back
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Delete everything' }).click();
    await expect(page.getByText('0 days logged, 0 saved products.')).toBeVisible();
    await page.getByLabel('Import JSON').setInputFiles({ name: 'diary.json', mimeType: 'application/json', buffer: json });

    // Then the diary is back
    await expect(page.getByText('Diary imported.')).toBeVisible();
    await expect(page.getByText('1 days logged, 0 saved products.')).toBeVisible();
  });

  test('refuses a file that is not an export', async ({ page }) => {
    // Given the data tab
    await page.goto('/calorie-tracker');
    await page.getByRole('tab', { name: 'Your data' }).click();

    // When some other JSON is imported
    await page.getByLabel('Import JSON').setInputFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from('{"days":{}}') });

    // Then it is refused
    await expect(page.getByText('That file is not a calorie tracker export.')).toBeVisible();
  });

  test('shows foods and recipes in Romanian', async ({ page }) => {
    // Given the Romanian page
    await page.goto('/ro/calorie-tracker');

    // When an apple is searched for
    await page.getByLabel('Caută alimente').fill('mar');

    // Then the food list speaks Romanian
    await expect(page.getByRole('button', { name: /^Măr/ })).toBeVisible();
    await page.getByRole('tab', { name: 'Rețete' }).click();
    await expect(page.locator('.ct-recipe h3').first()).not.toBeEmpty();
    await expect(page.getByText('Ingrediente și pași').first()).toBeVisible();
  });
});
