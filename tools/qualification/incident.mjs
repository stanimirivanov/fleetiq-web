import { expect } from '@playwright/test';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const view = (page) => page.getByRole('region', { name: 'Telemetry monitor' });
const first = (page) => view(page).getByRole('article').first();

async function author(admin) {
  await admin.getByLabel('Tenant', { exact: true }).selectOption('north');
  await admin.getByRole('link', { name: 'Open Studio' }).click();
  await admin.getByLabel('Tenant', { exact: true }).selectOption('north');
  await button(admin, 'Design traction for LOC-417').click();
  await expect(admin.getByLabel('Panel 1 label')).toHaveValue('Motor winding');
  for (let i = 0; i < 4; i++) await button(admin, 'Duplicate').first().click();
  const names = [
    'Winding history',
    'Temperature bands',
    'Reading log',
    'Timing',
    'Signal status',
    'Supply voltage',
  ];
  for (const [index, name] of names.entries())
    await admin.getByLabel('Panel ' + (index + 1) + ' label').fill(name);
  const views = [
    'time_series',
    'gauge',
    'table',
    'timeline',
    'status',
    'value',
  ];
  for (const [index, type] of views.entries()) {
    await admin.getByLabel('Panel ' + (index + 1) + ' view').selectOption(type);
  }
  await admin.getByLabel('Panel 2 warning').fill('80');
  await admin
    .getByLabel('Instructions')
    .fill('Check event time and receipt time before drawing conclusions.');
  await admin.getByLabel('Include alert list').check();
  await button(admin, 'Preview').click();
  await expect(first(admin).locator('.measurement strong')).toHaveText('87');
  await expect(view(admin).getByRole('article')).toHaveCount(36);
  await expect(
    view(admin).getByText('Warning', { exact: true }).first(),
  ).toBeVisible();
  await admin.getByRole('button', { name: /Review winding/ }).click();
  await expect(admin.getByText(/Evaluation · winding-check/)).toBeVisible();
  await expect(
    admin.getByRole('button', { name: /Acknowledge version/ }),
  ).toHaveCount(0);
  await button(admin, 'Edit layout').click();
  const [saved] = await Promise.all([
    admin.waitForResponse(
      (r) =>
        r.request().method() === 'PUT' &&
        r.url().endsWith('/dashboards/traction/revisions/2'),
    ),
    button(admin, 'Save revision 2').click(),
  ]);
  expect(saved.status()).toBe(200);
  const definition = saved.request().postDataJSON();
  expect(definition.schema_version).toBe(4);
  expect(definition.views.map((v) => v.type)).toEqual(views);
  await expect(admin.getByText('Saved revision 2.')).toBeVisible();
  await button(admin, 'Reload latest').click();
  await expect(admin.getByLabel('Panel 2 warning')).toHaveValue('80');
  await expect(admin.getByLabel('Include alert list')).toBeChecked();
  console.log(
    'Studio preview and revision 2 reopened with all eight presentations, six roles and read-only alerts.',
  );
}

