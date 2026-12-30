import { expect, type Page, test } from '@playwright/test';
import { example, handover, motorTemplate } from '../../scenarios/equipment.ts';
import { matrix } from './matrix.ts';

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
  await page.route(saved + '/packages', (r) =>
    r.fulfill({ json: { generation: 0, digest: null, manifest: null } }),
  );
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

async function locomotive(page: Page, id: 'LOC-418' | 'LOC-420' | 'Overlap') {
  const model = example(id);
  const batches: Query[] = [];
  let reads = 0;
  let deny = false;
  let interrupted = false;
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
    if (path === 'dashboards/traction/packages') return route.fallback();
    if (path === 'dashboards/traction')
      return route.fulfill({ json: { ...doc, definition: motorTemplate } });
    if (deny) return route.fulfill({ status: 403 });
    if (path === 'telemetry/query') {
      if (interrupted) return route.fulfill({ status: 503 });
      const q = route.request().postDataJSON() as Query;
      batches.push(q);
      return route.fulfill({ json: equipmentFrame(q) });
    }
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
  return {
    batches,
    reads: () => reads,
    deny: () => {
      deny = true;
    },
    interrupt: () => {
      interrupted = true;
    },
  };
}

test('resolves installed motors at both sides of replacement, withholds mismatched readings and clears denial', async ({
  page,
}) => {
  const { batches, reads, deny } = await locomotive(page, 'LOC-420');
  const first = page.getByRole('region', { name: 'motor.1', exact: true });
  await expect(first).toContainText(
    'Replaced M-1 at 2026-01-15 12:00:00.000 UTC',
  );
  await expect(first).toContainText('M-new');
  await expect(first.locator('article').first()).toContainText('87');
  await expect(first.locator('article').last()).toContainText(
    'Reading outside verified attribution',
  );
  expect(reads()).toBe(12);
  await page.getByText('Check another time').click();
  await page.getByLabel('Effective time (UTC)').fill('2026-01-15T11:59:59.999');
  await page.getByRole('button', { name: 'Check time' }).click();
  await expect(first).toContainText('M-1');
  await expect(first).toContainText('until 2026-01-15 12:00:00.000 UTC');
  await expect(first).toContainText('Historical metadata only');
  await page.getByLabel('Effective time (UTC)').fill('2026-01-15T12:00');
  await page.getByRole('button', { name: 'Check time' }).click();
  await expect(first).toContainText('M-new');
  expect(reads()).toBe(12);
  if (process.env.CAPTURE)
    await page.screenshot({ path: process.env.CAPTURE + '/time.png' });
  await page.getByRole('button', { name: 'Start live' }).click();
  const view = page.getByRole('region', { name: 'Telemetry monitor' });
  await expect(view.getByText('Live', { exact: true })).toBeVisible();
  const diagram = view.getByRole('region', { name: 'Traction diagram' });
  const replacement = diagram.getByRole('button', { name: /motor.1 · M-new/ });
  await expect(replacement).toContainText('Withheld');
  await expect(replacement).not.toContainText('99');
  await expect(diagram.getByRole('button')).toHaveCount(6);
  if (process.env.CAPTURE)
    await diagram.screenshot({
      path: process.env.CAPTURE + '/diagram-light.png',
    });
  expect(batches[0]?.targets.length).toBe(12);
  await expect(view.locator('article').first()).toContainText(
    'Reading outside verified attribution',
  );
  await view.getByText('Pause', { exact: true }).click();
  await expect(view.getByText('Paused', { exact: true })).toBeVisible();
  await view.getByLabel('From (UTC)').fill('2026-01-15T11:59:59.998');
  await view.getByLabel('Until (UTC, exclusive)').fill('2026-01-15T12:00');
  await view.getByText('Apply range').click();
  await expect(view.locator('article').first()).toContainText('M-1');
  const previous = diagram.getByRole('button', { name: /motor.1 · M-1/ });
  await expect(replacement).toHaveCount(0);
  await previous.focus();
  await page.keyboard.press('Enter');
  const back = view.getByRole('button', { name: 'Back to diagram' });
  await expect(back).toBeFocused();
  await expect(view.getByRole('article')).toHaveCount(2);
  await expect(view.getByRole('article').last()).toContainText('M-1');
  await page.keyboard.press('Enter');
  await expect(previous).toBeFocused();
  await expect(view.getByRole('article')).toHaveCount(12);
  await expect(view.getByLabel('From (UTC)')).toHaveValue(
    '2026-01-15T11:59:59.998',
  );
  const profile = await diagram.locator('svg').boundingBox();
  if (!profile) throw Error('Missing locomotive');
  await page.mouse.click(
    profile.x + profile.width / 12,
    profile.y + (profile.height * 114) / 157,
  );
  await expect(back).toBeFocused();
  expect(batches.at(-1)?.targets[0]).toMatchObject({
    asset_id: 'M-1',
    binding: { end_ms: String(handover) },
  });
  await view
    .getByLabel('Until (UTC, exclusive)')
    .fill('2026-01-15T12:00:00.001');
  await view.getByText('Apply range').click();
  await expect(view.locator('article').first()).toContainText(
    'Window clipped at 2026-01-15 12:00:00.000 UTC',
  );
  await expect(view.locator('article').first()).toContainText('Replaced M-1');
  expect(batches.at(-1)?.targets[0]).toMatchObject({
    asset_id: 'M-new',
    binding: { start_ms: String(handover) },
  });
  expect(reads()).toBe(12);
  await expect(back).toHaveCount(0);
  await replacement.click();
  await expect(view.getByRole('article').last()).toContainText('M-new');
  deny();
  const count = batches.length;
  await view.getByText('Refresh readings').click();
  await expect(view).toHaveCount(0);
  expect(batches).toHaveLength(count);
  await expect(page.getByText(/Access denied/)).toBeVisible();
  await expect(first).toHaveCount(0);
});

