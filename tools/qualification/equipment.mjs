import { expect } from '@playwright/test';

const tenant = (page) => page.getByLabel('Tenant', { exact: true });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const report = (page) =>
  page.getByRole('region', { name: 'Equipment compatibility' });
const first = (page) =>
  page.getByRole('region', { name: 'motor.1', exact: true });
const boundary = Date.UTC(2026, 0, 15, 12);
const type = (id) => ({ id, version: 1 });

export async function provision(
  post,
  device = 'engine-north',
  numbers = [417, 418, 419, 420, 423],
) {
  const signals = [type('motor.temperature'), type('electrical.voltage')];
  await post('asset-types', {
    ...type('motor'),
    name: 'Motor',
    supported_properties: signals,
  });
  for (let i = 1; i <= 6; i++)
    await post('relationship-types', {
      ...type('motor.' + i),
      name: 'Position ' + i,
    });
  async function asset(id, kind) {
    await post('assets', {
      id,
      name: id,
      asset_type: type(kind),
      external_identifiers: [],
    });
  }
  for (const number of numbers) {
    const root = 'LOC-' + number;
    await asset(root, 'locomotive');
    async function install(position, suffix, interval) {
      const id = 'M-' + number + '-' + suffix;
      await asset(id, 'motor');
      await post('relationships/installation-' + id + '/revisions/1', {
        relationship_type: type('motor.' + position),
        source_asset_id: root,
        target_asset_id: id,
        effective_interval: interval,
      });
      for (const property of signals) {
        if (
          number === 419 &&
          position === 2 &&
          property.id === 'electrical.voltage'
        )
          continue;
        const signal_id = id + '-' + property.id;
        await post('signal-bindings/' + signal_id + '/revisions/1', {
          source: {
            device_asset_id: device,
            endpoint_id: 'can-primary',
            signal_id,
          },
          target: { asset_id: id, property },
          effective_interval: { start_ms: 0 },
        });
      }
    }
    for (let i = 1; i <= (number === 418 ? 4 : 6); i++) {
      await install(i, i, {
        start_ms: 0,
        end_ms: number === 420 && i === 1 ? boundary : null,
      });
    }
    if (number === 420) await install(1, 'new', { start_ms: boundary });
    if (number === 423) await install(1, 'other', { start_ms: 0 });
  }
}

export async function author(admin) {
  let telemetry = 0;
  admin.on('request', (req) => {
    if (
      req.url().endsWith('/current') ||
      req.url().endsWith('/telemetry/query')
    )
      telemetry++;
  });
  await admin.reload();
  await tenant(admin).selectOption('north');
  await admin.getByRole('link', { name: 'Open Studio' }).click();
  await tenant(admin).selectOption('north');
  await button(admin, 'Design traction for LOC-417').click();
  await button(admin, 'Use motor template').click();
  await admin.getByLabel('Panel 1 label').fill('Motor winding');
  await button(admin, 'Preview').click();
  await button(admin, 'Check LOC-417').click();
  await expect(
    report(admin).getByText('Compatible', { exact: true }),
  ).toBeVisible();
  await expect(first(admin)).toContainText('Telemetry access required');
  const [reply] = await Promise.all([
    admin.waitForResponse(
      (r) =>
        r.request().method() === 'PUT' &&
        r.url().endsWith('/dashboards/traction/revisions/1'),
    ),
    button(admin, 'Save revision 1').click(),
  ]);
  expect(reply.status()).toBe(200);
  expect(reply.request().postDataJSON().schema_version).toBe(3);
  await expect(admin.getByText('Saved revision 1.')).toBeVisible();
  await button(admin, 'Reload latest').click();
  await expect(admin.getByLabel('Panel 1 label')).toHaveValue('Motor winding');
  await expect(admin.getByLabel('Position 6 ID')).toHaveValue('motor.6');
  expect(telemetry).toBe(0);
  console.log(
    'Saved and reopened a six-position draft without telemetry access.',
  );
}

