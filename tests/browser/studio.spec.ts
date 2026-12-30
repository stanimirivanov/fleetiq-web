import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { matrix } from './matrix.ts';

test.use({ baseURL: 'http://127.0.0.1:45263' });
const all = [
  'metadata.read',
  'dashboards.read',
  'dashboards.create',
  'dashboards.edit',
  'telemetry.read',
];
const first = {
  label: 'Supply voltage',
  property_id: 'electrical.voltage',
  version: 1,
  width: 'standard',
};
const second = {
  label: 'Motor temperature',
  property_id: 'motor.temperature',
  version: 2,
  width: 'standard',
};
const initial = {
  schema_version: 2,
  title: 'Traction monitoring',
  panels: [first, second],
};
function saved(definition: unknown = initial, revision = 1) {
  return {
    dashboard_id: 'traction',
    revision,
    recorded_at_ms: 1791277200000,
    actor_id: 'specialist',
    definition,
  };
}
const path = '**/tenants/north/dashboards/traction';
const write = path + '/revisions/*';
const current = '**/properties/*/versions/*/current';
async function open(page: Page, actions = all) {
  await page.route('**/auth/session', (r) =>
    r.fulfill({
      json: { actor_id: 'specialist', expires_at_ms: Date.now() + 90000 },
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
    const tenant_id = r.request().url().includes('north') ? 'north' : 'south';
    return r.fulfill({
      json: {
        assets: [
          {
            tenant_id,
            id: 'loco-417',
            name: 'Unit ' + tenant_id,
            asset_type: { id: 'vehicle', version: 1 },
          },
        ],
        next_after: null,
      },
    });
  });
  await page.route('**/asset-types/vehicle/versions/1', (r) =>
    r.fulfill({
      json: {
        id: 'vehicle',
        version: 1,
        name: 'Locomotive',
        supported_properties: [first, second].map((p) => ({
          id: p.property_id,
          version: p.version,
        })),
      },
    }),
  );
  await page.route('**/properties/*/versions/*', (r) => {
    const p = r.request().url().includes('voltage') ? first : second;
    return r.fulfill({
      json: {
        id: p.property_id,
        version: p.version,
        name: p.label,
        value_kind: 'integer',
        canonical_unit: p === first ? 'volt' : 'degC',
      },
    });
  });
  await page.goto('/studio/');
  await page
    .getByLabel('Tenant', { exact: true })
    .selectOption('north', { timeout: 4500 });
  await page
    .getByRole('button', { name: 'Design traction for Unit north' })
    .click();
}
test('create an ordered draft, preview both widths, save and reopen the same definition', async ({
  page,
}) => {
  let stored: ReturnType<typeof saved> | undefined;
  await page.route(path, (r) =>
    r.fulfill(stored ? { json: stored } : { status: 404 }),
  );
  await page.route(write, (r) => {
    const req = r.request();
    expect(req.method()).toBe('PUT');
    expect(req.headers()['x-fleetiq-csrf']).toBe('1');
    expect(req.url()).toMatch(/revisions\/1$/);
    stored = saved(req.postDataJSON());
    return r.fulfill({ json: { revision: 1 } });
  });
  await page.route(current, (r) => r.fulfill({ status: 404 }));
  await open(page);
  await page.getByRole('button', { name: 'Add Supply voltage' }).click();
  await page
    .getByRole('button', { name: 'Add Motor temperature' })
    .press('Enter');
  await page
    .getByRole('button', { name: 'Move panel 2 earlier' })
    .press('Enter');
  await page.getByLabel('Panel 1 label').fill('Motor A');
  await page.getByLabel('Panel 1 width').selectOption('wide');
  await page.getByLabel('Dashboard title').fill('North traction');
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.locator('article h3')).toHaveText([
    'Motor A',
    'Supply voltage',
  ]);
  await expect(page.getByText('Property unavailable')).toHaveCount(2);
  await page.getByRole('button', { name: 'Narrow' }).click();
  await page.getByRole('button', { name: 'Wide', exact: true }).click();
  await page.getByRole('button', { name: 'Edit layout' }).click();
  await page.getByRole('button', { name: 'Save revision 1' }).click();
  await expect(
    page.getByText('Saved revision 1.', { exact: true }),
  ).toBeVisible();
  expect(stored?.definition).toEqual({
    schema_version: 2,
    title: 'North traction',
    panels: [{ ...second, label: 'Motor A', width: 'wide' }, first],
  });
  await page.getByText('Back to equipment').click();
  await page
    .getByRole('button', { name: 'Design traction for Unit north' })
    .click();
  await expect(page.getByLabel('Panel 1 width')).toHaveValue('wide');
  await expect(page.getByLabel('Dashboard title')).toHaveValue(
    'North traction',
  );
});

