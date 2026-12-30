import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { author, provision } from './equipment.mjs';
import { authority } from './issuer.mjs';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const choose = (page, tenant) =>
  page.getByLabel('Tenant', { exact: true }).selectOption(tenant);
async function studio(page, tenant, number = 417) {
  await page.goto(new URL('/studio/', page.url()).href);
  await choose(page, tenant);
  await button(page, 'Design traction for LOC-' + number).click();
  const panel = tenant === 'north' ? 'Review and publish' : 'Customer packages';
  await page.getByText(panel, { exact: true }).click();
}
async function configure({ admin, post, grant, project }) {
  for (const actor of ['customer', 'reviewer']) {
    await post('admin/actors', {
      provisioning_id: actor + '-setup',
      actor_id: actor,
      external_identity: { authority_id: authority, subject: actor },
    });
  }
  for (const [id, actor, rights] of [
    [
      'north',
      'installer',
      ['dashboards.read', 'dashboards.publish', 'dashboards.distribute'],
    ],
    [
      'north',
      'reviewer',
      ['metadata.read', 'dashboards.read', 'dashboards.review'],
    ],
    ['south', 'viewer', ['dashboards.review', 'telemetry.read']],
    [
      'south',
      'customer',
      [
        'metadata.read',
        'dashboards.read',
        'dashboards.install',
        'dashboards.assign',
      ],
    ],
  ])
    for (const action of rights) await grant(id, action, actor);
  project('distribution');
  for (const id of ['north', 'south'])
    await provision(
      (path, body) => post('tenants/' + id + '/' + path, body),
      'engine-' + id,
      id === 'north' ? [417, 420, 423] : [417, 423],
    );
  project('equipment');
  await author(admin);
}

async function publish({ admin, signIn }, revision) {
  const reviewer = await signIn('reviewer');
  await studio(reviewer, 'north');
  await reviewer.getByLabel('Public publisher').fill('rail');
  await reviewer
    .getByLabel('Change note')
    .fill(
      revision === 1
        ? 'Original traction limits'
        : 'Updated drive presentation',
    );
  await reviewer.getByLabel(/I verified the template/).check();
  await button(reviewer, 'Approve revision ' + revision).click();
  await expect(reviewer.getByText(/Reviewed by reviewer/)).toBeVisible();
  expect(
    (
      await checkBoundary(reviewer, 'south', {
        action: 'resolve',
        asset_id: 'LOC-417',
        generation: 0,
      })
    ).status,
  ).toBe(403);
  await reviewer.context().close();
  await studio(admin, 'north');
  await button(admin, 'Publish revision ' + revision).click();
  await expect(admin.getByText(/Published by installer/)).toBeVisible();
  const evidence = admin
    .locator('details')
    .filter({ hasText: 'Review and publish' });
  const digest = await evidence.locator('code').innerText();
  const event = admin.waitForEvent('download');
  await button(admin, 'Export package').click();
  const buffer = await readFile(await (await event).path());
  expect(createHash('sha256').update(buffer).digest('hex')).toBe(digest);
  const m = JSON.parse(buffer.toString('utf8'));
  expect(Object.keys(m).sort()).toEqual([
    'dashboard_id',
    'definition',
    'format',
    'publisher',
    'revision',
  ]);
  expect(m).toMatchObject({
    dashboard_id: 'traction',
    format: 1,
    publisher: 'rail',
    revision,
  });
  expect(m.definition.schema_version).toBe(revision === 1 ? 3 : 4);
  expect(buffer.toString('utf8')).not.toMatch(
    /north|south|LOC-|M-417|installer|viewer|reviewer|binding_id|actor_id|message_id|device_asset_id/,
  );
  console.log(
    'Independently reviewed, published and exported revision',
    revision,
  );
  const layout = await downloadLayout(admin, revision, digest);
  return { digest, buffer, layout };
}

