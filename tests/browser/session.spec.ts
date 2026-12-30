import { expect, test } from '@playwright/test';

const active = () => ({ actor_id: 'alex', expires_at_ms: Date.now() + 60000 });
test('session and explicit server logout', async ({ page }) => {
  await page.route('**/auth/session', (r) => r.fulfill({ json: active() }));
  await page.route('**/auth/logout', (r) => r.fulfill({ status: 204 }));
  await page.goto('/');
  await expect(page.getByText('alex', { exact: true })).toBeVisible();
  const sent = page.waitForRequest('**/auth/logout');
  await page.getByText('Sign out', { exact: true }).click();
  const request = await sent;
  expect(request.method()).toBe('POST');
  expect(request.headers()['x-fleetiq-csrf']).toBe('1');
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
    'href',
    '/api/v1/auth/login',
  );
  await expect(page.locator('body')).not.toContainText('alex');
});
test('absolute session expiry clears the actor', async ({ page }) => {
  await page.clock.install();
  await page.route('**/auth/session', (r) =>
    r.fulfill({ json: { ...active(), expires_at_ms: Date.now() + 15000 } }),
  );
  await page.goto('/');
  await expect(page.getByText('alex', { exact: true })).toBeVisible();
  await page.clock.fastForward(18000);
  await expect(
    page.getByText('Session expired', { exact: true }),
  ).toBeVisible();
  await expect(page.locator('body')).not.toContainText('alex');
});
test('clears on pagehide and ignores a late session read across restore', async ({
  page,
}) => {
  let calls = 0;
  let release = () => {};
  const pending = new Promise<void>((r) => {
    release = r;
  });
  await page.route('**/auth/session', async (r) => {
    const current = ++calls;
    if (current === 2) await pending;
    await r.fulfill({ json: { ...active(), actor_id: 'actor-' + current } });
  });
  await page.goto('/');
  await expect(page.getByText('actor-1', { exact: true })).toBeVisible();
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent('pagehide', { persisted: true }),
    ),
  );
  await expect(page.locator('body')).not.toContainText('actor-1');
  const restore = () =>
    page.evaluate(() =>
      window.dispatchEvent(
        new PageTransitionEvent('pageshow', { persisted: true }),
      ),
    );
  await restore();
  await expect.poll(() => calls).toBe(2);
  await restore();
  await expect(page.getByText('actor-3', { exact: true })).toBeVisible();
  release();
  await expect(page.locator('body')).not.toContainText('actor-2');
});
test('malformed, denied, unavailable and failed logout stay distinct', async ({
  page,
}) => {
  let state = 0;
  await page.route('**/auth/session', (r) =>
    r.fulfill(
      [{ json: {} }, { status: 403 }, { status: 503 }, { json: active() }][
        state
      ] ?? { status: 500 },
    ),
  );
  await page.route('**/auth/logout', (r) => r.fulfill({ status: 500 }));
  await page.goto('/');
  for (const title of [
    'Unexpected response',
    'Access denied',
    'Service unavailable',
  ]) {
    await expect(page.getByRole('heading')).toHaveText(title);
    state++;
    await page.getByText('Check again').click();
  }
  await page.getByText('Sign out', { exact: true }).click();
  await expect(page.getByRole('heading')).toHaveText('Sign-out unconfirmed');
  await expect(page.locator('body')).not.toContainText('alex');
});
