import { expect, test } from 'vitest';
import { motorTemplate } from '../../scenarios/equipment.ts';
import { grafana } from './grafana.ts';

const digest = 'a'.repeat(64);
const release = {
  format: 1,
  dashboard_id: 'traction',
  publisher: 'rail',
  revision: 3,
  definition: motorTemplate,
};
test('exports published role order and panel widths without binding a data source to FleetIQ', () => {
  const source = structuredClone(release);
  const result = grafana(source, digest);
  expect(result).toEqual(grafana(release, digest));
  expect(source).toEqual(release);
  const dashboard = result.dashboard;
  expect(dashboard.title).toBe('Traction motors · rail r3 · Layout only');
  expect(dashboard.description).toContain(digest);
  expect(dashboard.panels).toHaveLength(13);
  expect(dashboard.panels[0]).toMatchObject({
    type: 'text',
    title: 'Layout only · No telemetry connection',
    gridPos: { x: 0, y: 0, w: 24, h: 3 },
  });
  expect(dashboard.panels[1]).toMatchObject({
    type: 'stat',
    id: 2,
    title: 'motor.1 · Winding temperature (degC)',
    gridPos: { x: 0, y: 3, w: 12, h: 8 },
  });
  expect(dashboard.panels[2]?.gridPos).toEqual({ x: 12, y: 3, w: 12, h: 8 });
  expect(dashboard.panels[3]?.gridPos).toEqual({ x: 0, y: 11, w: 12, h: 8 });
  expect(dashboard.panels.at(-1)).toMatchObject({
    description:
      'motor.6 v1 (optional) · electrical.voltage v1 (optional) · integer · No telemetry connection',
  });
  for (const panel of dashboard.panels.slice(1))
    expect(panel.targets).toEqual([{ refId: 'A', hide: true }]);
  expect(JSON.stringify(dashboard)).not.toMatch(
    /https?:|tenant_id|asset_id|authorization|binding_id|rawSql|expr"|\$|\[\[/i,
  );
});

test('maps gauges, trends and tables and names native-only features before saving', () => {
  const panel = motorTemplate.panels[0];
  if (!panel) throw Error('Missing fixture');
  const views = [
    { type: 'gauge', min: -20, warning: 65, critical: 90, max: 120 },
    { type: 'time_series' },
    { type: 'table' },
    { type: 'status' },
    { type: 'timeline' },
  ];
  const layout = {
    ...motorTemplate,
    roles: motorTemplate.roles.slice(0, 2),
    panels: views.map((_, i) => ({
      ...panel,
      width: i === 1 ? 'wide' : 'standard',
    })),
  };
  const definition = {
    schema_version: 4,
    layout,
    views,
    alerts: true,
    instructions: 'Internal procedures',
  };
  const { dashboard, losses } = grafana({ ...release, definition }, digest);
  expect(dashboard.panels.slice(1, 6).map((p) => p.type)).toEqual([
    'gauge',
    'timeseries',
    'table',
    'text',
    'text',
  ]);
  expect(dashboard.panels[0]).toMatchObject({
    type: 'text',
    title: 'Layout only · No telemetry connection',
    gridPos: { x: 0, y: 0, w: 24, h: 3 },
  });
  expect(dashboard.panels[1]).toMatchObject({
    fieldConfig: {
      defaults: {
        min: -20,
        max: 120,
        thresholds: {
          mode: 'absolute',
          steps: [{ value: null }, { value: 65 }, { value: 90 }],
        },
      },
    },
  });
  expect(dashboard.panels[2]?.gridPos).toEqual({ x: 0, y: 11, w: 24, h: 8 });
  expect(dashboard.panels[3]?.gridPos).toEqual({ x: 0, y: 19, w: 12, h: 8 });
  expect(dashboard.panels[6]?.gridPos).toEqual({ x: 0, y: 35, w: 12, h: 8 });
  expect(dashboard.panels[4]).toMatchObject({
    options: { mode: 'markdown', content: expect.stringMatching(/Status/) },
  });
  expect(JSON.stringify(dashboard)).not.toContain('Internal procedures');
  expect(losses.join(' ')).toMatch(/alert/i);
  expect(losses.join(' ')).toMatch(/instructions/i);
  expect(losses.join(' ')).toContain('Status');
  expect(losses.join(' ')).toContain('Event timeline');
});

test('rejects unsafe interpolated or nonportable metadata and oversized expansions', () => {
  const panel = motorTemplate.panels[0];
  if (!panel) throw Error('Missing fixture');
  for (const field of [
    '[[tenant]]',
    '$__user',
    '<img>',
    '[link](https://example.test)',
    '\\n',
    '\u202e',
  ]) {
    for (const definition of [
      { ...motorTemplate, title: field },
      { ...motorTemplate, roles: [{ id: field, version: 1, required: true }] },
      ...['unit', 'property_id', 'label'].map((key) => ({
        ...motorTemplate,
        panels: [{ ...panel, [key]: field }],
      })),
    ])
      expect(() => grafana({ ...release, definition }, digest)).toThrow();
  }
  expect(() =>
    grafana(
      {
        ...release,
        definition: { ...motorTemplate, panels: Array(14).fill(panel) },
      },
      digest,
    ),
  ).toThrow();
  expect(() => grafana({ ...release, tenant_id: 'south' }, digest)).toThrow();
  expect(() => grafana(release, 'invalid')).toThrow();
});
