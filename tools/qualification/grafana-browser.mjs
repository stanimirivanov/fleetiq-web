// Executed inside the disposable Grafana network namespace.
import { readFileSync } from 'node:fs';
import { chromium, expect } from '@playwright/test';

const layouts = JSON.parse(readFileSync(0, 'utf8'));
expect(layouts).toHaveLength(2);
const browser = await chromium.launch();
const baseURL = 'http://127.0.0.1:3000';
const page = await browser.newPage({
  baseURL,
  viewport: { width: 1480, height: 2200 },
});
page.setDefaultTimeout(7500);
const api = page.request;
let queries = 0;
page.on('request', (request) => {
  const { pathname } = new URL(request.url());
  if (
    pathname.startsWith('/api/ds/query') ||
    pathname.startsWith('/api/datasources/proxy/')
  )
    queries++;
});

async function checkImport(dashboard) {
  const saved = await api.post('/api/dashboards/db', {
    data: { dashboard, overwrite: false },
  });
  expect(saved.ok()).toBe(true);
  const { uid, url } = await saved.json();
  expect(uid).toBeTruthy();
  const path = '/api/dashboards/uid/' + uid;
  const stored = (await (await api.get(path)).json()).dashboard;
  expect(stored).toMatchObject({
    title: dashboard.title,
    description: dashboard.description,
    panels: dashboard.panels,
  });
  for (const [i, panel] of stored.panels.entries())
    expect(panel.targets).toEqual(dashboard.panels[i].targets);
  await page.goto(url);
  for (const { title } of dashboard.panels)
    await expect(page.getByText(title, { exact: true })).toBeVisible({
      timeout: 7500,
    });
  await expect(
    page.getByText(
      'Open FleetIQ for readings, quality, freshness and alert decisions.',
      { exact: true },
    ),
  ).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByText(/^-?\d+(?:\.\d+)?$/)).toHaveCount(0);
  await expect(
    page.getByText(
      /Panel plugin not found|An unexpected error happened|Plugin error/i,
    ),
  ).toHaveCount(0);
  expect(queries).toBe(0);
  const screenshot = process.env.CAPTURE
    ? (await page.screenshot()).toString('base64')
    : undefined;
  expect((await api.delete(path)).ok()).toBe(true);
  expect((await api.get(path)).status()).toBe(404);
  return screenshot;
}

try {
  await expect
    .poll(
      async () =>
        (await api.get('/api/health').catch(() => undefined))?.status(),
      { timeout: 30000 },
    )
    .toBe(200);
  const { version } = await (await api.get('/api/health')).json();
  expect(version).toBe('13.4.1');
  const login = await api.post('/login', {
    data: { user: 'admin', password: process.env.GF_SECURITY_ADMIN_PASSWORD },
  });
  expect(login.ok()).toBe(true);
  const captures = [];
  for (const json of layouts)
    captures.push(await checkImport(JSON.parse(json)));
  process.stdout.write(JSON.stringify({ version, queries, captures }));
} finally {
  await browser.close();
}