test('keyboard and drag controls, rebinding, validation and the panel limit', async ({
  page,
}) => {
  await page.route(path, (r) => r.fulfill({ json: saved() }));
  await open(page);
  await page.setViewportSize({ width: 1366, height: 920 });
  const label = page.getByLabel('Panel 1 label');
  const submit = page.getByRole('button', { name: 'Save revision 2' });
  await expect(submit).toBeDisabled();
  await page
    .getByRole('button', { name: 'Configure Panel 1' })
    .dragTo(page.getByRole('region', { name: 'Panel 2', exact: true }), {
      steps: 8,
    });
  await expect(label).toHaveValue(second.label);
  await page
    .getByLabel('Panel 1 signal')
    .selectOption({ label: 'electrical.voltage · v1' });
  await expect(page.getByLabel('Panel 1 signal')).toHaveValue('0');
  await label.fill(' ');
  await expect(submit).toBeDisabled();
  await expect(page.getByText(/Check panel labels/)).toBeVisible();
  await label.fill('Independent copy');
  await page.getByText('Duplicate', { exact: true }).first().press('Enter');
  await expect(page.getByLabel('Panel 2 label')).toHaveValue(
    'Independent copy',
  );
  await page.getByText('Remove', { exact: true }).first().press('Enter');
  await expect(page.getByLabel('Panel 2 label')).toHaveValue(first.label);
  await page.getByLabel('Filter by signal ID').fill('voltage');
  await expect(
    page.getByRole('button', { name: 'Add Motor temperature' }),
  ).toHaveCount(0);
  for (let i = 2; i < 20; i++)
    await page.getByText('Duplicate', { exact: true }).first().press('Enter');
  await expect(
    page.getByRole('button', { name: 'Add Supply voltage' }),
  ).toBeDisabled();
  await expect(
    page.getByText('Duplicate', { exact: true }).first(),
  ).toBeDisabled();
  await expect(submit).toBeEnabled();
});

test('legacy saves require an edit and uncertain replies retry only the same successor', async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route(path, (r) =>
    r.fulfill({
      json: saved(
        {
          ...initial,
          schema_version: 1,
          panels: initial.panels.map(({ label, property_id, version }) => ({
            label,
            property_id,
            version,
          })),
        },
        7,
      ),
    }),
  );
  await page.route(write, (r) => {
    expect(r.request().url()).toMatch(/revisions\/8$/);
    requests.push(r.request().postData() ?? '');
    return r.fulfill({ json: { revision: requests.length === 1 ? 9 : 8 } });
  });
  await open(page, ['dashboards.read', 'metadata.read', 'dashboards.edit']);
  const button = page.getByRole('button', { name: 'Save revision 8' });
  await expect(button).toBeDisabled();
  await page.getByLabel('Dashboard title').fill('Revised');
  await button.click();
  await expect(page.getByLabel('Dashboard title')).toBeDisabled();
  await page.getByRole('button', { name: 'Retry save' }).click();
  await expect(page.getByText('Saved revision 8.')).toBeVisible();
  expect(requests).toHaveLength(2);
  expect(requests[0]).toBe(requests[1]);
  expect(JSON.parse(requests[0] ?? '')).toEqual({
    ...initial,
    title: 'Revised',
  });
});

test('concurrent revision never silently overwrites or drops a draft', async ({
  page,
}) => {
  let count = 0;
  await page.route(path, (r) =>
    r.fulfill({
      json: count ? saved({ ...initial, title: 'Other author' }, 2) : saved(),
    }),
  );
  await page.route(write, (r) => {
    count++;
    return r.fulfill({ status: 409 });
  });
  await open(page);
  const title = page.getByLabel('Dashboard title');
  await title.fill('My local draft');
  await page.getByText('Save revision 2').click();
  await expect(page.getByText(/Another revision/)).toBeVisible();
  await expect(title).toHaveValue('My local draft');
  await expect(page.getByText('Save revision 2')).toBeDisabled();
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('button', { name: 'Reload latest' }).click();
  await expect(title).toHaveValue('My local draft');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Reload latest' }).click();
  await expect(title).toHaveValue('Other author');
  expect(count).toBe(1);
});

test('create rights without edit and telemetry access cannot revise or request telemetry', async ({
  page,
}) => {
  let reads = 0;
  await page.route(current, (r) => {
    reads++;
    return r.fulfill({ status: 403 });
  });
  await page.route(path, (r) => r.fulfill({ json: saved() }));
  await open(page, ['metadata.read', 'dashboards.read', 'dashboards.create']);
  await expect(page.getByText('Telemetry access required')).toHaveCount(2);
  await expect(page.getByText(/Read-only/)).toBeVisible();
  await expect(page.getByText(/Save revision/)).toHaveCount(0);
  expect(reads).toBe(0);
});