async function incident(page) {
  await page.getByLabel('Tenant', { exact: true }).selectOption('north');
  await button(page, 'Open traction for LOC-417').click();
  await expect(first(page).locator('.measurement strong')).toHaveText('87');
  await button(page, 'Pause').click();
  await view(page).getByLabel('From (UTC)').fill('1970-01-01T00:00:01.080');
  await view(page)
    .getByLabel('Until (UTC, exclusive)')
    .fill('1970-01-01T00:00:01.101');
  await button(page, 'Apply range').click();
  await expect(first(page)).toContainText('Exact evidence · 2 of 2');
  await first(page)
    .getByText(/Exact evidence/)
    .click();
  await button(first(page), 'Inspect this millisecond').nth(1).click();
  await expect(first(page).locator('.measurement strong')).toHaveText('92');
  await expect(first(page)).toContainText('uncertain');
  await expect(first(page)).toContainText('2010 ms');
  await first(page)
    .getByText(/Exact evidence/)
    .click();
  await button(first(page), 'Review interpretation').click();
  await expect(first(page).getByText('Verified interpretation')).toBeVisible();
  await button(first(page), 'Back to readings').click();
  await button(first(page), 'Focus panel').click();
  const cutoff = await view(page)
    .getByText(/Equipment effective/)
    .innerText();
  await button(page, 'Share investigation').click();
  const link = await page.getByLabel('Investigation link').inputValue();
  expect(new URL(link).origin).toBe(new URL(page.url()).origin);
  expect(decodeURIComponent(link)).not.toMatch(/viewer|delayed|degC|v1\./);
  await page.getByRole('button', { name: /Review winding/ }).click();
  const [reply] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/acknowledgement')),
    button(page, 'Acknowledge version 1').click(),
  ]);
  expect(reply.status()).toBe(200);
  expect(reply.request().postDataJSON()).toEqual({ expected_version: '1' });
  await expect(page.getByText(/Acknowledged by viewer/)).toBeVisible();
  console.log(
    'Viewer reviewed the uncertain 92 degC reading at 1090 ms and acknowledged the separate firing alert at version 1.',
  );
  return { link, cutoff };
}

export async function qualifyIncident(admin, openViewer, openReviewer, revoke) {
  await author(admin);
  const viewer = await openViewer();
  const { link, cutoff } = await incident(viewer);
  await viewer.context().close();
  const reviewer = await openReviewer();
  const [response] = await Promise.all([
    reviewer.waitForResponse((r) => r.url().endsWith('/telemetry/query')),
    reviewer.goto(link),
  ]);
  expect(response.request().postDataJSON().mode).toMatchObject({
    type: 'window',
    start_at_ms: '1090',
    end_at_ms: '1091',
  });
  await expect(reviewer.getByText('Shared investigation')).toBeVisible();
  await expect(
    reviewer.getByText(/Traction motors · Revision 2/),
  ).toBeVisible();
  await expect(
    reviewer.locator('article.focused .measurement strong'),
  ).toHaveText('92');
  await expect(first(reviewer)).toContainText('2010 ms');
  await expect(view(reviewer).getByText(/Equipment effective/)).toHaveText(
    cutoff,
  );
  await button(reviewer, 'Refresh readings').click();
  await expect(
    reviewer.locator('article.focused .measurement strong'),
  ).toHaveText('92');
  await expect(view(reviewer).getByText(/Equipment effective/)).toHaveText(
    cutoff,
  );
  await reviewer.getByRole('button', { name: /Review winding/ }).click();
  await expect(reviewer.getByText(/Acknowledged by viewer/)).toBeVisible();
  await expect(reviewer.getByText(/firing · winding/)).toBeVisible();
  await first(reviewer)
    .getByText(/Exact evidence/)
    .click();
  await button(first(reviewer), 'Review interpretation').click();
  await expect(
    first(reviewer).getByText('Verified interpretation'),
  ).toBeVisible();
  await button(first(reviewer), 'Back to readings').click();
  await revoke();
  const [denied] = await Promise.all([
    reviewer.waitForResponse((r) => r.url().includes('/interpretations/')),
    button(first(reviewer), 'Review interpretation').click(),
  ]);
  expect(denied.status()).toBe(403);
  await expect(reviewer.getByText(/Investigation unavailable/)).toBeVisible();
  await expect(reviewer.locator('.measurement')).toHaveCount(0);
  await reviewer.goto(link);
  await expect(reviewer.getByText(/Investigation unavailable/)).toBeVisible();
  await expect(view(reviewer)).toHaveCount(0);
  await reviewer.context().close();
  console.log(
    'Reviewer reopened revision 2 at [1090,1091) with the same motor and verified interpretation. Revocation denied evidence and reopening.',
  );
}
