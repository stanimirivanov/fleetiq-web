import { expect, type Page, test } from '@playwright/test';
import { example, motorTemplate } from '../../scenarios/equipment.ts';

const current = '**/properties/*/versions/*/current';
const saved = '**/dashboards/traction';
const grants = ['metadata.read', 'dashboards.read', 'telemetry.read'];
const panels = [
  {
    label: 'Winding temperature',
    property_id: 'traction.temperature',
    version: 2,
  },
  { label: 'Line voltage', property_id: 'traction.voltage', version: 1 },
];
const doc = {
  dashboard_id: 'traction',
  revision: 4,
  actor_id: 'specialist',
  recorded_at_ms: 1791277200000,
  definition: { schema_version: 1, title: 'Traction monitoring', panels },
};
function snapshot(property_id = 'traction.temperature', version = 2) {
  return {
    generation: '1',
    revision: '4',
    processed_count: '2',
    pending: false,
    evaluated_at_ms: '1791277206000',
    stale_after_ms: 30000,
    items: [
      {
        freshness: 'fresh',
        change: {
          tenant_id: 'north',
          asset_id: 'loco 41',
          property_id,
          property_version: version,
          event_at_ms: '1791277200000',
          event_time_basis: 'device_recorded',
          source_unit: '°C',
          quality: 'good',
          value: { kind: 'decimal', value: '118.00000000000000001' },
          binding_id: 'drive',
          binding_revision: '1',
          interpretation: 'v1.abcdef',
          first_resolution_effective_at_ms: '1791277200000',
          first_resolution_known_at_ms: '1791277200100',
          source: {
            message_id: 'm',
            protocol_package_id: 'pack',
            protocol_package_version: '1',
            device_asset_id: 'logger',
            endpoint_id: 'can',
            signal_id: 'winding',
            output_index: 0,
            device_recorded_at_ms: '1791277200000',
            received_at_ms: '1791277200050',
          },
        },
      },
    ],
  };
}
async function setup(page: Page, actions = grants) {
  await page.route('**/auth/session', (r) =>
    r.fulfill({
      json: { actor_id: 'viewer', expires_at_ms: Date.now() + 90000 },
    }),
  );
  await page.route('**/me/tenants?*', (r) =>
    r.fulfill({
      json: {
        tenants: ['north', 'south'].map((tenant_id) => ({
          tenant_id,
          actions,
        })),
        next_after: null,
      },
    }),
  );
  await page.route('**/tenants/*/assets?*', (r) => {
    const tenant_id = r.request().url().includes('/north/') ? 'north' : 'south';
    return r.fulfill({
      json: {
        assets: [
          {
            tenant_id,
            id: 'loco 41',
            name: tenant_id === 'north' ? 'Unit 41' : 'Unit 52',
            asset_type: { id: 'vehicle', version: 1 },
          },
        ],
        next_after: null,
      },
    });
  });
  await page.route(saved, (r) => r.fulfill({ json: doc }));
  await page.goto('/');
  await page.getByLabel('Tenant', { exact: true }).selectOption('north');
}
const open = (page: Page) =>
  page
    .getByRole('button', { name: 'Open traction for Unit 41' })
    .press('Enter');