async function downloadLayout(page, revision, digest) {
  await button(page, 'Preview Grafana layout').click();
  const preview = page.getByRole('region', { name: 'Grafana layout' });
  await expect(preview.getByRole('listitem')).toHaveCount(12);
  await expect(preview).toContainText('No telemetry connection');
  if (revision === 2) {
    await expect(preview).toContainText('Instructions stay in FleetIQ.');
    if (process.env.CAPTURE)
      await preview.screenshot({
        path: process.env.CAPTURE + '/preview-77.png',
      });
  }
  const event = page.waitForEvent('download');
  await button(page, 'Download Grafana JSON').click();
  const file = await event;
  expect(file.suggestedFilename()).toBe(
    'rail-traction-r' + revision + '-grafana.json',
  );
  const json = await readFile(await file.path(), 'utf8');
  expect(json).not.toMatch(
    /north|south|LOC-|M-417|installer|viewer|reviewer|binding_id|actor_id|message_id|device_asset_id|Review the winding|South winding/,
  );
  const dashboard = JSON.parse(json);
  const name = revision === 1 ? 'Traction motors' : 'Drive overview';
  expect(dashboard.title).toBe(
    name + ' · rail r' + revision + ' · Layout only',
  );
  expect(dashboard.description).toBe(
    'Unconnected FleetIQ layout. Published package SHA-256 ' + digest,
  );
  expect(dashboard.panels).toHaveLength(13);
  expect(dashboard.panels[0]).toMatchObject({
    type: 'text',
    title: 'Layout only · No telemetry connection',
    targets: [],
  });
  for (const [i, panel] of dashboard.panels.slice(1).entries()) {
    const row = Math.floor(i / 2);
    const role = 'motor.' + (row + 1);
    const label = revision === 1 ? 'Motor winding' : 'Manufacturer winding';
    const property =
      i % 2 ? 'electrical.voltage v1 (optional)' : 'motor.temperature v1';
    expect(panel).toMatchObject({
      id: i + 2,
      title:
        role + ' · ' + (i % 2 ? 'Supply voltage (volt)' : label + ' (degC)'),
      description:
        role +
        ' v1' +
        (row >= 4 ? ' (optional)' : '') +
        ' · ' +
        property +
        ' · integer · No telemetry connection',
      type: revision === 1 ? 'stat' : i % 2 ? 'timeseries' : 'gauge',
      gridPos: { x: (i % 2) * 12, y: 3 + row * 8, w: 12, h: 8 },
      datasource: { type: 'grafana', uid: '-- Grafana --' },
    });
    expect(panel.targets).toEqual([{ refId: 'A', hide: true }]);
    if (panel.type === 'gauge')
      expect(panel.fieldConfig.defaults).toMatchObject({
        min: 0,
        max: 100,
        thresholds: {
          mode: 'absolute',
          steps: [{ value: null }, { value: 70 }, { value: 90 }],
        },
      });
  }
  return json;
}

async function revokeExport({ admin, revoke }) {
  await revoke('north', 'dashboards.distribute', 'installer');
  const files = [];
  admin.on('download', (file) => files.push(file.suggestedFilename()));
  const reply = admin.waitForResponse(
    (r) =>
      r.url().endsWith('/packages') &&
      r.request().method() === 'POST' &&
      r.request().postDataJSON().action === 'export_pinned',
  );
  await button(admin, 'Download Grafana JSON').click();
  expect((await reply).status()).toBe(403);
  await expect(admin.getByText(/Access denied/)).toBeVisible();
  await expect(
    admin.getByRole('region', { name: 'Grafana layout' }),
  ).toHaveCount(0);
  expect(files).toEqual([]);
  console.log(
    'Revoked distribution after preview. Pinned export denied without download.',
  );
}

async function approve({ signIn }, digest) {
  const page = await signIn('viewer');
  await studio(page, 'south');
  await page.getByLabel('Verified publisher').fill('rail');
  await page.getByLabel('Verified SHA-256').fill(digest);
  await button(page, 'Approve fingerprint').click();
  await expect(page.getByText(/Fingerprint approved/)).toBeVisible();
  await expect(page.getByLabel('Offline package')).toHaveCount(0);
  await page.context().close();
}
async function upload(page, buffer) {
  await page.getByLabel('Offline package').setInputFiles({
    name: 'traction.json',
    mimeType: 'application/json',
    buffer,
  });
}
async function workspace({ signIn }, tenant, actor) {
  const page = await signIn(actor);
  await choose(page, tenant);
  await button(page, 'Open traction for LOC-417').click();
  return page;
}