for (const status of [401, 403])
  test('failed save clears the draft on ' + status, async ({ page }) => {
    await page.route(path, (r) => r.fulfill({ json: saved() }));
    await page.route(write, (r) => r.fulfill({ status }));
    await open(page);
    await page.getByLabel('Dashboard title').fill('Private draft');
    await page.getByText('Save revision 2').click();
    await expect(
      page.getByText(
        status === 403 ? 'Access denied. Grants refreshed.' : 'Session expired',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(page.getByLabel('Dashboard title')).toHaveCount(0);
    await expect(page.getByText('Supply voltage')).toHaveCount(0);
  });

test('a late save response cannot reopen a draft after a tenant change', async ({
  page,
}) => {
  let release = () => {};
  const pending = new Promise<void>((r) => {
    release = r;
  });
  await page.route(path, (r) => r.fulfill({ json: saved() }));
  await page.route(write, async (r) => {
    await pending;
    await r.fulfill({ json: { revision: 2 } });
  });
  await open(page);
  await page.getByLabel('Dashboard title').fill('Private draft');
  await page.getByText('Save revision 2').click();
  await expect(page.getByText('Saving…')).toBeVisible();
  await page.getByLabel('Tenant', { exact: true }).selectOption('south');
  release();
  await expect(page.getByText('Unit south')).toBeVisible();
  await expect(page.getByLabel('Dashboard title')).toHaveCount(0);
  await expect(page.getByText('Saved revision 2.')).toHaveCount(0);
});

test('Studio adapts to narrow displays and a dark theme', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(path, (r) => r.fulfill({ json: saved() }));
  await open(page);
  await expect(
    page.getByRole('button', { name: 'Add Supply voltage' }),
  ).toBeEnabled();
  for (const width of [1440, 1024, 768, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    if (process.env.CAPTURE)
      await page.screenshot({
        path: process.env.CAPTURE + '/studio' + width + '.png',
        fullPage: true,
      });
  }
  await page.setViewportSize({ width: 1366, height: 840 });
  await page.getByRole('button', { name: 'Use dark theme' }).click();
  if (process.env.CAPTURE)
    await page.screenshot({
      path: process.env.CAPTURE + '/darkstudio.png',
      fullPage: true,
    });
  expect(errors).toEqual([]);
});

test('invalid saved data cannot become a fresh draft and missing create access blocks writes', async ({
  page,
}) => {
  let empty = false;
  await page.route(path, (r) =>
    r.fulfill(
      empty ? { status: 404 } : { json: { ...saved(), dashboard_id: 'other' } },
    ),
  );
  await open(page, ['dashboards.read', 'metadata.read', 'dashboards.edit']);
  await expect(page.getByText('Could not open the saved draft.')).toBeVisible();
  empty = true;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText(/Creation access is required/)).toBeVisible();
  await expect(page.getByLabel('Dashboard title')).toHaveCount(0);
});

test('preview denial removes both the unsaved draft and the editor', async ({
  page,
}) => {
  await page.route(path, (r) => r.fulfill({ json: saved() }));
  await page.route(current, (r) => r.fulfill({ status: 403 }));
  await open(page);
  await page.getByLabel('Dashboard title').fill('Sensitive title');
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(
    page.getByText('Access denied. Grants refreshed.'),
  ).toBeVisible();
  await expect(page.getByText('Sensitive title')).toHaveCount(0);
  await expect(page.getByRole('article')).toHaveCount(0);
});

test('author, validate synthetic equipment and reopen a portable template without telemetry', async ({
  page,
}) => {
  let stored: ReturnType<typeof saved> | undefined;
  let reads = 0;
  await page.route(path, (r) =>
    r.fulfill(stored ? { json: stored } : { status: 404 }),
  );
  await page.route(write, (r) => {
    stored = saved(r.request().postDataJSON());
    return r.fulfill({ json: { revision: 1 } });
  });
  await page.route(current, (r) => {
    reads++;
    return r.fulfill({ status: 403 });
  });
  await open(
    page,
    all.filter((a) => a !== 'telemetry.read'),
  );
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true });
  await button('Use motor template').click({ timeout: 2000 });
  await page.getByLabel('Position 2 ID').fill('motor.1');
  await expect(button('Save revision 1')).toBeDisabled();
  await page.getByLabel('Position 2 ID').fill('motor.2');
  await page.getByLabel('Panel 2 unit').fill('mV');
  await button('Preview').click();
  await expect(page.getByText('Kind or unit mismatch').first()).toBeVisible();
  await button('Edit layout').click();
  await page.getByLabel('Panel 2 unit').fill('volt');
  await page.getByLabel('Panel 1 label').fill('Windings');
  await button('Preview').click();
  await expect(page.getByText('Six motors · Compatible')).toBeVisible();
  await button('Four motors · Compatible').click();
  await expect(page.getByRole('article')).toHaveCount(8);
  await button('Missing sensor · Compatible').click();
  await expect(page.getByText('Optional sensor absent')).toBeVisible();
  await button('Replacement · Compatible').click();
  await expect(page.getByText(/Replaced M-1 at/)).toBeVisible();
  await button('Overlap · Incompatible').click();
  await expect(page.getByText('Ambiguous position')).toBeVisible();
  if (process.env.CAPTURE)
    await page.screenshot({ path: process.env.CAPTURE + '/preview.png' });
  await button('Save revision 1').click();
  await expect(page.getByText('Saved revision 1.')).toBeVisible();
  expect(stored?.definition).toMatchObject({
    schema_version: 3,
    component_type: { id: 'motor', version: 1 },
    roles: Array.from({ length: 6 }, (_, i) => ({
      id: 'motor.' + (i + 1),
      version: 1,
      required: i < 4,
    })),
    panels: [
      { label: 'Windings', kind: 'integer', unit: 'degC', required: true },
      { unit: 'volt', required: false },
    ],
  });
  await button('Reload latest').click();
  await expect(page.getByLabel('Panel 1 label')).toHaveValue('Windings');
  await expect(page.getByLabel('Position 6 ID')).toHaveValue('motor.6');
  await expect(button('Save revision 2')).toBeDisabled();
  if (process.env.CAPTURE)
    await page.screenshot({ path: process.env.CAPTURE + '/author.png' });
  await page.setViewportSize({ width: 360, height: 800 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  expect(reads).toBe(0);
});

test('convert a layout explicitly and discard the editor on a real preview denial', async ({
  page,
}) => {
  await page.route(path, (r) => r.fulfill({ json: saved() }));
  await open(page);
  await page.getByRole('button', { name: 'Repeat over components' }).click();
  await expect(page.getByLabel('Panel 2 label')).toHaveValue(second.label);
  await expect(
    page.getByRole('button', { name: 'Preview', exact: true }),
  ).toBeDisabled();
  await page.getByLabel('Panel 2 kind').selectOption('integer');
  await page.getByLabel('Panel 2 unit').fill('degC');
  await page.getByLabel('Root type ID').fill('locomotive');
  await page.route('**/assets/loco-417', (r) => r.fulfill({ status: 403 }));
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await page.getByRole('button', { name: 'Check Unit north' }).click();
  await expect(page.getByText(/Access denied/)).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Dashboard preview' }),
  ).toHaveCount(0);
});