test('opens the saved revision in panel order and preserves precise values', async ({
  page,
}) => {
  const reads: string[] = [];
  await page.route(current, (r) => {
    const path = new URL(r.request().url()).pathname;
    reads.push(path);
    if (path.includes('voltage'))
      return r.fulfill({ json: { ...snapshot(), pending: true, items: [] } });
    return r.fulfill({ json: snapshot() });
  });
  await setup(page);
  await open(page);
  await expect(
    page.getByRole('heading', { name: doc.definition.title }),
  ).toBeVisible();
  await expect(page.getByText('Revision 4', { exact: true })).toBeVisible();
  const cards = page.locator('article');
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText('Winding temperature');
  await expect(cards.first()).toContainText('118.00000000000000001');
  await expect(cards.first()).toContainText('°C');
  await expect(cards.first()).toContainText('2026-10-06 09:00:00.000 UTC');
  await expect(cards.nth(1)).toContainText('Pending');
  expect(reads.sort()).toEqual(
    ['temperature/versions/2', 'voltage/versions/1'].map(
      (id) =>
        '/api/v1/tenants/north/assets/loco%2041/properties/traction.' +
        id +
        '/current',
    ),
  );
  if (process.env.CAPTURE)
    await page.screenshot({
      path: process.env.CAPTURE + '/traction.png',
      fullPage: true,
    });
  await page.getByRole('button', { name: 'Back to equipment' }).click();
  await expect(page.getByText('Unit 41', { exact: true })).toBeVisible();
});
test('edit and telemetry rights cannot read a dashboard', async ({ page }) => {
  await setup(page, [
    'metadata.read',
    'telemetry.read',
    'dashboards.edit',
    'dashboards.create',
  ]);
  await expect(page.getByText('Unit 41')).toBeVisible();
  await expect(page.getByRole('button', { name: /Open traction/ })).toHaveCount(
    0,
  );
});
test('reading a definition never implies telemetry access', async ({
  page,
}) => {
  let attempts = 0;
  await page.route(current, (r) => {
    attempts++;
    return r.fulfill({ json: snapshot() });
  });
  await setup(page, ['metadata.read', 'dashboards.read']);
  await open(page);
  await expect(page.getByText('Telemetry access required')).toBeVisible();
  expect(attempts).toBe(0);
});
test('withholds invalid data and rejects wrong property identity and ambiguous readings', async ({
  page,
}) => {
  await setup(page);
  let step = 0;
  const reply = snapshot();
  const item = reply.items[0];
  if (!item) throw Error('Missing fixture');
  await page.route(current, (r) => {
    const bad = { ...item, change: { ...item.change, quality: 'invalid' } };
    const items = [
      [bad],
      [{ ...item, change: { ...item.change, tenant_id: 'other' } }],
      [item, item],
    ][step];
    return r.fulfill({ json: { ...reply, items } });
  });
  await open(page);
  await expect(page.getByText('Withheld')).toBeVisible();
  await expect(page.locator('article').first()).toContainText('invalid');
  for (step = 1; step <= 2; step++) {
    await page.getByText('Refresh dashboard').click();
    await expect(page.getByText('Incompatible reading')).toHaveCount(2);
    await expect(page.locator('body')).not.toContainText('118.000');
  }
});
test('discard late reads when switching tenants', async ({ page }) => {
  await setup(page);
  let release = () => {};
  const wait = new Promise<void>((r) => {
    release = r;
  });
  await page.route(current, async (r) => {
    await wait;
    await r.fulfill({ json: snapshot() });
  });
  await open(page);
  await expect(page.getByText('Loading reading…')).toHaveCount(2);
  await page.getByLabel('Tenant', { exact: true }).selectOption('south');
  await expect(page.getByText('Unit 52')).toBeVisible();
  release();
  await expect(page.locator('article')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('Traction monitoring');
});
test('missing and incompatible definitions can be retried, denial clears all cards', async ({
  page,
}) => {
  await setup(page);
  let step = 0;
  await page.route(saved, (r) =>
    r.fulfill(
      [
        { status: 404 },
        { json: { ...doc, definition: { ...doc.definition, script: 'x' } } },
        { status: 500 },
        { json: doc },
      ][step] ?? { status: 500 },
    ),
  );
  await page.route(current, (r) => r.fulfill({ status: 403 }));
  await open(page);
  for (const label of [
    'No saved traction dashboard',
    'Incompatible dashboard response',
    'Dashboard unavailable',
  ]) {
    await expect(page.getByText(label)).toBeVisible();
    step++;
    await page.getByText('Refresh dashboard').click();
  }
  await expect(
    page.getByText('Access denied. Grants refreshed.'),
  ).toBeVisible();
  await expect(page.locator('article')).toHaveCount(0);
});
test('a session lost during a dashboard read clears equipment and definitions', async ({
  page,
}) => {
  await setup(page);
  await page.route(current, (r) => r.fulfill({ status: 401 }));
  await open(page);
  await expect(
    page.getByRole('heading', { name: 'Session expired' }),
  ).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Unit 41');
});
test('one snapshot per distinct binding, stale values and empty coverage are explicit', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await setup(page);
  await page.getByRole('button', { name: 'Use dark theme' }).click();
  const first = panels[0];
  if (!first) throw Error('Missing panel');
  await page.route(saved, (r) =>
    r.fulfill({
      json: {
        ...doc,
        definition: {
          ...doc.definition,
          panels: [...panels, { ...first, label: 'Reference' }],
        },
      },
    }),
  );
  let hits = 0;
  await page.route(current, (r) => {
    hits++;
    if (r.request().url().includes('voltage'))
      return r.fulfill({ json: { ...snapshot(), items: [] } });
    const body = snapshot();
    const item = body.items[0];
    if (!item) throw Error('Missing reading');
    item.freshness = 'stale';
    item.change.quality = 'uncertain';
    body.evaluated_at_ms = '1791277245000';
    return r.fulfill({ json: body });
  });
  await open(page);
  await expect(page.getByText('stale', { exact: true })).toHaveCount(2);
  await expect(page.getByText('uncertain', { exact: true })).toHaveCount(2);
  await expect(page.getByText('No current reading')).toBeVisible();
  expect(hits).toBe(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    1024,
  );
  if (process.env.CAPTURE)
    await page.screenshot({
      path: process.env.CAPTURE + '/dark.png',
      fullPage: true,
    });
});

