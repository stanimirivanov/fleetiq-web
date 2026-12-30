import { expect } from '@playwright/test';
import { qualifyCapacity } from './capacity.mjs';
import { qualifyDistribution } from './distribution.mjs';
import { qualifyEquipment } from './equipment.mjs';
import { qualifyIncident } from './incident.mjs';
import { authority } from './issuer.mjs';
import { qualifyMonitor } from './monitor.mjs';
import { qualifyStudio } from './studio.mjs';
import { author, properties, verifyDashboard } from './traction.mjs';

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
  if (![200, 201].includes(status))
    console.log('Synthetic fixture HTTP status', status);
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
let sequence = 0;
function grant(admin, id, kind, action, actor = 'viewer') {
  return post(admin, `${tenant(id)}/actors/${actor}/access-changes`, {
    change_id: [kind, id, action, ++sequence].join('-'),
    kind,
    action,
  });
}
export async function exercise(browser, origin, project, mode) {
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
    const supported =
      id === 'north' || mode === 'distribution' ? properties : [];
    for (const property of supported) {
      await post(admin, `${tenant(id)}/properties`, property);
    }
    const type = { id: 'locomotive', version: 1 };
    await post(admin, `${tenant(id)}/asset-types`, {
      ...type,
      name: 'Locomotive',
      supported_properties: supported.map(({ id, version }) => ({
        id,
        version,
      })),
    });
    await post(admin, `${tenant(id)}/assets`, {
      id: `engine-${id}`,
      name: `Unit ${id}`,
      asset_type: type,
      external_identifiers: [],
    });
    if (mode === 'distribution' && id === 'north') continue;
    await grant(admin, id, 'grant', 'metadata.read');
    await grant(admin, id, 'grant', 'alerts.read');
    await grant(admin, id, 'grant', 'dashboards.read');
  }
  console.log('Two tenants and two equipment records provisioned.');
  await grant(admin, 'north', 'grant', 'dashboards.create', 'installer');
  await grant(admin, 'north', 'grant', 'dashboards.edit', 'installer');
  if (mode !== 'distribution')
    await grant(admin, 'north', 'grant', 'telemetry.read');
  project();
  if (mode === 'capacity' || mode === 'soak') {
    await post(admin, 'tenants/north/asset-types', {
      id: 'motor',
      version: 1,
      name: 'Motor',
      supported_properties: properties.map(({ id, version }) => ({
        id,
        version,
      })),
    });
    await author(admin, true);
    await admin.context().close();
    return qualifyCapacity(
      () => signIn(browser, origin, 'viewer'),
      project,
      mode === 'soak',
    );
  }
  if (mode === 'distribution') {
    return qualifyDistribution({
      admin,
      signIn: (actor) => signIn(browser, origin, actor),
      post: (path, body) => post(admin, path, body),
      grant: (id, action, actor) => grant(admin, id, 'grant', action, actor),
      revoke: (id, action, actor) => grant(admin, id, 'revoke', action, actor),
      project,
    });
  }
  if (mode === 'equipment') {
    await grant(admin, 'north', 'grant', 'dashboards.read', 'installer');
    const openViewer = () => signIn(browser, origin, 'viewer');
    await qualifyEquipment({
      admin,
      post: (path, body) => post(admin, 'tenants/north/' + path, body),
      project,
      openViewer,
      revoke: () => grant(admin, 'north', 'revoke', 'metadata.read'),
    });
    await grant(admin, 'north', 'grant', 'metadata.read');
    await qualifyMonitor(openViewer, project, (kind) =>
      grant(admin, 'north', kind, 'telemetry.read'),
    );
    await admin.context().close();
    const authorPage = await signIn(browser, origin, 'installer');
    await post(authorPage, 'admin/actors', {
      provisioning_id: 'reviewer-setup',
      actor_id: 'reviewer',
      external_identity: { authority_id: authority, subject: 'reviewer' },
    });
    for (const action of [
      'metadata.read',
      'telemetry.read',
      'dashboards.read',
      'alerts.read',
    ])
      await grant(authorPage, 'north', 'grant', action, 'reviewer');
    for (const action of [
      'telemetry.read',
      'alerts.read',
      'alerts.manage',
      'alerts.acknowledge',
    ])
      await grant(authorPage, 'north', 'grant', action, 'installer');
    await grant(authorPage, 'north', 'grant', 'alerts.acknowledge');
    project('incident');
    return qualifyIncident(
      authorPage,
      openViewer,
      () => signIn(browser, origin, 'reviewer'),
      () => grant(authorPage, 'north', 'revoke', 'telemetry.read', 'reviewer'),
    );
  }
  if (mode === 'studio') {
    await grant(admin, 'north', 'grant', 'dashboards.read', 'installer');
    await grant(admin, 'north', 'grant', 'telemetry.read', 'installer');
    return qualifyStudio(
      admin,
      () => signIn(browser, origin, 'viewer'),
      (kind) => grant(admin, 'north', kind, 'dashboards.edit', 'installer'),
    );
  }
  await author(admin);
  const viewer = await signIn(browser, origin, 'viewer');
  const picker = viewer.getByLabel('Tenant', { exact: true });
  for (const id of ['north', 'south']) {
    await picker.selectOption(id);
    await expect(viewer.getByText(`Unit ${id}`)).toBeVisible();
    await expect(viewer.locator('tbody tr')).toHaveCount(1);
    if (id === 'north') await verifyDashboard(viewer);
  }
  await expect(viewer.getByRole('article')).toHaveCount(0);
  await viewer
    .getByRole('button', { name: 'Open traction for Unit south' })
    .click();
  await expect(viewer.getByText('No saved traction dashboard')).toBeVisible();
  await expect(viewer.getByText('Traction monitoring')).toHaveCount(0);
  await viewer.getByText('Back to equipment').click();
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
  await verifyDashboard(viewer);
  await grant(admin, 'north', 'revoke', 'telemetry.read');
  const forbidden = viewer.waitForResponse(
    (r) => new URL(r.url()).pathname.endsWith('/current') && r.status() === 403,
  );
  await viewer.getByText('Refresh dashboard').click();
  await forbidden;
  await expect(
    viewer.getByText('Access denied. Grants refreshed.'),
  ).toBeVisible();
  await expect(viewer.getByRole('article')).toHaveCount(0);
  await viewer.getByText('Refresh equipment').click();
  await viewer
    .getByRole('button', { name: 'Open traction for Unit north' })
    .click();
  await expect(viewer.getByText('Telemetry access required')).toBeVisible();
  await expect(viewer.getByText('Revision 2')).toBeVisible();
  await expect(viewer.getByRole('article')).toHaveCount(0);
  console.log(
    'Tenant separation, grants and removal of revoked readings verified.',
  );
  await grant(admin, 'north', 'grant', 'telemetry.read');
  await viewer.getByText('Refresh tenants').click();
  await verifyDashboard(viewer);
  console.log('Readings restored after permission refresh.');
  await expect(
    viewer.getByText('Session expired', { exact: true }),
  ).toBeVisible({ timeout: 26000 });
  await expect(viewer.getByText('Unit north', { exact: false })).toHaveCount(0);
  await expect(viewer.getByText('Traction monitoring')).toHaveCount(0);
  await expect(viewer.getByRole('article')).toHaveCount(0);
  expect(await status(viewer, 'auth/session')).toBe(401);
  console.log('Natural expiry confirmed by the server.');
  const fresh = await signIn(browser, origin, 'viewer');
  await fresh.getByLabel('Tenant', { exact: true }).selectOption('north');
  await verifyDashboard(fresh);
  await fresh.getByText('Sign out', { exact: true }).click();
  await expect(fresh.getByRole('link', { name: 'Sign in' })).toBeVisible();
  await expect(fresh.getByRole('article')).toHaveCount(0);
  expect(await status(fresh, 'auth/session')).toBe(401);
  console.log('Explicit logout and anonymous state verified.');
}