test('manage position order, sensor requirements and layout conversion without leaking template fields', async ({
  page,
}) => {
  await page.route(path, (r) => r.fulfill({ status: 404 }));
  await open(page);
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true });
  await button('Use motor template').click();
  await button('Position 2 earlier').click();
  await expect(page.getByLabel('Position 1 ID')).toHaveValue('motor.2');
  await button('Remove Position 2').click();
  await button('Add position').click();
  await page.getByLabel('Position 6 ID').fill('motor.7');
  await button('Add sensor').click();
  await page.getByLabel('Panel 3 property ID').fill('motor.torque');
  await page.getByLabel('Panel 3 kind').selectOption('decimal');
  await page.getByLabel('Panel 3 presence').selectOption('optional');
  await expect(button('Save revision 1')).toBeEnabled();
  page.once('dialog', (d) => d.accept());
  await button('Return to asset layout').click();
  await expect(page.getByLabel('Position 1 ID')).toHaveCount(0);
  await expect(button('Save revision 1')).toBeEnabled();
});

test('catalogue settings follow reordered signals and survive save and reopen', async ({
  page,
}) => {
  let stored: ReturnType<typeof saved> | undefined;
  await page.route(path, (r) =>
    r.fulfill(stored ? { json: stored } : { status: 404 }),
  );
  await page.route(write, (r) => {
    stored = saved(r.request().postDataJSON());
    return r.fulfill({ json: { revision: 1 } });
  });
  await open(page);
  await page.getByRole('button', { name: 'Add Motor temperature' }).click();
  await page.getByLabel('Panel 1 view').selectOption('gauge');
  await page.getByLabel('Panel 1 warning').fill('98');
  await expect(
    page.getByRole('button', { name: 'Save revision 1' }),
  ).toBeDisabled();
  await page.getByLabel('Panel 1 warning').fill('75');
  await page.getByLabel('Instructions').fill('<img src=x> Check oil');
  await page.getByLabel('Include alert list').check();
  await page.getByRole('button', { name: 'Add Supply voltage' }).click();
  await page.getByRole('button', { name: 'Move panel 1 later' }).press('Enter');
  await page.getByRole('button', { name: 'Save revision 1' }).click();
  await expect(
    page.getByText('Saved revision 1.', { exact: true }),
  ).toBeVisible();
  expect(stored?.definition).toMatchObject({
    schema_version: 4,
    alerts: true,
    views: [{ type: 'value' }, { type: 'gauge', warning: 75 }],
  });
  await page.getByText('Back to equipment').click();
  await page
    .getByRole('button', { name: 'Design traction for Unit north' })
    .click();
  await expect(page.getByLabel('Panel 2 warning')).toHaveValue('75');
  await expect(page.getByLabel('Include alert list')).toBeChecked();
});

