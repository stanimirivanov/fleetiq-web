import { expect } from '@playwright/test';

const root = '/api/v1/tenants/north/dashboards/traction';
const voltage = {
  label: 'Supply voltage',
  property_id: 'electrical.voltage',
  version: 1,
  width: 'standard',
};
const winding = {
  label: 'Winding temperature',
  property_id: 'motor.temperature',
  version: 1,
  width: 'standard',
};
const initial = {
  schema_version: 2,
  title: 'Traction monitoring',
  panels: [voltage, winding],
};
const latest = {
  schema_version: 2,
  title: 'Traction overview',
  panels: [{ ...winding, label: 'Motor winding', width: 'wide' }, voltage],
};
const tenant = (page) => page.getByLabel('Tenant', { exact: true });
const button = (page, name) => page.getByRole('button', { name, exact: true });

async function save(page, n, expected) {
  const [reply] = await Promise.all([
    page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === root + '/revisions/' + n &&
        r.request().method() === 'PUT',
    ),
    button(page, 'Save revision ' + n).click(),
  ]);
  expect(reply.status()).toBe(200);
  expect(reply.request().postDataJSON()).toEqual(expected);
  expect(await reply.json()).toEqual({ revision: n });
  await expect(
    page.getByText('Saved revision ' + n + '.', { exact: true }),
  ).toBeVisible();
}

async function evidence(page) {
  const cards = page.getByRole('article');
  await expect(cards.locator('h3')).toHaveText([
    'Motor winding',
    'Supply voltage',
  ]);
  await expect(cards.locator('.measurement strong')).toHaveText(['83', '750']);
  await expect(cards.locator('.measurement span')).toHaveText(['degC', 'volt']);
  await expect(cards.locator('.flags span')).toHaveText([
    'uncertain',
    'stale',
    'good',
    'stale',
  ]);
  const [first, second] = await cards.evaluateAll((nodes) =>
    nodes.map((node) => node.getBoundingClientRect().toJSON()),
  );
  expect(first.width).toBeGreaterThan(second.width * 1.9);
  expect(first.bottom).toBeLessThan(second.top);
  return cards.evaluateAll((nodes) =>
    nodes.map((card) => ({
      label: card.querySelector('h3').textContent,
      key: card.querySelector('code').textContent,
      value: card.querySelector('strong').textContent,
      unit: card.querySelector('.measurement span').textContent,
      status: Array.from(
        card.querySelectorAll('.flags span'),
        (s) => s.textContent,
      ),
      observation: Array.from(
        card.querySelectorAll('dd'),
        (s) => s.textContent,
      ).slice(0, 2),
    })),
  );
}

export async function qualifyStudio(admin, openViewer, changeEdit) {
  await admin.reload();
  await tenant(admin).selectOption('north');
  await admin.getByRole('link', { name: 'Open Studio' }).click();
  await expect(admin).toHaveURL(new URL('/studio/', admin.url()).href);
  await tenant(admin).selectOption('north');
  await button(admin, 'Design traction for Unit north').click();
  await button(admin, 'Add Supply voltage').click();
  await button(admin, 'Add Winding temperature').press('Enter');
  await button(admin, 'Preview').click();
  const preview = admin.getByRole('article');
  await expect(preview.locator('.measurement strong')).toHaveText([
    '750',
    '83',
  ]);
  const tops = () =>
    preview.evaluateAll((nodes) =>
      nodes.map((node) => node.getBoundingClientRect().top),
    );
  await button(admin, 'Narrow').click();
  const narrow = await tops();
  expect(narrow[0]).toBeLessThan(narrow[1]);
  await button(admin, 'Wide').click();
  expect(new Set(await tops()).size).toBe(1);
  await save(admin, 1, initial);
  console.log(
    'Created the first dashboard through Studio and checked both preview widths.',
  );
  await admin.reload();
  await tenant(admin).selectOption('north');
  await button(admin, 'Design traction for Unit north').click();
  await expect(admin.getByText('Revision 1', { exact: true })).toBeVisible();
  await button(admin, 'Move panel 2 earlier').press('Enter');
  await admin.getByLabel('Panel 1 width').selectOption('wide');
  await admin.getByLabel('Panel 1 label').fill('Motor winding');
  await admin.getByLabel('Dashboard title').fill(latest.title);
  await button(admin, 'Preview').click();
  const shown = await evidence(admin);
  await save(admin, 2, latest);
  console.log('Reopened, rearranged, resized and saved revision 2.');

  const viewer = await openViewer();
  await tenant(viewer).selectOption('north');
  await button(viewer, 'Open traction for Unit north').click();
  await expect(viewer.getByText('Revision 2', { exact: true })).toBeVisible();
  await expect(
    viewer.getByRole('heading', { name: latest.title }),
  ).toBeVisible();
  expect(await evidence(viewer)).toEqual(shown);
  for (const [i, definition] of [initial, latest].entries()) {
    const value = await viewer.evaluate(
      async (path) => (await fetch(path, { cache: 'no-store' })).json(),
      root + '/revisions/' + (i + 1),
    );
    expect(value).toMatchObject({
      revision: i + 1,
      actor_id: 'installer',
      definition,
    });
  }
  await tenant(viewer).selectOption('south');
  await button(viewer, 'Open traction for Unit south').click();
  await expect(viewer.getByText('No saved traction dashboard')).toBeVisible();
  await expect(viewer.getByRole('article')).toHaveCount(0);
  console.log(
    'Independent viewer matched the preview and verified both immutable revisions and tenant separation.',
  );

  await button(admin, 'Edit layout').click();
  await admin.getByLabel('Dashboard title').fill('Unsaved');
  await changeEdit('revoke');
  const [denied] = await Promise.all([
    admin.waitForResponse(
      (r) => new URL(r.url()).pathname === root + '/revisions/3',
    ),
    button(admin, 'Save revision 3').click(),
  ]);
  expect(denied.status()).toBe(403);
  await expect(
    admin.getByText('Access denied. Grants refreshed.'),
  ).toBeVisible();
  await expect(admin.getByLabel('Dashboard title')).toHaveCount(0);
  await changeEdit('grant');
  await button(admin, 'Refresh tenants').click();
  await button(admin, 'Design traction for Unit north').click();
  await expect(admin.getByLabel('Dashboard title')).toHaveValue(latest.title);
  await expect(admin.getByText('Revision 2', { exact: true })).toBeVisible();
  await expect(admin.getByLabel('Panel 1 label')).toBeEnabled();
  console.log(
    'Revocation denied revision 3. Restoring access reopened the last saved revision.',
  );
}
