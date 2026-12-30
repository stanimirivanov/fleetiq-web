import { expect, type Page, test } from '@playwright/test';

const tenant = (tenant_id: string, actions = ['metadata.read']) => ({
  tenant_id,
  actions,
});
const asset = (tenant_id: string, id: string) => ({
  id,
  tenant_id,
  name: 'Engine ' + id,
  asset_type: { id: 'locomotive', version: 2 },
});
const tenants = '**/me/tenants?*';
const assets = '**/tenants/*/assets?*';
const pageOf = (
  tenant_id: string,
  id: string,
  next_after: string | null = null,
) => ({ assets: [asset(tenant_id, id)], next_after });
async function signed(page: Page) {
  await page.route('**/auth/session', (r) =>
    r.fulfill({
      json: { actor_id: 'specialist', expires_at_ms: Date.now() + 90000 },
    }),
  );
  await page.route('**/auth/logout', (r) => r.fulfill({ status: 204 }));
  await page.route(tenants, (r) =>
    r.fulfill({
      json: {
        tenants: [
          tenant('North'),
          tenant('South'),
          tenant('West', ['metadata.manage']),
        ],
        next_after: null,
      },
    }),
  );
}
test('tenant pages, exact grants, asset cursor and browser history', async ({
  page,
}) => {
  await signed(page);
  await page.route(tenants, (r) =>
    r.fulfill({
      json: r.request().url().includes('after=South')
        ? { tenants: [tenant('West', ['metadata.manage'])], next_after: null }
        : { tenants: [tenant('North'), tenant('South')], next_after: 'South' },
    }),
  );
  const urls: string[] = [];
  await page.route(assets, (r) => {
    const url = r.request().url();
    urls.push(url);
    return r.fulfill({
      json: url.includes('/South/')
        ? pageOf('South', 'S1')
        : url.includes('after=N1')
          ? pageOf('North', 'N2')
          : pageOf('North', 'N1', 'N1'),
    });
  });
  await page.goto('/');
  const select = page.getByLabel('Tenant', { exact: true });
  await select.selectOption('North');
  await expect(page.getByText('Engine N1')).toBeVisible();
  await page.getByText('Next assets').press('Enter');
  await expect(page.getByText('Engine N2')).toBeVisible();
  await select.selectOption('South');
  await expect(page.getByText('Engine S1')).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Engine N2');
  await page.goBack();
  await expect(page.getByText('Engine N2')).toBeVisible();
  await page.getByText('Next tenants').click();
  await select.selectOption('West');
  await expect(
    page.getByText('metadata.manage', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Equipment access unavailable')).toBeVisible();
  expect(
    urls.every((u) => !u.includes('/West/') && u.includes('limit=25')),
  ).toBe(true);
  await page.getByText('Previous tenants').click();
  await expect(select.locator('option')).toHaveCount(3);
});
test('revocation refreshes grants and hides old data', async ({ page }) => {
  await signed(page);
  let denied = false;
  await page.route(tenants, (r) =>
    r.fulfill({
      json: {
        tenants: [
          tenant('North', denied ? ['alerts.read'] : ['metadata.read']),
        ],
        next_after: null,
      },
    }),
  );
  await page.route(assets, (r) =>
    denied
      ? r.fulfill({ status: 403 })
      : r.fulfill({ json: pageOf('North', 'N1') }),
  );
  await page.goto('/');
  await page.getByLabel('Tenant', { exact: true }).selectOption('North');
  await expect(page.getByText('Engine N1')).toBeVisible();
  denied = true;
  await page.getByText('Refresh equipment').click();
  await expect(page.getByText('alerts.read', { exact: true })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Engine N1');
  await page.getByText('Sign out', { exact: true }).click();
  await expect(page.locator('body')).not.toContainText('North');
});
test('withholds stale and mismatched equipment and handles empty and lost sessions', async ({
  page,
}) => {
  await signed(page);
  let finish = () => {};
  const wait = new Promise<void>((r) => {
    finish = r;
  });
  let state = 0;
  await page.route(assets, async (r) => {
    if (r.request().url().includes('/North/')) {
      await wait;
      return r.fulfill({ json: pageOf('North', 'N1') });
    }
    return r.fulfill(
      [
        { json: { assets: [], next_after: null } },
        { json: pageOf('North', 'OTHER') },
        { status: 500 },
        { status: 401 },
      ][state] ?? { status: 500 },
    );
  });
  await page.goto('/');
  const select = page.getByLabel('Tenant', { exact: true });
  await select.selectOption('North');
  await expect(page.getByText('Loading equipment…')).toBeVisible();
  await select.selectOption('South');
  await expect(page.getByText('No equipment found')).toBeVisible();
  finish();
  for (const expected of [
    'Incompatible equipment response',
    'Equipment unavailable',
    'Session expired',
  ]) {
    state++;
    await page.getByText('Refresh equipment').click();
    await expect(page.getByText(expected, { exact: true })).toBeVisible();
    await expect(page.locator('body')).not.toContainText('Engine');
  }
  await expect(page.locator('body')).not.toContainText('South');
});
test('empty tenant list and service recovery', async ({ page }) => {
  await signed(page);
  let empty = false;
  await page.route(tenants, (r) =>
    empty
      ? r.fulfill({ json: { tenants: [], next_after: null } })
      : r.fulfill({ status: 500 }),
  );
  await page.goto('/');
  await expect(page.getByText('Tenant list unavailable')).toBeVisible();
  empty = true;
  await page.getByText('Refresh tenants').click();
  await expect(page.getByText('No assigned tenants')).toBeVisible();
});
for (const [width, height] of [
  [1024, 768],
  [1366, 768],
  [1920, 1080],
  [2560, 1440],
  [3840, 2160],
] as const) {
  test('catalogue at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await signed(page);
    await page.route(assets, (r) => r.fulfill({ json: pageOf('North', 'N1') }));
    await page.goto('/');
    const select = page.getByLabel('Tenant', { exact: true });
    await expect(select.locator('option')).toHaveCount(4);
    await select.focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByText('Engine N1')).toBeVisible();
    for (const mode of ['dark', 'light']) {
      await page
        .getByRole('button', { name: 'Use ' + mode + ' theme' })
        .click();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
    }
    if (process.env.CAPTURE && width === 1024)
      await page.screenshot({ path: process.env.CAPTURE + '/catalogue.png' });
  });
}
