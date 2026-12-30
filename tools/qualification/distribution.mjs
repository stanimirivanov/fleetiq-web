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
  return { digest, buffer };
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
  await button(page, 'Pause').click();
  await button(page, 'Share investigation').click();
  const link = await page.getByLabel('Investigation link').inputValue();
  const tuple = JSON.parse(
    decodeURIComponent(new URL(link).hash.split('=')[1]),
  );
  expect(tuple.slice(0, 4)).toEqual([2, 'south', 'LOC-417', 2]);
  expect(tuple.at(-1)).toBe(2);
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
  expect((await checkBoundary(ctx.admin, 'north', resolve)).selection).toEqual({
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
  await viewer.context().close();
  console.log(
    'Rollback restored revision 1. Historical link retained revision 2. Source and adjacent equipment remained unassigned.',
  );
}
export async function qualifyDistribution(ctx) {
  await configure(ctx);
  const first = await publish(ctx, 1);
  await install(ctx, first, 1);
  const admin = ctx.admin;
  await admin.getByLabel('Dashboard title').fill('Drive overview');
  await admin
    .getByLabel('Instructions')
    .fill('Review the winding temperature in context.');
  await button(admin, 'Save revision 2').click();
  await expect(admin.getByText('Saved revision 2.')).toBeVisible();
  const second = await publish(ctx, 2);
  expect(second.digest).not.toBe(first.digest);
  await install(ctx, second, 2);
  await rollback(ctx, await pausedLink(ctx));
}