const portable = {
  schema_version: 3,
  title: 'Motor supply',
  root_type: { id: 'vehicle', version: 1 },
  component_type: { id: 'motor', version: 2 },
  roles: [{ id: 'motor.1', version: 1, required: true }],
  panels: [{ ...first, kind: 'integer', unit: 'volt', required: true }],
};
const manifest = {
  format: 1,
  dashboard_id: 'traction',
  publisher: 'rail',
  revision: 2,
  definition: portable,
};
const file = JSON.stringify(manifest);
const digest = createHash('sha256').update(file).digest('hex');
const status = {
  revision: 2,
  author: 'builder',
  created_at_ms: 1791277200000,
  reviewer: null,
  reviewed_at_ms: null,
  note: null,
  publisher: null,
  digest: null,
  published_by: null,
  published_at_ms: null,
};
const approved = {
  ...status,
  reviewer: 'specialist',
  reviewed_at_ms: 1791277201000,
  note: 'Updated limits',
  publisher: 'rail',
  digest,
};
const published = {
  ...approved,
  published_by: 'builder',
  published_at_ms: 1791277202000,
};

test('review a saved template and distribute the exact published bytes without telemetry', async ({
  page,
}) => {
  await page.route(path, (r) => r.fulfill({ json: saved(portable, 2) }));
  let conflict = true;
  await page.route(path + '/packages', (r) => {
    const req = r.request();
    expect(req.method()).toBe('POST');
    expect(req.headers()['x-fleetiq-csrf']).toBe('1');
    const cmd = req.postDataJSON();
    expect(cmd.revision).toBe(2);
    if (cmd.action === 'review') {
      expect(cmd).toEqual({
        action: 'review',
        revision: 2,
        publisher: 'rail',
        note: 'Updated limits',
      });
      return r.fulfill({ json: approved });
    }
    if (cmd.action === 'publish') {
      expect(cmd.digest).toBe(digest);
      if (conflict) {
        conflict = false;
        return r.fulfill({ status: 409 });
      }
      return r.fulfill({ json: published });
    }
    if (cmd.action === 'export')
      return r.fulfill({ json: { file, digest, publisher: 'rail' } });
    return r.fulfill({ json: conflict ? status : approved });
  });
  await open(page, [
    'metadata.read',
    'dashboards.read',
    'dashboards.review',
    'dashboards.publish',
    'dashboards.distribute',
  ]);
  await page.getByText('Review and publish', { exact: true }).click();
  await expect(page.getByText('By builder', { exact: false })).toBeVisible();
  await expect(
    page.getByText('motor.1 v1 · required', { exact: false }),
  ).toBeVisible();
  await page.getByLabel('Public publisher').fill('rail');
  await page.getByLabel('Change note').fill('Updated limits');
  const review = page.getByRole('button', { name: 'Approve revision' });
  await expect(review).toBeDisabled();
  await page.getByLabel(/I verified the template/).check();
  await review.click();
  const publish = page.getByRole('button', { name: 'Publish revision' });
  await publish.click();
  await expect(page.getByText(/Review or release conflict/)).toBeVisible();
  await page.getByRole('button', { name: 'Refresh evidence' }).click();
  await publish.click();
  if (process.env.CAPTURE)
    await page
      .locator('.package')
      .filter({ hasText: 'Review and publish' })
      .screenshot({ path: process.env.CAPTURE + '/release.png' });
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export package' }).click();
  expect(await readFile(await (await event).path(), 'utf8')).toBe(file);
  await expect(page.getByText(digest, { exact: true })).toBeVisible();
});

