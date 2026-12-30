import { expect } from '@playwright/test';
import { authority } from './issuer.mjs';

async function post(page, path, body) {
  const status = await page.evaluate(
    async ({ path, body }) =>
      (
        await fetch(`/api/v1/${path}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-FleetIQ-CSRF': '1',
          },
          body: JSON.stringify(body),
        })
      ).status,
    { path, body },
  );
  expect([200, 201], `Fixture provision ${path} returned ${status}`).toContain(
    status,
  );
}
async function status(page, path) {
  return page.evaluate(
    async (path) =>
      (await fetch(`/api/v1/${path}`, { cache: 'no-store' })).status,
    path,
  );
}
async function signIn(browser, origin, actor) {
  const page = await browser.newPage();
  page.setDefaultTimeout(7500);
  await page.goto(origin);
  await page.getByRole('link', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: actor, exact: true }).click();
  await expect(page.getByText(actor, { exact: true })).toBeVisible({
    timeout: 7500,
  });
  expect(await status(page, 'auth/session')).toBe(200);
  return page;
}
const tenant = (id) => `tenants/${id}`;
function grant(admin, id, kind, action) {
  return post(admin, `${tenant(id)}/actors/viewer/access-changes`, {
    change_id: [kind, id, action].join('-'),
    kind,
    action,
  });
}
export async function exercise(browser, origin) {
  const admin = await signIn(browser, origin, 'installer');
  console.log('Installer signed in via HTTPS.');
  await post(admin, 'admin/actors', {
    provisioning_id: 'viewer-setup',
    actor_id: 'viewer',
    external_identity: { authority_id: authority, subject: 'viewer' },
  });
  for (const id of ['north', 'south']) {
    await post(admin, 'admin/tenants', {
      provisioning_id: `setup-${id}`,
      tenant_id: id,
      initial_administrator_actor_id: 'installer',
    });
    const type = { id: 'locomotive', version: 1 };
    await post(admin, `${tenant(id)}/asset-types`, {
      ...type,
      name: 'Locomotive',
      supported_properties: [],
    });
    await post(admin, `${tenant(id)}/assets`, {
      id: `engine-${id}`,
      name: `Unit ${id}`,
      asset_type: type,
      external_identifiers: [],
    });
    await grant(admin, id, 'grant', 'metadata.read');
    await grant(admin, id, 'grant', 'alerts.read');
  }
  console.log('Two tenants and two equipment records provisioned.');
  const viewer = await signIn(browser, origin, 'viewer');
  const picker = viewer.getByLabel('Tenant', { exact: true });
  for (const id of ['north', 'south']) {
    await picker.selectOption(id);
    await expect(viewer.getByText(`Unit ${id}`)).toBeVisible();
    await expect(viewer.locator('tbody tr')).toHaveCount(1);
  }
  await grant(admin, 'south', 'revoke', 'metadata.read');
  const denial = viewer.waitForResponse(
    (r) => new URL(r.url()).pathname === '/api/v1/tenants/south/assets',
  );
  await viewer.getByText('Refresh equipment').click();
  expect((await denial).status()).toBe(403);
  await expect(viewer.getByText('Equipment access unavailable')).toBeVisible();
  await expect(viewer.getByText('Unit south')).toHaveCount(0);
  await picker.selectOption('north');
  await expect(viewer.getByText('Unit north')).toBeVisible();
  console.log('Switch, revocation, 403 and remaining grant verified.');
  await expect(
    viewer.getByText('Session expired', { exact: true }),
  ).toBeVisible({ timeout: 26000 });
  await expect(viewer.getByText('Unit north')).toHaveCount(0);
  expect(await status(viewer, 'auth/session')).toBe(401);
  console.log('Natural expiry confirmed by the server.');
  const fresh = await signIn(browser, origin, 'viewer');
  await fresh.getByText('Sign out', { exact: true }).click();
  await expect(fresh.getByRole('link', { name: 'Sign in' })).toBeVisible();
  expect(await status(fresh, 'auth/session')).toBe(401);
  console.log('Explicit logout and anonymous state verified.');
}
