import { expect } from '@playwright/test';
import { qualifyLoad } from './load.mjs';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const query = '/api/v1/tenants/north/telemetry/query';
const section = (page) =>
  page.getByRole('region', { name: 'Telemetry monitor' });
async function read(page, action) {
  const start = performance.now();
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith(query)),
    action(),
  ]);
  expect(response.status()).toBe(200);
  const payload = await response.json();
  const request = response.request().postDataJSON();
  expect(payload.tenant_id).toBe('north');
  expect(payload.series).toHaveLength(12);
  expect(request.targets).toHaveLength(12);
  await expect(
    section(page).getByText(request.mode.type === 'live' ? 'Live' : 'Paused', {
      exact: true,
    }),
  ).toBeVisible();
  return { payload, request, elapsed: Math.round(performance.now() - start) };
}
async function start(page, id) {
  await page.getByLabel('Tenant', { exact: true }).selectOption('north');
  await button(page, 'Open traction for LOC-' + id).click();
  await expect(page.getByText('Compatible', { exact: true })).toBeVisible();
  return read(page, () => button(page, 'Start live').click());
}
async function range(page, start, end) {
  const view = section(page);
  await view.getByLabel('From (UTC)').fill(start);
  await view.getByLabel('Until (UTC, exclusive)').fill(end);
  return read(page, () => button(view, 'Apply range').click());
}
async function history(page, project, access) {
  const live = await start(page, 417);
  const view = section(page);
  const motor = view.getByRole('article').first();
  const number = motor.locator('.measurement strong');
  await expect(number).toHaveText('87');
  expect(live.payload.series[0].samples).toBe(1);
  const pause = await read(page, () => button(view, 'Pause').click());
  expect(pause.request.mode.type).toBe('window');
  await expect(view.locator('.measurement')).toHaveCount(0);
  const fixed = await range(
    page,
    '1970-01-01T00:00:00.500',
    '1970-01-01T00:00:01.101',
  );
  expect(fixed.payload.series[0].samples).toBe(1);
  await expect(number).toHaveText('87');
  await expect(motor).toContainText('900 ms');
  const diagram = view.getByRole('region', { name: 'Traction diagram' });
  const first = diagram.getByRole('button', { name: /motor\.1 · M-417-1/ });
  await expect(first).toContainText('87 degC');
  await expect(first).toContainText('good · fresh');
  const end = view.getByLabel('Until (UTC, exclusive)');
  const cutoff = await end.inputValue();
  await first.focus();
  await page.keyboard.press('Enter');
  await expect(view.getByRole('article')).toHaveCount(2);
  await expect(view.getByRole('article').last()).toContainText('M-417-1');
  await button(view, 'Back to diagram').click();
  await expect(first).toBeFocused();
  await expect(view.getByRole('article')).toHaveCount(12);
  await expect(end).toHaveValue(cutoff);
  await expect(number).toHaveText('87');
  console.log(
    'Verified motor navigation and return at the original historical cutoff.',
  );
  project('delayed');
  await expect(motor).toContainText('Exact evidence · 1 of 1');
  const zoom = await read(page, () => button(view, 'Zoom in').click());
  expect(zoom.request.mode.start_at_ms).toBe('800');
  expect(zoom.payload.series[0]).toMatchObject({
    coverage: 'partial',
    samples: 170,
  });
  await expect(motor).toContainText('Incomplete history');
  const narrow = await read(page, () => button(view, 'Zoom in').click());
  const signal = narrow.payload.series[0];
  expect(signal).toMatchObject({ coverage: 'hot', samples: 127 });
  expect(
    Math.max(
      ...signal.buckets.flatMap((b) => (b.count ? [Number(b.max)] : [])),
    ),
  ).toBe(87);
  expect(narrow.payload.generation).not.toBe(fixed.payload.generation);
  await expect(view.getByText(/Projection restarted/)).toBeVisible();
  expect(signal.buckets.reduce((sum, b) => sum + b.excluded, 0)).toBe(1);
  await expect(motor.getByText(/Incomplete history/)).toHaveCount(0);
  await motor.getByText(/Exact evidence/).click();
  await read(page, () =>
    button(motor, 'Inspect this millisecond').nth(1).click(),
  );
  await expect(number).toHaveText('92');
  await expect(motor).toContainText('uncertain');
  await expect(motor).toContainText('2010 ms');
  await page.route(
    '**/telemetry/query',
    (route) => route.abort('connectionfailed'),
    { times: 1 },
  );
  await button(view, 'Refresh readings').click();
  await expect(view.getByText(/Connection interrupted/)).toBeVisible();
  await expect(view.locator('.measurement')).toHaveCount(0);
  await expect(diagram).toHaveCount(0);
  await expect(number).toHaveText('92', { timeout: 7500 });
  await expect(view.getByText('Paused', { exact: true })).toBeVisible();
  await read(page, () => button(view, 'Resume live').click());
  await expect(number).toHaveText('87');
  const denied = page.waitForResponse(
    (r) => r.url().endsWith(query) && r.status() === 403,
  );
  await access('revoke');
  await denied;
  await expect(page.getByText(/Access denied/)).toBeVisible();
  await expect(view).toHaveCount(0);
  await expect(page.locator('.measurement')).toHaveCount(0);
  await access('grant');
  console.log(
    'Coordinated monitor with 12 signals, incomplete then complete history, delayed uncertain reading, automatic recovery and revocation passed.',
    JSON.stringify({
      liveMs: live.elapsed,
      zoomMs: zoom.elapsed,
      secondZoomMs: narrow.elapsed,
    }),
  );
}
async function handover(page) {
  const live = await start(page, 420);
  const view = section(page);
  const motor = view.getByRole('article').first();
  expect(live.payload.series[0]).toMatchObject({
    asset_id: 'M-420-new',
    filtered: 1,
    samples: 0,
  });
  await expect(motor).toContainText('outside verified attribution');
  await expect(motor.locator('.measurement')).toHaveCount(0);
  await read(page, () => button(view, 'Pause').click());
  const from = '2026-01-15T11:59:59.998';
  const before = await range(page, from, '2026-01-15T12:00');
  expect(before.payload.series[0].asset_id).toBe('M-420-1');
  const after = await range(page, from, '2026-01-15T12:00:00.001');
  expect(after.payload.series[0].asset_id).toBe('M-420-new');
  await expect(motor).toContainText(
    'Window clipped at 2026-01-15 12:00:00.000 UTC',
  );
  await expect(motor).toContainText('Replaced M-420-1');
  await expect(motor.locator('.measurement')).toHaveCount(0);
  console.log(
    'Grouped evidence switched installations at the exact millisecond and excluded the earlier 99 degC reading.',
  );
}
export async function qualifyMonitor(openViewer, project, access) {
  const page = await openViewer();
  await history(page, project, access);
  await page.context().close();
  const replacement = await openViewer();
  await handover(replacement);
  await replacement.context().close();
  await qualifyLoad(openViewer, project);
}