export async function qualifyEquipment({
  admin,
  post,
  project,
  openViewer,
  revoke,
}) {
  await provision(post);
  project('equipment');

  console.log(
    'Provisioned five locomotive configurations, thirty motors and synthetic readings.',
  );
  await author(admin);
  const viewer = await openViewer();
  let current = 0;
  viewer.on('request', (req) => {
    if (req.url().endsWith('/current')) current++;
  });
  await tenant(viewer).selectOption('north');
  async function show(id, expected = 'Compatible') {
    await button(viewer, 'Open traction for LOC-' + id).click();
    await expect(
      report(viewer).getByText(expected, { exact: true }),
    ).toBeVisible();
    await expect(viewer.getByText('Revision 1', { exact: true })).toBeVisible();
  }
  const back = () => viewer.getByText('Back to equipment').click();
  await show(417);
  await expect(viewer.getByRole('article')).toHaveCount(12);
  await expect(
    first(viewer).getByText('Motor winding', { exact: true }),
  ).toBeVisible();
  await expect(first(viewer).locator('.measurement strong')).toHaveText('87');
  await back();
  await show(418);
  await expect(viewer.getByRole('article')).toHaveCount(8);
  await expect(viewer.getByText('Optional position absent')).toHaveCount(2);
  await back();
  await show(419);
  await expect(viewer.getByText('Optional sensor absent')).toHaveCount(1);
  await back();
  console.log(
    'Independent viewer resolved six and four positions and the missing optional sensor.',
  );
  const raw = viewer.waitForResponse((r) =>
    r
      .url()
      .endsWith('/M-420-new/properties/motor.temperature/versions/1/current'),
  );
  await show(420);
  const observation = await (await raw).json();
  expect(observation.items[0].change).toMatchObject({
    asset_id: 'M-420-new',
    event_at_ms: '1100',
    value: { kind: 'integer', value: '99' },
  });
  await expect(first(viewer)).toContainText(
    'Replaced M-420-1 at 2026-01-15 12:00:00.000 UTC',
  );
  await expect(first(viewer)).toContainText(
    'Reading outside verified attribution',
  );
  await expect(first(viewer).locator('.measurement')).toHaveCount(0);
  const count = current;
  await viewer.getByText('Check another time').click();
  async function inspect(at, known) {
    await viewer.getByLabel('Effective time (UTC)').fill(at);
    if (known) await viewer.getByLabel('Known at (UTC)').fill(known);
    await button(viewer, 'Check time').click();
  }
  await inspect('2026-01-15T11:59:59.999');
  await expect(first(viewer)).toContainText(
    'until 2026-01-15 12:00:00.000 UTC',
  );
  await expect(first(viewer)).not.toContainText('M-420-new');
  await inspect('2026-01-15T12:00');
  await expect(first(viewer)).toContainText('M-420-new');
  await expect(first(viewer)).toContainText('Historical metadata only');
  await inspect('2026-01-15T12:00', '1970-01-01T00:00');
  await expect(first(viewer)).toContainText('Required position absent');
  await back();
  await show(423, 'Incompatible');
  await expect(first(viewer)).toContainText('Ambiguous position');
  expect(current).toBe(count);
  console.log(
    'Verified the replacement millisecond, recorded cutoff, withheld old reading and overlap without additional telemetry.',
  );
  await back();
  await show(417);
  await revoke();
  // Assignment resolution now rechecks metadata before any draft or asset lookup.
  let fallback = false;
  viewer.on('request', (req) => {
    if (
      req.url().endsWith('/assets/LOC-417') ||
      req.url().endsWith('/dashboards/traction')
    )
      fallback = true;
  });
  const denial = viewer.waitForResponse(
    (r) =>
      r.url().endsWith('/dashboards/traction/packages') &&
      r.request().postDataJSON().action === 'resolve',
  );
  await button(viewer, 'Refresh dashboard').click();
  expect((await denial).status()).toBe(403);
  await expect(viewer.getByText(/Access denied/)).toBeVisible();
  await expect(report(viewer)).toHaveCount(0);
  expect(fallback).toBe(false);
  await expect(viewer.locator('.measurement')).toHaveCount(0);
  console.log('Revoking metadata access cleared compatibility and readings.');
}