test('saved widths preserve reading order and collapse on a narrow display', async ({
  page,
}) => {
  await setup(page);
  const items = [...panels, { ...panels[0], label: 'Total' }].map((p, i) => ({
    ...p,
    width: i === 2 ? 'wide' : 'standard',
  }));
  await page.route(saved, (r) =>
    r.fulfill({
      json: {
        ...doc,
        definition: { ...doc.definition, schema_version: 2, panels: items },
      },
    }),
  );
  await page.route(current, (r) =>
    r.fulfill({ json: { ...snapshot(), items: [] } }),
  );
  await open(page);
  const cards = page.getByRole('article');
  await expect(cards).toHaveCount(3);
  await expect(cards.locator('h3')).toHaveText([
    'Winding temperature',
    'Line voltage',
    'Total',
  ]);
  const positions = () =>
    cards.evaluateAll((nodes) =>
      nodes.map((node) => node.getBoundingClientRect().toJSON()),
    );
  const [a, b, c] = await positions();
  expect(a.top).toBe(b.top);
  expect(c.top).toBeGreaterThan(a.top);
  expect(c.width).toBeGreaterThan(a.width * 1.9);
  await page.setViewportSize({ width: 540, height: 900 });
  const [x, y, z] = await positions();
  expect(y.top).toBeGreaterThan(x.top);
  expect(z.top).toBeGreaterThan(y.top);
  expect(x.width).toBe(z.width);
});

test('rejects mixed widths before requesting any telemetry', async ({
  page,
}) => {
  await setup(page);
  let reads = 0;
  await page.route(current, (r) => {
    reads++;
    return r.fulfill({ json: snapshot() });
  });
  await page.route(saved, (r) =>
    r.fulfill({
      json: {
        ...doc,
        definition: {
          ...doc.definition,
          schema_version: 2,
          panels: [{ ...panels[0], width: 'wide' }, panels[1]],
        },
      },
    }),
  );
  await open(page);
  await expect(page.getByText('Incompatible dashboard response')).toBeVisible();
  expect(reads).toBe(0);
});

test('resolves installed motors at both sides of replacement, withholds mismatched readings and clears denial', async ({
  page,
}) => {
  const model = example('LOC-420');
  let reads = 0;
  let deny = false;
  await setup(page);
  await page.route('**/tenants/north/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.split('/north/')[1] + url.search;
    if (path.startsWith('assets?'))
      return route.fulfill({
        json: {
          assets: [{ ...model.asset, name: 'Unit 41', tenant_id: 'north' }],
          next_after: null,
        },
      });
    if (path === 'dashboards/traction')
      return route.fulfill({ json: { ...doc, definition: motorTemplate } });
    if (deny) return route.fulfill({ status: 403 });
    if (path.endsWith('/current')) {
      reads++;
      const [, id, , property] = path.split('/');
      const data = snapshot(property, 1);
      const change = data.items[0]?.change;
      if (change)
        Object.assign(change, {
          asset_id: id,
          binding_id: id + '-' + property,
          source_unit: 'degC',
          value: { kind: 'integer', value: '87' },
        });
      return route.fulfill({ json: data });
    }
    const response = await model.read(
      'tenants/synthetic/' + path,
      new AbortController().signal,
    );
    return route.fulfill({
      status: response?.code ?? 500,
      contentType: 'application/json',
      body: JSON.stringify(response?.value).replaceAll(
        '"synthetic"',
        '"north"',
      ),
    });
  });
  await page.getByLabel('Tenant', { exact: true }).selectOption('south');
  await page.getByLabel('Tenant', { exact: true }).selectOption('north');
  await open(page);
  const first = page.getByRole('region', { name: 'motor.1', exact: true });
  await expect(first).toContainText(
    'Replaced M-1 at 2026-01-15 12:00:00.000 UTC',
  );
  await expect(first).toContainText('M-new');
  await expect(first.locator('article').first()).toContainText('87');
  await expect(first.locator('article').last()).toContainText(
    'Reading outside verified attribution',
  );
  expect(reads).toBe(12);
  await page.getByText('Check another time').click();
  await page.getByLabel('Effective time (UTC)').fill('2026-01-15T11:59:59.999');
  await page.getByRole('button', { name: 'Check time' }).click();
  await expect(first).toContainText('M-1');
  await expect(first).toContainText('until 2026-01-15 12:00:00.000 UTC');
  await expect(first).toContainText('Historical metadata only');
  await page.getByLabel('Effective time (UTC)').fill('2026-01-15T12:00');
  await page.getByRole('button', { name: 'Check time' }).click();
  await expect(first).toContainText('M-new');
  expect(reads).toBe(12);
  if (process.env.CAPTURE)
    await page.screenshot({ path: process.env.CAPTURE + '/time.png' });
  deny = true;
  await page.getByRole('button', { name: 'Use current time' }).click();
  await expect(page.getByText(/Access denied/)).toBeVisible();
  await expect(first).toHaveCount(0);
});
