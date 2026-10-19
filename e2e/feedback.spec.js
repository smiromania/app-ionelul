import { expect, test } from './fixtures.js';

const ENDPOINT = /^https:\/\/formsubmit\.co\/ajax\//;
const CAPTCHA = /^Anti-spam: how much is (\d+) \+ (\d+)\?$/;

async function solveCaptcha(page) {
  const label = page.getByLabel(CAPTCHA);
  const [, a, b] = (await page.locator('label[for="fb-captcha"]').textContent()).match(CAPTCHA);
  await label.fill(String(Number(a) + Number(b)));
}

test.describe('Feedback form', () => {
  test('sends a message with a reply email, out of reach of autofill', async ({ page }) => {
    // Given FormSubmit accepting the post
    const posts = [];
    await page.route(ENDPOINT, (route) => {
      posts.push(route.request().postDataJSON());
      return route.fulfill({ json: { success: 'true', message: 'The form was submitted successfully.' } });
    });
    await page.goto('/feedback');

    // When a message and a reply email are filled in
    await page.getByLabel('Message').fill('The PDF merge button does nothing.');
    await page.getByLabel('Your email').fill('reader@example.com');
    await solveCaptcha(page);

    // Then the honeypot is not rendered, so autofill cannot fill it
    await expect(page.locator('input[name="_honey"]')).toHaveCSS('display', 'none');

    // When the form is sent
    await page.getByRole('button', { name: 'Send feedback' }).click();

    // Then the message reaches FormSubmit with the email as reply-to
    await expect(page.getByRole('status')).toContainText('Thanks! Your message was sent.');
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({
      _replyto: 'reader@example.com',
      email: 'reader@example.com',
      message: 'The PDF merge button does nothing.',
    });
  });

  test('shows the error when FormSubmit rejects the message', async ({ page }) => {
    // Given FormSubmit rejecting the post with HTTP 200
    await page.route(ENDPOINT, (route) =>
      route.fulfill({ json: { success: 'false', message: 'Make sure you open this page through a web server.' } }),
    );
    await page.goto('/feedback');

    // When a message is sent
    await page.getByLabel('Message').fill('The PDF merge button does nothing.');
    await solveCaptcha(page);
    await page.getByRole('button', { name: 'Send feedback' }).click();

    // Then the error and the direct email are shown instead of a thank-you
    await expect(page.getByRole('alert')).toContainText('Something went wrong.');
    await expect(page.getByRole('status')).toHaveCount(0);
  });

  test('blocks the message and draws a new sum when the anti-spam answer is wrong', async ({ page }) => {
    // Given FormSubmit accepting the post
    const posts = [];
    await page.route(ENDPOINT, (route) => {
      posts.push(route.request().postDataJSON());
      return route.fulfill({ json: { success: 'true', message: 'The form was submitted successfully.' } });
    });
    await page.goto('/feedback');
    await page.getByLabel('Message').fill('The PDF merge button does nothing.');
    const captcha = page.getByLabel(CAPTCHA);
    const [, a, b] = (await page.locator('label[for="fb-captcha"]').textContent()).match(CAPTCHA);

    // When a wrong sum is sent
    await captcha.fill(String(Number(a) + Number(b) + 1));
    await page.getByRole('button', { name: 'Send feedback' }).click();

    // Then nothing reaches FormSubmit and the field asks for a new sum
    await expect(page.getByRole('alert')).toHaveText('Wrong answer. Please solve the new sum.');
    await expect(captcha).toHaveValue('');
    await expect(captcha).toBeFocused();
    await expect(captcha).toHaveAttribute('aria-invalid', 'true');
    expect(posts).toHaveLength(0);

    // When the new sum is solved
    await solveCaptcha(page);
    await page.getByRole('button', { name: 'Send feedback' }).click();

    // Then the message is sent
    await expect(page.getByRole('status')).toContainText('Thanks! Your message was sent.');
    expect(posts).toHaveLength(1);
  });

  test('keeps the anti-spam answer out of the email', async ({ page }) => {
    // Given FormSubmit accepting the post
    const posts = [];
    await page.route(ENDPOINT, (route) => {
      posts.push(route.request().postDataJSON());
      return route.fulfill({ json: { success: 'true', message: 'The form was submitted successfully.' } });
    });
    await page.goto('/feedback');

    // When a message is sent with the right sum
    await page.getByLabel('Message').fill('The PDF merge button does nothing.');
    await solveCaptcha(page);
    await page.getByRole('button', { name: 'Send feedback' }).click();

    // Then the posted fields carry no captcha
    await expect(page.getByRole('status')).toContainText('Thanks! Your message was sent.');
    expect(Object.keys(posts[0])).not.toContain('captcha');
  });

  test('asks a new sum after "Send another"', async ({ page }) => {
    // Given a message already sent
    await page.route(ENDPOINT, (route) =>
      route.fulfill({ json: { success: 'true', message: 'The form was submitted successfully.' } }),
    );
    await page.goto('/feedback');
    const label = page.locator('label[for="fb-captcha"]');
    const first = await label.textContent();
    await page.getByLabel('Message').fill('The PDF merge button does nothing.');
    await solveCaptcha(page);
    await page.getByRole('button', { name: 'Send feedback' }).click();
    await expect(page.getByRole('status')).toContainText('Thanks! Your message was sent.');

    // When another message is started
    await page.getByRole('button', { name: 'Send another' }).click();

    // Then the anti-spam sum is a different one
    await expect(label).toHaveText(CAPTCHA);
    await expect(label).not.toHaveText(first);
  });
});