test('traction diagram distinguishes absent positions, stale and invalid readings and clears on interruption', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const fixture = await locomotive(page, 'LOC-418');
  await page.getByRole('button', { name: 'Use dark theme' }).click();
  await page.getByRole('button', { name: 'Start live' }).click();
  const diagram = page.getByRole('region', { name: 'Traction diagram' });
  await expect(diagram.locator('button:enabled')).toHaveCount(4);
  await expect(diagram.getByRole('button', { name: /motor.5/ })).toBeDisabled();
  await expect(diagram.getByRole('button', { name: /motor.6/ })).toContainText(
    'Optional position absent',
  );
  const second = diagram.getByRole('button', { name: /motor.2 · M-2/ });
  await expect(second).toContainText('87 degC');
  await expect(second).toContainText('uncertain · stale');
  const third = diagram.getByRole('button', { name: /motor.3 · M-3/ });
  await expect(third).toContainText('Withheld');
  await expect(third).toContainText('invalid');
  await expect(third).not.toContainText('87');
  expect(await diagram.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(
    true,
  );
  if (process.env.CAPTURE)
    await diagram.screenshot({ path: process.env.CAPTURE + '/diagram.png' });
  await second.click();
  fixture.interrupt();
  await page.getByText('Refresh readings').click();
  await expect(page.getByText(/Connection interrupted/)).toBeVisible();
  await expect(diagram).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Back to diagram' }),
  ).toHaveCount(0);
});

