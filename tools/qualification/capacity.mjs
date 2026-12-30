import assert from 'node:assert/strict';
import {
  availableParallelism,
  cpus,
  platform,
  release,
  totalmem,
} from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { expect } from '@playwright/test';
import { measure } from './load.mjs';
import { day, progress, report } from './sampling.mjs';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const monitor = (page) =>
  page.getByRole('region', { name: 'Telemetry monitor' });
const readings = (page) => monitor(page).locator('.measurement strong');
const output = (data) => console.log('Capacity', JSON.stringify(data));
async function batches(count, work) {
  const results = [];
  for (let i = 0; i < count; i += 5) {
    results.push(
      ...(await Promise.all(
        Array.from({ length: Math.min(count - i, 5) }, (_, n) => work(i + n)),
      )),
    );
  }
  return results;
}
async function live(page) {
  await expect(monitor(page).getByText('Live', { exact: true })).toBeVisible({
    timeout: 15000,
  });
  await expect(readings(page)).toHaveCount(20);
}

async function start(page) {
  const tenant = page.getByLabel('Tenant', { exact: true });
  await expect(tenant).toBeEnabled();
  const first = await page.evaluate(() => performance.now());
  await tenant.selectOption('north');
  const open = button(page, 'Open traction for Unit north');
  // During a shift change the load assets can precede the engine.
  for (let i = 0; i < 2; i++) {
    const next = button(page, 'Next assets');
    await open.or(next).first().waitFor();
    if (await open.isVisible()) break;
    const firstRow = await page.locator('tbody tr').first().elementHandle();
    await next.click();
    await firstRow.waitForElementState('hidden');
  }
  await open.click();
  await expect(page.locator('.measurement strong')).toHaveCount(20, {
    timeout: 15000,
  });
  const begin = performance.now();
  await button(page, 'Start live').click();
  await live(page);
  const elapsed = performance.now() - begin;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  return { page, cdp, first, elapsed };
}

async function zoom(page) {
  const view = monitor(page);
  const paused = () => view.getByText('Paused', { exact: true }).waitFor();
  await button(view, 'Pause').click();
  await paused();
  await view.getByLabel('From (UTC)').fill('1970-01-01T00:00:00.000');
  await view
    .getByLabel('Until (UTC, exclusive)')
    .fill('1970-01-01T00:00:04.000');
  await button(view, 'Apply range').click();
  await paused();
  const start = performance.now();
  await button(view, 'Zoom in').click();
  await paused();
  await expect(readings(page).first()).toHaveText('751');
  const elapsed = performance.now() - start;
  await button(view, 'Resume live').click();
  await live(page);
  return elapsed;
}
async function recovery(page) {
  await page.context().setOffline(true);
  try {
    await monitor(page)
      .getByText(/Connection interrupted/)
      .waitFor();
    await expect(readings(page)).toHaveCount(0);
  } finally {
    await page.context().setOffline(false);
  }
  await live(page);
  await expect(readings(page).first()).toHaveText('751');
}
async function memory(viewers) {
  const samples = await Promise.all(
    viewers.map(async ({ page, cdp, lastRefresh }) => {
      assert(performance.now() - lastRefresh() < 10000);
      await live(page);
      const { metrics } = await cdp.send('Performance.getMetrics');
      return metrics.find((m) => m.name === 'JSHeapUsedSize').value;
    }),
  );
  return {
    totalJsHeap: samples.reduce((a, b) => a + b, 0),
    maxJsHeap: Math.max(...samples),
    driverRss: process.memoryUsage().rss,
  };
}

export async function qualifyCapacity(openViewer, project, soak) {
  output({
    host: cpus()[0].model,
    logical: availableParallelism(),
    os: platform() + ' ' + release(),
    ram: totalmem(),
    network: 'HTTPS loopback',
    panels: 20,
    distinctPerDashboard: 2,
    signalsPerQuery: 100,
  });
  let faults = 0,
    limited = 0,
    otherErrors = 0,
    rotations = 0,
    queries = 0;
  const viewers = [];
  async function signIn() {
    const page = await openViewer();
    const fault = () => faults++;
    page.on('crash', fault);
    page.on('pageerror', fault);
    // Tenant selection pushes a history entry in the existing document.
    // Count document loads, not same-document navigations.
    page.on('load', fault);
    let refreshed = -Infinity;
    page.on('response', (reply) => {
      if (!reply.url().endsWith('/telemetry/query')) return;
      queries++;
      if (reply.status() === 429) limited++;
      else if (reply.status() !== 200) otherErrors++;
      else {
        const query = reply.request().postDataJSON();
        if (query.mode.type === 'live' && query.targets.length === 2)
          refreshed = performance.now();
      }
    });
    return { ...(await start(page)), lastRefresh: () => refreshed };
  }
  async function replace(i) {
    const next = await signIn();
    await viewers[i].page.context().close();
    viewers[i] = next;
  }
  try {
    const sessions = await batches(50, signIn);
    viewers.push(...sessions);
    output({
      sessions: viewers.length,
      firstMs: report(
        viewers.map((v) => v.first),
        3000,
      ),
      switchMs: report(
        viewers.map((v) => v.elapsed),
        1000,
      ),
    });
    project('load');
    const burst = () =>
      measure(
        viewers.map((v) => v.page),
        true,
        1,
      );
    await burst();
    const before = performance.now();
    project('update');
    const projected = performance.now();
    const visible = await Promise.all(
      viewers.map(async ({ page }) => {
        await page.waitForFunction(
          () =>
            document.querySelector('.measurement strong')?.textContent ===
            '751',
        );
        return performance.now() - projected;
      }),
    );
    output({
      projectionMs: Math.round(projected - before),
      visibleMs: report(visible, 2000),
    });
    output({
      zoomMs: report(await batches(10, (i) => zoom(viewers[i].page)), 1000),
    });
    await recovery(viewers[0].page);
    output({ recovery: true });
    const started = performance.now();
    const duration = soak ? day : 30000;
    let lastSample = 0;
    let nextShift = 7 * 3600000;
    for (;;) {
      const elapsed = Math.floor(performance.now() - started);
      assert(elapsed - lastSample < 120000, 'Sampling interrupted');
      lastSample = elapsed;
      const heap = await memory(viewers);
      if (faults) output({ faults, queries, limited, otherErrors });
      const state = progress(elapsed, viewers.length, faults);
      output({
        elapsed,
        state,
        rotations,
        queries,
        limited,
        otherErrors,
        faults,
        ...heap,
      });
      assert.equal(otherErrors, 0);
      if (elapsed >= duration) break;
      await delay(Math.min(soak ? 60000 : 10000, duration - elapsed));
      if (performance.now() - started >= nextShift) {
        // Replace one batch at a time before the platform's eight-hour expiry.
        await batches(50, replace);
        rotations++;
        nextShift += 7 * 3600000;
      }
      await burst();
    }
    if (!soak) {
      await replace(0);
      await live(viewers[0].page);
      output({ shiftRehearsed: true });
    }
    assert.equal(faults + otherErrors, 0);
    output({
      finished: true,
      mode: soak ? '24h service with shift changes' : 'short sample',
      installed: false,
    });
  } finally {
    await Promise.all(viewers.map((v) => v.page.context().close()));
  }
}