test('release evidence cannot outlive a draft change', async ({ page }) => {
  await page.route(path, (r) => r.fulfill({ json: saved(portable, 2) }));
  await page.route(path + '/packages', (r) => r.fulfill({ json: published }));
  await open(page, [...all, 'dashboards.distribute']);
  await page.getByText('Review and publish', { exact: true }).click();
  await expect(page.getByText(digest)).toBeVisible();
  await page.getByLabel('Dashboard title').fill('New name');
  await expect(page.getByText(digest)).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Export package' }),
  ).toHaveCount(0);
});

test('block altered exports and clear evidence on revoked distribution access', async ({
  page,
}) => {
  await page.route(path, (r) => r.fulfill({ json: saved(portable, 2) }));
  let deny = false;
  await page.route(path + '/packages', (r) => {
    if (deny) return r.fulfill({ status: 403 });
    if (r.request().postDataJSON().action === 'status')
      return r.fulfill({ json: published });
    deny = true;
    return r.fulfill({ json: { file: file + ' ', digest, publisher: 'rail' } });
  });
  const downloads: string[] = [];
  page.on('download', (d) => downloads.push(d.suggestedFilename()));
  await open(page, [...all, 'dashboards.distribute']);
  await page.getByText('Review and publish', { exact: true }).click();
  await page.getByRole('button', { name: 'Export package' }).click();
  await expect(
    page.getByText(/Could not verify release evidence/),
  ).toBeVisible();
  expect(downloads).toEqual([]);
  await page.getByRole('button', { name: 'Refresh evidence' }).click();
  await expect(page.getByText(/Access denied/)).toBeVisible();
  await expect(page.getByText(digest)).toHaveCount(0);
});

const customer = ['metadata.read', 'dashboards.read'];
test('customer approves an independent publisher fingerprint without a draft', async ({
  page,
}) => {
  await page.route(path, (r) => r.fulfill({ status: 404 }));
  await page.route(path + '/packages', (r) => {
    expect(r.request().postDataJSON()).toEqual({
      action: 'approve',
      publisher: 'rail',
      digest,
    });
    return r.fulfill({ json: { digest } });
  });
  await open(page, [...customer, 'dashboards.review']);
  await page.getByText('Customer packages', { exact: true }).click();
  await page.getByLabel('Verified publisher').fill('rail');
  await page.getByLabel('Verified SHA-256').fill(digest);
  await page.getByRole('button', { name: 'Approve fingerprint' }).click();
  await expect(page.getByText(/Fingerprint approved/)).toBeVisible();
  await expect(page.getByLabel('Offline package')).toHaveCount(0);
});

test('customer inspects exact bytes, installs without activation and rejects stale assignment', async ({
  page,
}) => {
  await page.route(path, (r) => r.fulfill({ status: 404 }));
  let installed = false;
  let incompatible = true;
  const events: string[] = [];
  await page.route(path + '/packages', (r) => {
    const cmd = r.request().postDataJSON();
    expect(cmd.asset_id).toBe('loco-417');
    if (cmd.action === 'library')
      return r.fulfill({
        json: {
          installed: installed
            ? [
                {
                  publisher: 'rail',
                  revision: 2,
                  digest,
                  installer: 'local',
                  installed_at_ms: 1791277202000,
                },
              ]
            : [],
          history: [],
        },
      });
    if (cmd.action === 'resolve')
      return r.fulfill({
        json: { generation: 0, digest: null, manifest: null },
      });
    if (cmd.action === 'activate') {
      expect(cmd.generation).toBe(0);
      events.push('activate');
      return r.fulfill({ status: 409 });
    }
    if (cmd.action !== 'preview') expect(cmd.file).toBe(file);
    if (cmd.action === 'install') {
      installed = true;
      events.push('install');
    }
    return r.fulfill({
      json: {
        digest,
        manifest,
        reason: incompatible ? 'Required position absent' : '',
      },
    });
  });
  await open(page, [...customer, 'dashboards.install', 'dashboards.assign']);
  await page.getByText('Customer packages', { exact: true }).click();
  const input = page.getByLabel('Offline package');
  const choose = (payload: string) =>
    input.setInputFiles({
      name: 'rail.json',
      mimeType: 'application/json',
      buffer: Buffer.from(payload),
    });
  await choose('x'.repeat(60001));
  await expect(page.getByText(/60000 bytes/)).toBeVisible();
  await choose(file);
  await expect(page.getByText(/Required position absent/)).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Install package' }),
  ).toHaveCount(0);
  incompatible = false;
  await choose(file);
  await page.getByRole('button', { name: 'Install package' }).click();
  await expect(page.getByText(/Installed without activation/)).toBeVisible();
  expect(events).toEqual(['install']);
  await page.getByRole('button', { name: /Preview rail/ }).click();
  await expect(page.getByText(/First assignment/)).toBeVisible();
  if (process.env.CAPTURE)
    await page
      .locator('.customer')
      .screenshot({ path: process.env.CAPTURE + '/customer.png' });
  await page.getByRole('button', { name: 'Activate on Unit north' }).click();
  await expect(page.getByText(/Assignment conflict/)).toBeVisible();
  expect(events).toEqual(['install', 'activate']);
});

