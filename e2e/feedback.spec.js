import { expect, test } from './fixtures.js';

const ENDPOINT = /^https:\/\/formsubmit\.co\/ajax\//;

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
    await page.getByRole('button', { name: 'Send feedback' }).click();

    // Then the error and the direct email are shown instead of a thank-you
    await expect(page.getByRole('alert')).toContainText('Something went wrong.');
    await expect(page.getByRole('status')).toHaveCount(0);
  });
});