test('traction diagram disables navigation for ambiguous installations', async ({
  page,
}) => {
  const fixture = await locomotive(page, 'Overlap');
  await page.getByRole('button', { name: 'Start live' }).click();
  const diagram = page.getByRole('region', { name: 'Traction diagram' });
  await expect(diagram.getByRole('button', { name: /motor.1/ })).toContainText(
    'Ambiguous position',
  );
  await expect(diagram.locator('button:enabled')).toHaveCount(0);
  expect(fixture.batches).toHaveLength(0);
});
const grouped = '**/telemetry/query';
type Query = {
  mode: {
    type: 'live' | 'window';
    start_at_ms: string;
    end_at_ms: string;
    columns: number;
  };
  targets: { asset_id: string; property_id: string; version: number }[];
};
function frameFor(q: Query, generation = '1') {
  const at = 1791277200000;
  const { mode } = q;
  const live = mode.type === 'live';
  const start = Number(mode.start_at_ms);
  const end = Number(mode.end_at_ms);
  const width = Math.ceil((end - start) / mode.columns);
  const change = snapshot().items[0]?.change;
  const value = '118.00000000000000001';
  const buckets: object[] = [];
  for (let left = start; left < end; left += width) {
    const right = Math.min(left + width, end);
    const match = left <= at && at < right;
    buckets.push({
      start_at_ms: String(left),
      end_at_ms: String(right),
      min: match ? value : null,
      max: match ? value : null,
      count: match ? 1 : 0,
      excluded: 0,
    });
  }
  const present = live || (start <= at && at < end);
  return {
    tenant_id: 'north',
    generation,
    revision: '4',
    evaluated_at_ms: '1791277206000',
    pending: false,
    series: q.targets.map((t) =>
      t.property_id === 'traction.voltage'
        ? {
            ...t,
            coverage: 'unavailable',
            kind: null,
            unit: null,
            samples: 0,
            filtered: 0,
            changes: [],
            buckets: [],
          }
        : {
            ...t,
            coverage: live ? 'current' : 'hot',
            kind: 'decimal',
            unit: '°C',
            samples: present ? 1 : 0,
            filtered: 0,
            changes: present ? [change] : [],
            buckets,
          },
    ),
  };
}
async function livePage(page: Page) {
  await page.route(current, (r) => r.fulfill({ json: snapshot() }));
  await setup(page);
  await page.route(saved, (r) =>
    r.fulfill({
      json: {
        ...doc,
        definition: { ...doc.definition, panels: [...panels, panels[0]] },
      },
    }),
  );
  await open(page);
  await page.getByRole('button', { name: 'Start live' }).click();
  return page.getByRole('region', { name: 'Telemetry monitor' });
}
test('one frame coordinates duplicates, pause, zoom and exact historical inspection', async ({
  page,
}) => {
  const reads: Query[] = [];
  await page.route(grouped, async (r) => {
    expect(r.request().method()).toBe('POST');
    expect(r.request().headers()['x-fleetiq-csrf']).toBe('1');
    const q = r.request().postDataJSON() as Query;
    expect(q.targets).toHaveLength(2);
    reads.push(q);
    await r.fulfill({ json: frameFor(q) });
  });
  const view = await livePage(page);
  await expect(view.getByText('Live', { exact: true })).toBeVisible();
  await expect(view.getByText('50 ms', { exact: true })).toHaveCount(2);
  await expect(view.getByText('Signal unavailable')).toBeVisible();
  await view.getByRole('button', { name: 'Pause' }).click();
  await expect(view.getByText('Paused', { exact: true })).toBeVisible();
  expect(reads.at(-1)?.mode.start_at_ms).toBe('1791276306001');
  await view.getByRole('button', { name: 'Zoom in' }).click();
  await expect(view.getByText('Paused', { exact: true })).toBeVisible();
  expect(reads.at(-1)?.mode.start_at_ms).toBe('1791276756001');
  if (process.env.CAPTURE)
    await page.screenshot({
      path: process.env.CAPTURE + '/monitor.png',
      fullPage: true,
    });
  await view
    .getByText(/Exact evidence/)
    .first()
    .click();
  await view.getByRole('button', { name: 'Inspect this millisecond' }).click();
  await expect(view.getByText('Paused', { exact: true })).toBeVisible();
  expect(reads.at(-1)?.mode.start_at_ms).toBe('1791277200000');
  expect(reads.at(-1)?.mode.end_at_ms).toBe('1791277200001');
  await view
    .getByText(/Range by interval/)
    .first()
    .click();
  await expect(
    view.getByText(/118.00000000000000001 – 118/).first(),
  ).toBeVisible();
  await view.getByLabel('From (UTC)').fill('2026-03-08T11:00');
  await view.getByLabel('Until (UTC, exclusive)').fill('2026-03-08T12:00');
  await view.getByText('Apply range').click();
  await expect(view.getByText('No readings in this range')).toHaveCount(2);
  await expect(view.getByText(/118\.000/)).toHaveCount(0);
  await view.getByText('Resume live').click();
  await expect(view.getByText('Live', { exact: true })).toBeVisible();
  await expect(view.locator('.measurement')).toHaveCount(2);
  expect(page.url()).not.toContain('loco');
  await page.setViewportSize({ width: 375, height: 810 });
  await view.getByText('Pause', { exact: true }).click();
  await expect(view.getByText('Paused', { exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await view.getByText('Exit monitor').click();
  await expect(view).toHaveCount(0);
  await expect(page.getByText('Start live')).toBeVisible();
});
test('retries interruptions, replaces generations, clears denied and late evidence', async ({
  page,
}) => {
  let step = 0;
  let release = () => {};
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(grouped, async (r) => {
    const q = r.request().postDataJSON() as Query;
    const call = ++step;
    if (call === 1) return r.fulfill({ status: 429 });
    if (call === 3) {
      await waiting;
      return r.fulfill({ json: frameFor(q, '99') });
    }
    if (call === 5) return r.fulfill({ status: 403 });
    await r.fulfill({ json: frameFor(q, call === 2 ? '1' : '2') });
  });
  const view = await livePage(page);
  await expect(view.getByText(/Capacity limited/)).toBeVisible();
  await view.getByText('Retry', { exact: true }).click();
  await expect(view.getByText(/Generation 1/)).toBeVisible();
  await expect.poll(() => step).toBe(3);
  await view.getByText('Pause', { exact: true }).click();
  await expect(
    view.getByText(/Generation 2.*Projection restarted/),
  ).toBeVisible();
  release();
  await view.getByText('Refresh readings').click();
  await expect(
    page.getByText('Access denied. Grants refreshed.'),
  ).toBeVisible();
  await expect(view).toHaveCount(0);
  await expect(page.getByText(/118\.000/)).toHaveCount(0);
});

function equipmentFrame(q: Query) {
  const frame = frameFor(q);
  const live = q.mode.type === 'live';
  const start = Number(q.mode.start_at_ms);
  const end = Number(q.mode.end_at_ms);
  const width = Math.ceil((end - start) / q.mode.columns);
  const series = q.targets.map(({ asset_id, property_id, version }) => {
    const temperature = property_id === 'motor.temperature';
    const unit = temperature ? 'degC' : 'volt';
    const present = live && temperature;
    const buckets: object[] = [];
    for (let left = start; left < end; left += width)
      buckets.push({
        start_at_ms: String(left),
        end_at_ms: String(Math.min(end, left + width)),
        min: null,
        max: null,
        count: 0,
        excluded: 0,
      });
    return {
      asset_id,
      property_id,
      version,
      kind: 'integer',
      unit,
      coverage: live ? 'current' : 'hot',
      samples: present ? 1 : 0,
      filtered: 0,
      buckets,
      changes: present
        ? [
            {
              ...snapshot(property_id, version).items[0]?.change,
              asset_id,
              binding_id: asset_id + '-' + property_id,
              source_unit: unit,
              value: {
                kind: 'integer',
                value: asset_id === 'M-new' ? '99' : '87',
              },
              quality:
                asset_id === 'M-2'
                  ? 'uncertain'
                  : asset_id === 'M-3'
                    ? 'invalid'
                    : 'good',
              event_at_ms:
                asset_id === 'M-2' || asset_id === 'M-new'
                  ? String(handover - 1)
                  : '1791277200000',
            },
          ]
        : [],
    };
  });
  return { ...frame, series };
}

const catalogueViews = [
  { type: 'time_series' },
  { type: 'gauge', min: -20, warning: 80, critical: 110, max: 150 },
  { type: 'table' },
  { type: 'timeline' },
  { type: 'status' },
  { type: 'value' },
];
function catalogueDoc(alerts = false) {
  return {
    ...doc,
    definition: {
      schema_version: 4,
      views: catalogueViews,
      instructions: '<img src=x> Check receipt time',
      alerts,
      layout: {
        schema_version: 2,
        title: 'Traction monitoring',
        panels: catalogueViews.map((v) => ({
          ...panels[0],
          label: v.type,
          width: v.type === 'time_series' ? 'wide' : 'standard',
        })),
      },
    },
  };
}
test('catalogue renders safe text, exact evidence, shared cursor and accessible bands', async ({
  page,
}) => {
  await setup(page);
  await page.route(saved, (r) => r.fulfill({ json: catalogueDoc() }));
  await page.route(grouped, (r) =>
    r.fulfill({ json: frameFor(r.request().postDataJSON()) }),
  );
  await open(page);
  await expect(page.getByText('<img src=x> Check receipt time')).toBeVisible();
  await expect(page.locator('.instructions img')).toHaveCount(0);
  await expect(page.getByText('Critical', { exact: true })).toBeVisible();
  await expect(page.getByRole('table')).toContainText('118.00000000000000001');
  await expect(page.getByText(/✓ good/)).toBeVisible();
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('slider', { name: 'Review time' }).press('ArrowLeft');
  await expect(
    page.getByRole('img', { name: /Temperature range|Signal range/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(page.getByText('Paused', { exact: true })).toBeVisible();
  if (process.env.CAPTURE)
    await page.screenshot({
      path: process.env.CAPTURE + '/catalogue.png',
      fullPage: true,
    });
  await page
    .getByRole('button', { name: 'Use dark theme', exact: true })
    .click();
  await page.setViewportSize({ width: 378, height: 800 });
  await expect
    .poll(() => page.evaluate(() => document.body.scrollWidth))
    .toBeLessThanOrEqual(378);
});

test('table pages preserve equal timestamps and a decimal just below the critical band', async ({
  page,
}) => {
  await setup(page);
  await page.route(saved, (r) => r.fulfill({ json: catalogueDoc() }));
  await page.route(grouped, (r) => {
    const q = r.request().postDataJSON() as Query;
    const frame = frameFor(q);
    if (q.mode.type === 'live') return r.fulfill({ json: frame });
    const changes = Array.from({ length: 5 }, (_, i) => ({
      ...snapshot().items[0]?.change,
      interpretation: 'v1.abcdef' + i,
      value: {
        kind: 'decimal',
        value: i === 0 ? '109.99999999999999999999' : String(109 - i),
      },
    }));
    const series = frame.series.map((s) => ({
      ...s,
      samples: 5,
      changes,
      buckets: s.buckets.map((b) =>
        'count' in b && b.count
          ? { ...b, count: 5, min: '105', max: '109.99999999999999999999' }
          : b,
      ),
    }));
    return r.fulfill({ json: { ...frame, series } });
  });
  await open(page);
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByText('Warning', { exact: true })).toBeVisible();
  const table = page
    .locator('article')
    .filter({ has: page.getByRole('table') });
  await expect(table.getByRole('row')).toHaveCount(5);
  await table.getByRole('button', { name: 'Older' }).press('Enter');
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table.getByRole('table')).toContainText('105 °C');
});

const firing = {
  rule_id: 'hot',
  rule_revision: 2,
  scope_asset_id: 'loco 41',
  target_asset_id: 'motor',
  version: '9007199254740993',
  phase: 'firing',
  selected: true,
  candidate_since_ms: null,
  last_event_at_ms: '1000',
  latest_transition: {
    version: '9007199254740993',
    phase: 'firing',
    event_at_ms: '999',
    recorded_at_ms: '1000',
    activation_generation: 1,
    evidence: {
      scope_asset_id: 'loco 41',
      evaluation_id: 'evaluation',
      output_index: 0,
    },
  },
};
const rule = {
  kind: 'numeric-threshold-v1',
  calculator: 'heat',
  version: '1',
  scope: 'loco 41',
  target: 'motor',
  output_property: 'temperature',
  output_version: 1,
  output_index: 0,
  comparison: 'gt',
  threshold: '110',
  threshold_unit: '°C',
  hold_ms: 0,
  resolution: 'resolve_on_false',
  resolve_after_ms: 0,
};
async function alertsPage(page: Page, ack: boolean) {
  await setup(page, [
    ...grants,
    'alerts.read',
    ...(ack ? ['alerts.acknowledge'] : []),
  ]);
  await page.route(saved, (r) => r.fulfill({ json: catalogueDoc(true) }));
  await page.route(grouped, (r) =>
    r.fulfill({ json: frameFor(r.request().postDataJSON()) }),
  );
  await page.route('**/alerts?*', (r) =>
    r.fulfill({
      json: {
        alerts: [firing],
        next_after: r.request().url().includes('after=') ? null : 'v1.ab',
      },
    }),
  );
  await page.route('**/alerts/hot/revisions/2', (r) =>
    r.fulfill({ json: { alert: firing, definition: rule } }),
  );
  await open(page);
  await page.getByRole('button', { name: 'Next alerts' }).click();
  await page.getByRole('button', { name: 'Review hot' }).click();
  await expect(page.getByText('Evaluation · evaluation')).toBeVisible();
}
test('alert read alone cannot acknowledge', async ({ page }) => {
  await alertsPage(page, false);
  await expect(page.getByRole('button', { name: 'Acknowledge' })).toHaveCount(
    0,
  );
});
for (const status of [200, 409, 403])
  test(
    'alert acknowledgement pins lifecycle version on ' + status,
    async ({ page }) => {
      let calls = 0;
      await page.route('**/alerts/hot/revisions/2/acknowledgement', (r) => {
        calls++;
        expect(r.request().method()).toBe('PUT');
        expect(r.request().headers()['x-fleetiq-csrf']).toBe('1');
        expect(r.request().postDataJSON()).toEqual({
          expected_version: firing.version,
        });
        return r.fulfill({
          status,
          json: {
            version: firing.version,
            actor_id: 'viewer',
            recorded_at_ms: '2000',
          },
        });
      });
      await alertsPage(page, true);
      expect(calls).toBe(0);
      await page.getByRole('button', { name: 'Acknowledge' }).press('Enter');
      await expect(
        page
          .getByText(
            status === 200
              ? /Acknowledged by viewer/
              : status === 409
                ? /Alert changed/
                : /Access denied/,
          )
          .first(),
      ).toBeVisible();
      expect(calls).toBe(1);
      await expect(
        page.getByRole('button', { name: 'Acknowledge' }),
      ).toHaveCount(0);
    },
  );
test('exact interpretation review preserves the paused window and withholds inconsistent or missing evidence', async ({
  page,
}) => {
  await page.route(grouped, (r) =>
    r.fulfill({ json: frameFor(r.request().postDataJSON()) }),
  );
  let tries = 0;
  await page.route('**/interpretations/v1.abcdef', (r) => {
    tries++;
    return r.fulfill(
      tries === 3
        ? { status: 404 }
        : {
            json: {
              ...snapshot().items[0]?.change,
              ...(tries === 2 ? { binding_id: 'other' } : {}),
            },
          },
    );
  });
  const view = await livePage(page);
  await view.getByRole('button', { name: 'Pause' }).click();
  await view
    .getByText(/Exact evidence/)
    .first()
    .click();
  for (let i = 0; i < 3; i++) {
    await view
      .getByRole('button', { name: 'Review interpretation' })
      .first()
      .click();
    await expect(
      view
        .getByText(i === 0 ? /Verified interpretation/ : /Evidence unavailable/)
        .first(),
    ).toBeVisible();
    await view.getByRole('button', { name: 'Back to readings' }).click();
    await expect(view.getByText('Paused', { exact: true })).toBeVisible();
  }
});

test('alert queue permission is independent of telemetry and discards late details', async ({
  page,
}) => {
  await setup(page, ['metadata.read', 'dashboards.read', 'alerts.read']);
  await page.route(saved, (r) => r.fulfill({ json: catalogueDoc(true) }));
  let queries = 0;
  await page.route(grouped, (r) => {
    queries++;
    return r.fulfill({ status: 403 });
  });
  await page.route('**/alerts?*', (r) =>
    r.fulfill({ json: { alerts: [firing], next_after: null } }),
  );
  let release!: () => void;
  const hold = new Promise<void>((r) => {
    release = r;
  });
  await page.route('**/alerts/hot/revisions/2', async (r) => {
    await hold;
    await r.fulfill({ json: { alert: firing, definition: rule } });
  });
  await open(page);
  const sent = page.waitForRequest('**/alerts/hot/revisions/2');
  await page.getByRole('button', { name: 'Review hot' }).click();
  await sent;
  await page.getByText('Back to equipment').click();
  release();
  await expect(
    page.getByRole('button', { name: 'Open traction for Unit 41' }),
  ).toBeVisible();
  await expect(page.getByText(/Evaluation ·/)).toHaveCount(0);
  expect(queries).toBe(0);
});

test('share a paused selection, reopen exact revision under fresh grants and reject a denied selection', async ({
  page,
}) => {
  const reads: Query[] = [];
  await setup(page);
  await page.route(saved, (r) => r.fulfill({ json: catalogueDoc() }));
  await page.route(grouped, (r) => {
    const q = r.request().postDataJSON();
    reads.push(q);
    return r.fulfill({ json: frameFor(q) });
  });
  await open(page);
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('slider').press('ArrowLeft');
  await page.getByRole('button', { name: 'Focus panel' }).nth(1).click();
  await page.getByRole('button', { name: 'Share investigation' }).click();
  const link = await page.getByLabel('Investigation link').inputValue();
  expect(page.url()).not.toContain('#');
  expect(decodeURIComponent(link)).not.toMatch(
    /118\.0|viewer|specialist|v1.abcdef/,
  );
  const paused = reads.at(-1)?.mode;
  let latest = 0;
  reads.length = 0;
  await page.route('**/auth/session', (r) =>
    r.fulfill({
      json: { actor_id: 'second', expires_at_ms: Date.now() + 90000 },
    }),
  );
  await page.route('**/assets/loco%2041', (r) =>
    r.fulfill({
      json: {
        tenant_id: 'north',
        id: 'loco 41',
        asset_type: { id: 'vehicle', version: 1 },
        name: 'Unit 41',
        external_identifiers: [],
      },
    }),
  );
  await page.route(saved, (r) => {
    latest++;
    return r.fulfill({ json: { ...doc, revision: 5 } });
  });
  await page.route('**/traction/revisions/4', (r) =>
    r.fulfill({ json: catalogueDoc() }),
  );
  await page.goto('about:blank');
  await page.goto(link);
  await expect(page.getByText('second', { exact: true })).toBeVisible();
  await expect(page.getByText('Paused', { exact: true })).toBeVisible();
  expect(reads.map((q) => q.mode)).toEqual([paused]);
  expect(latest).toBe(0);
  await expect(page.locator('article.focused h3')).toHaveText('gauge');
  await expect(page.getByRole('slider')).toHaveValue('1791277205999');
  await page.getByRole('button', { name: 'Resume live' }).click();
  await expect(page.getByText('Live', { exact: true })).toBeVisible();
  await page.route('**/me/tenants?*', (r) =>
    r.fulfill({ json: { tenants: [], next_after: null } }),
  );
  await page.goto('about:blank');
  await page.goto(link);
  await expect(page.getByText(/Investigation unavailable/)).toBeVisible();
  await expect(page.locator('.measurement')).toHaveCount(0);
});

test('untrusted links reject malformed or wrong revisions and cancel a late read on exit', async ({
  page,
}) => {
  await setup(page);
  const fragment =
    '#investigation=' +
    encodeURIComponent(
      JSON.stringify([1, 'north', 'loco 41', 4, 100, 200, 300, null, null]),
    );
  let queries = 0;
  await page.route(grouped, (r) => {
    queries++;
    return r.fulfill({ status: 403 });
  });
  await page.route('**/assets/loco%2041', (r) =>
    r.fulfill({
      json: {
        tenant_id: 'north',
        id: 'loco 41',
        asset_type: { id: 'vehicle', version: 1 },
        name: 'Unit 41',
        external_identifiers: [],
      },
    }),
  );
  await page.route('**/traction/revisions/4', (r) =>
    r.fulfill({ json: { ...doc, revision: 5 } }),
  );
  await page.goto('/#investigation=bad');
  await expect(page.getByText(/Investigation unavailable/)).toBeVisible();
  await page.goto('/' + fragment);
  await expect(page.getByText(/Investigation unavailable/)).toBeVisible();
  let finish!: () => void;
  const wait = new Promise<void>((r) => {
    finish = r;
  });
  await page.route('**/traction/revisions/4', async (r) => {
    await wait;
    await r.fulfill({ json: doc });
  });
  const request = page.waitForRequest('**/traction/revisions/4');
  await page.goto('/' + fragment);
  await request;
  await page.getByText('Back to equipment').click();
  finish();
  await expect(page.getByLabel('Tenant', { exact: true })).toBeVisible();
  await expect(page.getByText('Shared investigation')).toHaveCount(0);
  expect(queries).toBe(0);
});

const active = {
  generation: 7,
  digest: 'a'.repeat(64),
  manifest: {
    format: 1,
    dashboard_id: 'traction',
    revision: 8,
    publisher: 'rail',
    definition: { ...motorTemplate, title: 'Installed drive' },
  },
};
test('assignment lookup fails closed, retirement does not restore a draft and only generation zero permits fallback', async ({
  page,
}) => {
  await setup(page, grants.slice(0, 2));
  let reads = 0;
  await page.route(saved, (r) => {
    reads++;
    return r.fulfill({ json: doc });
  });
  let step = 0;
  await page.route(saved + '/packages', (r) => {
    if (r.request().postDataJSON().action === 'layout')
      return r.fulfill({ json: blank('customer') });
    expect(r.request().postDataJSON()).toEqual({
      action: 'resolve',
      asset_id: 'loco 41',
      generation: 0,
    });
    step++;
    if (step === 1) return r.fulfill({ status: 500 });
    if (step === 2) return r.fulfill({ json: { ...active, manifest: null } });
    if (step === 3) return r.fulfill({ json: active });
    if (step === 4)
      return r.fulfill({
        json: { generation: 8, manifest: null, digest: null },
      });
    return r.fulfill({ json: { generation: 0, manifest: null, digest: null } });
  });
  await open(page);
  const refresh = page.getByRole('button', { name: 'Refresh dashboard' });
  for (const message of [
    /Assignment unavailable/,
    /Assignment unavailable/,
    /rail · Assignment 7/,
    /Dashboard retired/,
  ]) {
    await expect(page.getByText(message)).toBeVisible();
    expect(reads).toBe(0);
    await refresh.click();
  }
  await expect(page.getByText('Traction monitoring')).toBeVisible();
  expect(reads).toBe(1);
});

test('shared assignment links request the exact earlier generation and reject substitutions', async ({
  page,
}) => {
  await setup(page);
  const link =
    '/#investigation=' +
    encodeURIComponent(
      JSON.stringify([
        2,
        'north',
        'loco 41',
        8,
        1000,
        2000,
        1999,
        null,
        null,
        7,
      ]),
    );
  await page.route('**/assets/loco%2041', (r) =>
    r.fulfill({
      json: {
        tenant_id: 'north',
        id: 'loco 41',
        asset_type: { id: 'vehicle', version: 1 },
        name: 'Unit 41',
      },
    }),
  );
  let exact = true;
  await page.route(saved + '/packages', (r) => {
    expect(r.request().postDataJSON().generation).toBe(7);
    return r.fulfill({ json: exact ? active : { ...active, generation: 8 } });
  });
  await page.goto(link);
  await expect(
    page.getByRole('heading', { name: /Installed drive/ }),
  ).toBeVisible();
  exact = false;
  await page.goto(link);
  await expect(
    page.getByRole('heading', { name: /Installed drive/ }),
  ).toHaveCount(0);
  await expect(page.getByText(/unavailable/i).first()).toBeVisible();
});

test.describe('reading preferences', () => {
  test.use({ timezoneId: 'America/New_York' });
  test('keeps canonical evidence and requests while switching presentation', async ({
    page,
  }) => {
    const reads: string[] = [];
    await page.route(current, (r) => {
      reads.push(r.request().url());
      return r.fulfill({ json: snapshot() });
    });
    await setup(page);
    await open(page);
    const card = page.locator('article').first();
    await expect(card).toContainText('118.00000000000000001');
    const before = [...reads];
    await page.getByText('Display', { exact: true }).press('Enter');
    await page.getByLabel('Temperature unit').selectOption('°F');
    await page.getByLabel('Reading time zone').selectOption('local');
    await expect(card).toContainText('≈244.40');
    await expect(card).toContainText('°F');
    await expect(card).toContainText('118.00000000000000001 °C');
    await expect(card).toContainText('05:00:00.000 GMT-04:00 America/New_York');
    await expect(card).toContainText('2026-10-06 09:00:00.000 UTC');
    await expect(card).toContainText('good');
    await page.getByLabel('Temperature unit').selectOption('source');
    await expect(card).not.toContainText('°F');
    expect(reads).toEqual(before);
  });
});

matrix(
  'Workspace',
  async (page) => {
    await setup(page);
    await page.route(saved, (r) =>
      r.fulfill({
        json: {
          ...doc,
          definition: {
            ...doc.definition,
            panels: Array.from({ length: 20 }, (_, i) => ({
              ...panels[0],
              label: 'Winding ' + (i + 1),
            })),
          },
        },
      }),
    );
    await page.route(current, (r) => r.fulfill({ json: snapshot() }));
  },
  async (page) => {
    await open(page);
    const cards = page.locator('article');
    await expect(cards).toHaveCount(20);
    await expect(
      cards.filter({ hasText: '118.00000000000000001' }),
    ).toHaveCount(20);
    await cards.last().scrollIntoViewIfNeeded();
    await expect(cards.last()).toBeInViewport();
  },
);

const blank = (layer: string) => ({
  layer,
  generation: 0,
  digest: null,
  manifest: null,
  edits: [],
  revision: 0,
});
test('assigned equipment keeps personal widths separate and rejects stale saves', async ({
  page,
}) => {
  await setup(page, [
    'metadata.read',
    'dashboards.read',
    'dashboards.assign',
    'dashboards.personalize',
  ]);
  const heads = new Map<string, unknown>();
  let conflict = false;
  await page.route(saved + '/packages', (r) => {
    const cmd = r.request().postDataJSON();
    if (cmd.action === 'resolve') return r.fulfill({ json: active });
    if (cmd.action === 'save_layout') {
      expect(cmd.digest).toBe(active.digest);
      expect(cmd.generation).toBe(active.generation);
      expect(cmd.actor_id).toBeUndefined();
      if (conflict) return r.fulfill({ status: 409 });
      heads.set(cmd.layer, {
        ...active,
        layer: cmd.layer,
        edits: cmd.edits,
        revision: cmd.revision + 1,
      });
    }
    return r.fulfill({ json: heads.get(cmd.layer) ?? blank(cmd.layer) });
  });
  await open(page);
  const show = (label: string) =>
    page.getByText(label, { exact: true }).press('Enter');
  await show('Customer layout');
  const name = page.getByLabel('Customer label 1', { exact: true });
  await name.fill('Bearing A');
  await page
    .getByRole('combobox', { name: 'Customer width 1', exact: true })
    .selectOption('wide');
  await page.getByRole('button', { name: 'Save customer layout' }).click();
  await expect(page.getByText('Customer revision 1')).toBeVisible();
  await show('My layout');
  const width = page.getByRole('combobox', { name: 'My width 1', exact: true });
  await width.selectOption('standard');
  await page.getByRole('button', { name: 'Save my layout' }).press('Enter');
  await expect(page.getByText('Personal revision 1')).toBeVisible();
  await show('My layout');
  await expect(width).toHaveValue('standard');
  await expect(
    page.getByText('Bearing A', { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Reset my layout' }).click();
  await expect(page.getByText('Personal revision 2')).toBeVisible();
  await show('Customer layout');
  await expect(name).toHaveValue('Bearing A');
  conflict = true;
  await name.fill('Shared edit');
  await page.getByRole('button', { name: 'Save customer layout' }).click();
  await expect(page.getByText(/changed elsewhere/)).toBeVisible();
  await expect(name).toHaveValue('Shared edit');
});

test('upgrade requires a choice and restores an earlier layer as a new revision', async ({
  page,
}) => {
  await setup(page, ['metadata.read', 'dashboards.read', 'dashboards.assign']);
  const old = {
    ...active,
    generation: 6,
    digest: 'c'.repeat(64),
    manifest: {
      ...active.manifest,
      revision: 7,
      definition: {
        ...motorTemplate,
        panels: motorTemplate.panels.map((p) => ({ ...p, label: 'Prior' })),
      },
    },
  };
  const history = [
    {
      ...old,
      revision: 1,
      layer: 'customer',
      edits: [{ panel: 1, field: 'width', value: 'wide' }],
    },
    {
      ...old,
      revision: 2,
      layer: 'customer',
      edits: [{ panel: 1, field: 'label', value: 'Customer winding' }],
    },
  ];
  await page.route(saved + '/packages', (r) => {
    const cmd = r.request().postDataJSON();
    if (cmd.action === 'resolve') return r.fulfill({ json: active });
    if (cmd.action === 'save_layout') {
      expect(cmd.revision).toBe(history.length);
      expect(cmd.digest).toBe(active.digest);
      history.push({
        ...active,
        revision: cmd.revision + 1,
        layer: 'customer',
        edits: cmd.edits,
      });
      return r.fulfill({ json: history.at(-1) });
    }
    return r.fulfill({
      json: cmd.revision ? history[cmd.revision - 1] : history.at(-1),
    });
  });
  await open(page);
  const show = () => page.getByText('Customer layout', { exact: true }).click();
  await show();
  const save = page.getByRole('button', { name: 'Save customer layout' });
  await expect(save).toBeDisabled();
  await page.getByRole('button', { name: 'Keep Customer winding' }).click();
  await save.click();
  await expect(page.getByText('Customer revision 3')).toBeVisible();
  expect(history.at(-1)?.edits[0]?.value).toBe('Customer winding');
  await show();
  await page.getByLabel('Earlier customer revision').fill('1');
  await page.getByRole('button', { name: 'Preview revision' }).click();
  await expect(
    page.getByText('Restoring revision 1 as a new revision.'),
  ).toBeVisible();
  await save.click();
  await expect(page.getByText('Customer revision 4')).toBeVisible();
  expect(history.at(-1)?.edits).toEqual(history[0]?.edits);
});