async function install(ctx, release, revision) {
  if (revision === 1) {
    const page = await ctx.signIn('customer');
    await studio(page, 'south');
    await upload(page, release.buffer);
    await expect(page.getByText(/Untrusted or changed/)).toBeVisible();
    await page.context().close();
  }
  await approve(ctx, release.digest);
  const customer = await ctx.signIn('customer');
  if (revision === 1) {
    await studio(customer, 'south', 423);
    await upload(customer, release.buffer);
    await expect(
      customer.getByText(/Incompatible · Ambiguous position/),
    ).toBeVisible();
    await expect(button(customer, 'Install package')).toHaveCount(0);
  }
  await studio(customer, 'south');
  await upload(customer, Buffer.concat([release.buffer, Buffer.from(' ')]));
  await expect(customer.getByText(/Untrusted or changed/)).toBeVisible();
  await upload(customer, release.buffer);
  await button(customer, 'Install package').click();
  await expect(
    customer.getByText(/Installed without activation/),
  ).toBeVisible();
  const before = await workspace(ctx, 'south', 'viewer');
  await expect(
    before.getByText(
      revision === 1 ? 'No saved traction dashboard' : 'rail · Assignment 1',
    ),
  ).toBeVisible();
  await before.context().close();
  await button(customer, 'Preview rail · Revision ' + revision).click();
  if (revision === 2) {
    await expect(
      customer.getByText(/1 shared edits carry forward. 1 need review/),
    ).toBeVisible();
    await expect(
      customer.getByText(/South winding → Manufacturer winding/),
    ).toBeVisible();
  }
  await button(customer, 'Activate on LOC-417').click();
  await expect(
    customer.getByText(
      'Active · rail · Revision ' + revision + ' · Assignment ' + revision,
    ),
  ).toBeVisible();
  await customer.context().close();
  console.log(
    'Customer explicitly activated revision',
    revision,
    'after checking inert installation and changed bytes.',
  );
}
async function checkBoundary(page, tenant, action) {
  const response = await page.evaluate(
    async ({ tenant, action }) => {
      const r = await fetch(
        '/api/v1/tenants/' + tenant + '/dashboards/traction/packages',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-FleetIQ-CSRF': '1',
          },
          body: JSON.stringify(action),
        },
      );
      return { status: r.status, selection: r.ok ? await r.json() : null };
    },
    { tenant, action },
  );
  return response;
}
const asset_id = 'LOC-417';
const layout = (layer, revision = 0) => ({
  action: 'layout',
  asset_id,
  layer,
  revision,
});
const articles = (page) => page.getByRole('article');
const sharedName = 'South winding';
const headings = (page, name) =>
  page.getByRole('heading', { name, exact: true });
const settings = (page, name) =>
  page.getByText(name + ' layout', { exact: true });

async function verifyOriginal(page, release, generation) {
  const r = await checkBoundary(page, 'south', {
    action: 'resolve',
    asset_id,
    generation,
  });
  expect(r.status).toBe(200);
  expect(r.selection).toEqual({
    generation,
    digest: release.digest,
    manifest: JSON.parse(release.buffer.toString('utf8')),
  });
}
async function customize(ctx, first) {
  const page = await workspace(ctx, 'south', 'customer');
  await settings(page, 'Customer').click();
  await expect(settings(page, 'My')).toHaveCount(0);
  expect((await checkBoundary(page, 'south', layout('personal'))).status).toBe(
    403,
  );
  await page.getByLabel('Customer label 1').fill(sharedName);
  await page.getByLabel('Customer width 2').selectOption('wide');
  await button(page, 'Save customer layout').click();
  await expect(page.getByText('Customer revision 1')).toBeVisible();
  await expect(headings(page, sharedName)).toHaveCount(6);
  await verifyOriginal(page, first, 1);
  await page.context().close();

  for (const actor of ['viewer', 'customer'])
    await ctx.grant('south', 'dashboards.personalize', actor);
  const viewer = await workspace(ctx, 'south', 'viewer');
  await expect(headings(viewer, sharedName)).toHaveCount(6);
  await expect(settings(viewer, 'Customer')).toHaveCount(0);
  await expect(articles(viewer).nth(1)).toHaveClass(/wide/);
  await settings(viewer, 'My').click();
  await viewer.getByLabel('My width 1').selectOption('wide');
  await viewer.getByLabel('My width 2').selectOption('standard');
  await button(viewer, 'Save my layout').click();
  await expect(viewer.getByText('Personal revision 1')).toBeVisible();
  await expect(articles(viewer).first()).toHaveClass(/wide/);
  await expect(articles(viewer).nth(1)).not.toHaveClass(/wide/);
  await viewer.context().close();
  console.log(
    'Saved the customer layout and separate viewer widths over release 1.',
  );
}