test('preview the earlier release before rollback and explicitly retire an assignment', async ({
  page,
}) => {
  await page.route(path, (r) => r.fulfill({ status: 404 }));
  const previous = {
    ...manifest,
    revision: 1,
    definition: { ...portable, title: 'Prior drive' },
  };
  const old = createHash('sha256')
    .update(JSON.stringify(previous))
    .digest('hex');
  const history = [
    {
      generation: 2,
      action: 'activate',
      digest,
      actor_id: 'specialist',
      recorded_at_ms: 1791277202000,
    },
    {
      generation: 1,
      action: 'activate',
      digest: old,
      actor_id: 'specialist',
      recorded_at_ms: 1791277201000,
    },
  ];
  let current: {
    generation: number;
    manifest: typeof manifest | null;
    digest: string | null;
  } = { generation: 2, digest, manifest };
  await page.route(path + '/packages', (r) => {
    const cmd = r.request().postDataJSON();
    if (cmd.action === 'library')
      return r.fulfill({ json: { installed: [], history } });
    if (cmd.action === 'layout')
      return r.fulfill({
        json: {
          layer: 'customer',
          revision: 0,
          generation: 0,
          digest: null,
          manifest: null,
          edits: [],
        },
      });
    if (cmd.action === 'resolve') return r.fulfill({ json: current });
    if (cmd.action === 'preview')
      return r.fulfill({
        json: { digest: old, manifest: previous, reason: '' },
      });
    const rollback = cmd.action === 'rollback';
    expect(cmd.generation).toBe(current.generation);
    expect(cmd.digest).toBe(rollback ? old : undefined);
    current = rollback
      ? { generation: 3, digest: old, manifest: previous }
      : { generation: 4, digest: null, manifest: null };
    history.unshift({
      ...cmd,
      asset_id: undefined,
      actor_id: 'local',
      generation: current.generation,
      digest: current.digest,
      recorded_at_ms: 1791277205000,
    });
    return r.fulfill({ json: current });
  });
  await open(page, [...customer, 'dashboards.assign']);
  await page.getByText('Customer packages', { exact: true }).click();
  await page.getByRole('button', { name: 'Preview rollback to #1' }).click();
  await expect(page.getByText('Prior drive')).toBeVisible();
  await expect(page.getByText('Motor supply')).toBeVisible();
  await page.getByRole('button', { name: 'Roll back on Unit north' }).click();
  await expect(
    page.getByText('Active · rail · Revision 1 · Assignment 3'),
  ).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Retire dashboard' }).click();
  await expect(page.getByText('Retired · Assignment 4')).toBeVisible();
});

matrix(
  'Studio',
  async (page) => {
    await page.route(path, (r) => r.fulfill({ json: saved() }));
    await page.route(current, (r) => r.fulfill({ status: 404 }));
    await open(page);
  },
  async (page) => {
    const label = page.getByLabel('Panel 1 label');
    await label.fill('North supply');
    await page
      .getByRole('button', { name: 'Move panel 2 earlier' })
      .press('Enter');
    await expect(page.getByLabel('Panel 2 label')).toHaveValue('North supply');
    await page
      .getByRole('button', { name: 'Preview', exact: true })
      .press('Enter');
    await expect(page.locator('article h3')).toHaveText([
      'Motor temperature',
      'North supply',
    ]);
  },
);

test('detach copies the active customer layout into an unsaved draft only', async ({
  page,
}) => {
  await page.route(path, (r) => r.fulfill({ status: 404 }));
  const active = { generation: 1, digest, manifest };
  await page.route(path + '/packages', (r) => {
    const cmd = r.request().postDataJSON();
    if (cmd.action === 'resolve') return r.fulfill({ json: active });
    expect(cmd.action).toBe('layout');
    expect(cmd.layer).toBe('customer');
    return r.fulfill({
      json: {
        ...active,
        layer: 'customer',
        revision: 1,
        edits: [{ panel: 1, field: 'label', value: 'Customer supply' }],
      },
    });
  });
  let writes = 0;
  await page.route(write, (r) => {
    writes++;
    return r.fulfill({ status: 409 });
  });
  await open(page);
  await page
    .getByRole('button', { name: 'Copy assigned layout to draft' })
    .click();
  await expect(page.getByLabel('Panel 1 label')).toHaveValue('Customer supply');
  await expect(page.getByText(/Detached copy/)).toBeVisible();
  expect(writes).toBe(0);
});

