import { expect } from '@playwright/test';

const dashboard = '/api/v1/tenants/north/dashboards/traction';
const signals = [
  {
    panel: {
      label: 'Supply voltage',
      property_id: 'electrical.voltage',
      version: 1,
    },
    expected: {
      value: { kind: 'integer', value: '750' },
      quality: 'good',
      source_unit: 'volt',
      event_at_ms: '1000',
    },
  },
  {
    panel: {
      label: 'Winding temperature',
      property_id: 'motor.temperature',
      version: 1,
    },
    expected: {
      value: { kind: 'integer', value: '83' },
      quality: 'uncertain',
      source_unit: 'degC',
      event_at_ms: '1100',
    },
  },
];
const panels = signals.map((signal) => signal.panel);
export const properties = signals.map(({ panel, expected }) => ({
  id: panel.property_id,
  version: panel.version,
  name: panel.label,
  value_kind: expected.value.kind,
  canonical_unit: expected.source_unit,
}));
const first = {
  schema_version: 1,
  title: 'Supply',
  panels: panels.slice(0, 1),
};
const latest = { schema_version: 1, title: 'Traction monitoring', panels };

export async function author(admin, dense = false) {
  const definition20 = {
    ...latest,
    schema_version: 2,
    panels: Array.from({ length: 20 }, (_, i) => ({
      ...panels[i % 2],
      label: 'Position ' + (i + 1),
      width: 'standard',
    })),
  };
  for (const [index, definition] of [
    first,
    dense ? definition20 : latest,
  ].entries()) {
    const revision = index + 1;
    const receipt = await admin.evaluate(
      async ({ path, definition }) => {
        const result = await fetch(path, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'X-FleetIQ-CSRF': '1',
          },
          body: JSON.stringify(definition),
        });
        return { status: result.status, body: await result.json() };
      },
      { path: `${dashboard}/revisions/${revision}`, definition },
    );
    expect(receipt).toEqual({ status: 200, body: { revision } });
  }
  console.log('Installer saved two traction revisions.');
}

function response(page, path) {
  return page.waitForResponse((r) => new URL(r.url()).pathname === path);
}
function utc(ms) {
  return (
    new Date(Number(ms)).toISOString().slice(0, -1).replace('T', ' ') + ' UTC'
  );
}

export async function verifyDashboard(page) {
  const prior = await page.evaluate(
    async (path) => (await fetch(path)).json(),
    dashboard + '/revisions/1',
  );
  expect(prior).toMatchObject({
    revision: 1,
    actor_id: 'installer',
    definition: first,
  });
  const [document, readings] = await Promise.all([
    response(page, dashboard),
    Promise.all(
      panels.map((p) =>
        response(
          page,
          `/api/v1/tenants/north/assets/engine-north/properties/${p.property_id}/versions/${p.version}/current`,
        ),
      ),
    ),
    page.getByRole('button', { name: 'Open traction for Unit north' }).click(),
  ]);
  expect(document.status()).toBe(200);
  expect(await document.json()).toMatchObject({
    revision: 2,
    actor_id: 'installer',
    definition: latest,
  });
  await expect(page.getByRole('heading', { name: latest.title })).toBeVisible();
  await expect(page.getByText('Revision 2', { exact: true })).toBeVisible();
  const cards = page.getByRole('article');
  await expect(cards).toHaveCount(panels.length);
  for (const [i, panel] of panels.entries()) {
    expect(readings[i].status()).toBe(200);
    const data = await readings[i].json();
    expect(data.items).toHaveLength(1);
    const { change, freshness } = data.items[0];
    expect(change).toMatchObject({
      tenant_id: 'north',
      asset_id: 'engine-north',
      property_id: panel.property_id,
      property_version: panel.version,
      event_time_basis: 'device_recorded',
      ...signals[i].expected,
    });
    expect(freshness).toBe('stale');
    const card = cards.nth(i);
    await expect(card.getByRole('heading')).toHaveText(panel.label);
    await expect(card.locator('code')).toHaveText(
      `${change.property_id} · v${change.property_version}`,
    );
    await expect(card.locator('.measurement strong')).toHaveText(
      change.value.value,
    );
    await expect(card.locator('.measurement span')).toHaveText(
      change.source_unit,
    );
    await expect(card.locator('.flags span')).toHaveText([
      change.quality,
      freshness,
    ]);
    await expect(card.locator('dd')).toHaveText([
      utc(change.event_at_ms),
      'device recorded',
      utc(data.evaluated_at_ms),
    ]);
  }
  console.log(
    'Viewer reopened the saved revision. Both readings match platform evidence.',
  );
}