async function resolveUpgrade(ctx, first, second) {
  const page = await workspace(ctx, 'south', 'customer');
  await expect(page.getByText('Personal revision 0')).toBeVisible();
  await expect(headings(page, 'Manufacturer winding')).toHaveCount(6);
  await expect(articles(page).first()).not.toHaveClass(/wide/);
  await expect(articles(page).nth(1)).toHaveClass(/wide/);
  await settings(page, 'Customer').click();
  const save = button(page, 'Save customer layout');
  await expect(save).toBeDisabled();
  await button(page, 'Keep ' + sharedName).click();
  await save.click();
  await expect(page.getByText('Customer revision 2')).toBeVisible();
  await expect(headings(page, sharedName)).toHaveCount(6);
  await settings(page, 'Customer').click();
  await button(page, 'Reset customer layout').click();
  await expect(page.getByText('Customer revision 3')).toBeVisible();
  await expect(headings(page, 'Manufacturer winding')).toHaveCount(6);
  await settings(page, 'Customer').click();
  await page.getByLabel('Earlier customer revision').fill('1');
  await button(page, 'Preview revision').click();
  await button(page, 'Keep ' + sharedName).click();
  await save.click();
  await expect(page.getByText('Customer revision 4')).toBeVisible();
  await expect(headings(page, sharedName)).toHaveCount(6);
  await expect(articles(page).nth(1)).toHaveClass(/wide/);
  const old = await checkBoundary(page, 'south', layout('customer', 1));
  expect(old.selection).toMatchObject({
    revision: 1,
    generation: 1,
    digest: first.digest,
  });
  const restored = await checkBoundary(page, 'south', layout('customer'));
  expect(restored.selection).toMatchObject({
    revision: 4,
    generation: 2,
    digest: second.digest,
  });
  // Keeping a conflict appends the chosen field after the independent edits.
  expect(restored.selection.edits).toHaveLength(old.selection.edits.length);
  expect(restored.selection.edits).toEqual(
    expect.arrayContaining(old.selection.edits),
  );
  await verifyOriginal(page, first, 1);
  await verifyOriginal(page, second, 2);
  await page.context().close();
  console.log(
    'Confirmed isolated widths, kept a conflicting label and restored revision 1 as 4. Both original packages matched.',
  );
}
async function restorePersonal(page) {
  await expect(page.getByText('Personal revision 1')).toBeVisible();
  await expect(headings(page, sharedName)).toHaveCount(6);
  await expect(articles(page).first()).toHaveClass(/wide/);
  await expect(articles(page).nth(1)).not.toHaveClass(/wide/);
  await settings(page, 'My').click();
  await button(page, 'Reset my layout').click();
  await expect(page.getByText('Personal revision 2')).toBeVisible();
  await expect(articles(page).nth(1)).toHaveClass(/wide/);
  await settings(page, 'My').click();
  await button(page, 'Preview revision').click();
  await expect(
    page.getByText('Restoring revision 1 as a new revision.'),
  ).toBeVisible();
  await button(page, 'Save my layout').click();
  await expect(page.getByText('Personal revision 3')).toBeVisible();
  await expect(articles(page).first()).toHaveClass(/wide/);
  await expect(articles(page).nth(1)).not.toHaveClass(/wide/);
  console.log('Restored private widths without changing the shared revision.');
}
async function revokePersonal(ctx) {
  const viewer = await workspace(ctx, 'south', 'viewer');
  await expect(viewer.getByText('Personal revision 3')).toBeVisible();
  await settings(viewer, 'My').click();
  await ctx.revoke('south', 'dashboards.personalize', 'viewer');
  await button(viewer, 'Save my layout').click();
  await expect(viewer.getByText(/Access denied/)).toBeVisible();
  await expect(
    viewer.getByRole('region', { name: 'Assigned layout' }),
  ).toHaveCount(0);
  expect(
    (await checkBoundary(viewer, 'south', layout('personal'))).status,
  ).toBe(403);
  await button(viewer, 'Refresh equipment').click();
  await button(viewer, 'Open traction for LOC-417').click();
  await expect(viewer.getByText('Customer revision 4')).toBeVisible();
  await expect(settings(viewer, 'My')).toHaveCount(0);
  await expect(articles(viewer).nth(1)).toHaveClass(/wide/);
  await viewer.context().close();
  console.log(
    'Personalization revocation removed private data and preserved shared access.',
  );
}
async function pausedLink(ctx) {
  const page = await workspace(ctx, 'south', 'viewer');
  await expect(page.getByText('rail · Assignment 2')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Drive overview' }),
  ).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(12);
  await expect(
    page.locator('.measurement strong').filter({ hasText: '87' }),
  ).toHaveCount(0);
  await restorePersonal(page);
  await button(page, 'Pause').click();
  await button(page, 'Share investigation').click();
  const link = await page.getByLabel('Investigation link').inputValue();
  const tuple = JSON.parse(
    decodeURIComponent(new URL(link).hash.split('=')[1]),
  );
  expect(tuple.slice(0, 4)).toEqual([2, 'south', 'LOC-417', 2]);
  expect(tuple.at(-1)).toBe(2);
  expect(JSON.stringify(tuple)).not.toMatch(/South winding|wide|personal/);
  await page.context().close();
  return link;
}
async function rollback(ctx, link) {
  const page = await ctx.signIn('customer');
  await studio(page, 'south');
  await button(page, 'Preview rollback to #1').click();
  await expect(page.getByText('Current · rail · Revision 2')).toBeVisible();
  await expect(page.getByText('Proposed · rail · Revision 1')).toBeVisible();
  await button(page, 'Roll back on LOC-417').click();
  await expect(
    page.getByText('Active · rail · Revision 1 · Assignment 3'),
  ).toBeVisible();
  const resolve = { action: 'resolve', asset_id: 'LOC-417', generation: 0 };
  expect((await checkBoundary(page, 'north', resolve)).status).toBe(403);
  expect(
    (await checkBoundary(page, 'south', { ...resolve, asset_id: 'LOC-423' }))
      .selection,
  ).toEqual({ generation: 0, manifest: null, digest: null });
  const source = await checkBoundary(ctx.admin, 'north', resolve);
  expect(source.status).toBe(200);
  expect(source.selection).toEqual({
    generation: 0,
    manifest: null,
    digest: null,
  });
  await page.context().close();
  const viewer = await workspace(ctx, 'south', 'viewer');
  await expect(viewer.getByText('rail · Assignment 3')).toBeVisible();
  await expect(viewer.getByText('Revision 1', { exact: true })).toBeVisible();
  await viewer.goto(link);
  await expect(
    viewer.getByRole('heading', { name: 'Drive overview · Revision 2' }),
  ).toBeVisible();
  await expect(viewer.getByText('Assignment 2', { exact: true })).toBeVisible();
  await expect(headings(viewer, 'Manufacturer winding')).toHaveCount(6);
  await expect(headings(viewer, sharedName)).toHaveCount(0);
  await expect(viewer.locator('article.wide')).toHaveCount(0);
  await viewer.context().close();
  console.log(
    'Rollback restored revision 1. Historical link retained revision 2. Source and adjacent equipment remained unassigned.',
  );
}
export async function qualifyDistribution(ctx) {
  await configure(ctx);
  const first = await publish(ctx, 1);
  await install(ctx, first, 1);
  await customize(ctx, first);
  const admin = ctx.admin;
  await admin.getByLabel('Panel 1 label').fill('Manufacturer winding');
  await admin.getByLabel('Panel 1 view').selectOption('gauge');
  await admin.getByLabel('Panel 2 view').selectOption('time_series');
  await admin.getByLabel('Dashboard title').fill('Drive overview');
  await admin
    .getByLabel('Instructions')
    .fill('Review the winding temperature in context.');
  await button(admin, 'Save revision 2').click();
  await expect(admin.getByText('Saved revision 2.')).toBeVisible();
  const second = await publish(ctx, 2);
  expect(second.digest).not.toBe(first.digest);
  await install(ctx, second, 2);
  await resolveUpgrade(ctx, first, second);
  await rollback(ctx, await pausedLink(ctx));
  await revokePersonal(ctx);
  await revokeExport(ctx);
  return [first.layout, second.layout];
}