test('Grafana preview and download each authorize the published revision and never export an edited draft', async ({
  page,
}) => {
  await page.route(path, (r) => r.fulfill({ json: saved(portable, 2) }));
  let pinned = 0;
  await page.route(path + '/packages', (r) => {
    const cmd = r.request().postDataJSON();
    if (cmd.action === 'status') return r.fulfill({ json: published });
    expect(cmd).toEqual({ action: 'export_pinned', revision: 2, digest });
    pinned++;
    return r.fulfill({ json: { file, digest, publisher: 'rail' } });
  });
  await open(page, [...all, 'dashboards.distribute']);
  await page.getByText('Review and publish', { exact: true }).click();
  const preview = page.getByRole('button', { name: 'Preview Grafana layout' });
  const download = page.getByRole('button', { name: 'Download Grafana JSON' });
  await expect(download).toHaveCount(0);
  await preview.focus();
  await page.keyboard.press('Enter');
  const region = page.getByRole('region', { name: 'Grafana layout' });
  await expect(region).toContainText('No telemetry connection');
  await expect(region).toContainText('motor.1 · Supply voltage (volt)');
  expect(pinned).toBe(1);
  if (process.env.CAPTURE)
    await region.screenshot({ path: process.env.CAPTURE + '/grafana.png' });
  const event = page.waitForEvent('download');
  await download.click();
  const result = await event;
  expect(result.suggestedFilename()).toBe('rail-traction-r2-grafana.json');
  expect(pinned).toBe(2);
  const json = JSON.parse(await readFile(await result.path(), 'utf8'));
  expect(json.description).toContain(digest);
  expect(json.panels).toMatchObject([
    { type: 'text', title: 'Layout only · No telemetry connection' },
    { type: 'stat', targets: [{ refId: 'A', hide: true }] },
  ]);
  expect(JSON.stringify(json)).not.toMatch(
    /loco-417|north|reviewer|builder|actor_id|binding_id|https?:/,
  );
  await page.getByLabel('Dashboard title').fill('Edited');
  await expect(region).toHaveCount(0);
  await expect(preview).toHaveCount(0);
});
test('Grafana download rejects changed release bytes, conflicts and revoked rights', async ({
  page,
}) => {
  await page.route(path, (r) => r.fulfill({ json: saved(portable, 2) }));
  let attempts = 0;
  await page.route(path + '/packages', (r) => {
    const cmd = r.request().postDataJSON();
    if (cmd.action === 'status') return r.fulfill({ json: published });
    expect(cmd.action).toBe('export_pinned');
    attempts++;
    if (attempts === 3) return r.fulfill({ status: 409 });
    if (attempts === 5) return r.fulfill({ status: 403 });
    return r.fulfill({
      json: {
        file: attempts === 2 ? file + ' ' : file,
        digest,
        publisher: 'rail',
      },
    });
  });
  const downloads: string[] = [];
  page.on('download', (d) => downloads.push(d.suggestedFilename()));
  await open(page, [...all, 'dashboards.distribute']);
  await page.getByText('Review and publish', { exact: true }).click();
  const preview = page.getByRole('button', { name: 'Preview Grafana layout' });
  const download = page.getByRole('button', { name: 'Download Grafana JSON' });
  await preview.click();
  await download.click();
  await expect(
    page.getByText(/Could not verify release evidence/),
  ).toBeVisible();
  await expect(download).toHaveCount(0);
  await page.getByText('Refresh evidence').click();
  await preview.click();
  await expect(
    page.getByText(/Refresh evidence/).filter({ hasText: /changed/ }),
  ).toBeVisible();
  await page.getByText('Refresh evidence', { exact: true }).click();
  await preview.click();
  await download.click();
  await expect(page.getByText(/Access denied/)).toBeVisible();
  await expect(download).toHaveCount(0);
  expect(downloads).toEqual([]);
});
test('published dashboard readers without distribution never see the Grafana export', async ({
  page,
}) => {
  await page.route(path, (r) => r.fulfill({ json: saved(portable, 2) }));
  await page.route(path + '/packages', (r) => r.fulfill({ json: published }));
  await open(page, [...all, 'dashboards.review']);
  await page.getByText('Review and publish', { exact: true }).click();
  await expect(
    page.getByText(/Export requires dashboard distribution/),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Grafana/ })).toHaveCount(0);
});
