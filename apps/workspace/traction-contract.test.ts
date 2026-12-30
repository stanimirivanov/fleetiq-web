import { expect, test } from 'vitest';
import { instant, isDashboard, segment } from './traction-contract.ts';

test('validates versioned properties, maximum document width and safe path segments', () => {
  const panel = {
    label: 'Current',
    property_id: 'traction.current',
    version: 1,
  };
  const build = (count: number) => ({
    dashboard_id: 'traction',
    revision: 1,
    recorded_at_ms: 1000,
    actor_id: 'A',
    definition: {
      schema_version: 1,
      title: 'T',
      panels: Array(count).fill(panel),
    },
  });
  expect(isDashboard(build(20))).toBe(true);
  expect(isDashboard(build(21))).toBe(false);
  expect(isDashboard(build(0))).toBe(false);
  for (const key of ['.', '..', '\ud800', ' x', 'line\nbreak', ''])
    expect(segment(key)).toBe(false);
  expect(isDashboard({ ...build(1), revision: 0 })).toBe(false);
  expect(instant('9223372036854775807')).toContain('9223372036854775807');
});

test('only schema 2 requires and permits explicit panel widths', () => {
  const draft = (schema_version: number, width?: unknown) => ({
    dashboard_id: 'traction',
    revision: 2,
    recorded_at_ms: 1000,
    actor_id: 'A',
    definition: {
      schema_version,
      title: 'Drive',
      panels: [
        {
          label: 'Supply',
          property_id: 'voltage',
          version: 1,
          ...(width === undefined ? {} : { width }),
        },
      ],
    },
  });
  for (const width of ['wide', 'standard']) {
    expect(isDashboard(draft(2, width))).toBe(true);
    expect(isDashboard(draft(1, width))).toBe(false);
  }
  for (const width of [null, undefined, 'full', 1, { wide: null }])
    expect(isDashboard(draft(2, width))).toBe(false);
  expect(isDashboard(draft(3, 'wide'))).toBe(false);
});

test('equipment templates pin every position and signal and limit expansion', () => {
  const definition = {
    schema_version: 3,
    title: 'Drive',
    root_type: { id: 'locomotive', version: 1 },
    component_type: { id: 'motor', version: 2 },
    roles: [
      { id: 'motor.1', version: 1, required: true },
      { id: 'motor.2', version: 1, required: false },
    ],
    panels: [
      {
        label: 'Winding',
        property_id: 'motor.temperature',
        version: 1,
        width: 'wide',
        kind: 'integer',
        unit: 'degC',
        required: true,
      },
      {
        label: 'Running',
        property_id: 'running',
        version: 1,
        width: 'standard',
        kind: 'boolean',
        unit: '',
        required: false,
      },
    ],
  };
  const valid = (changes: object) =>
    isDashboard({
      dashboard_id: 'traction',
      revision: 4,
      actor_id: 'A',
      recorded_at_ms: 20,
      definition: { ...definition, ...changes },
    });
  expect(valid({})).toBe(true);
  const role = definition.roles[0];
  for (const invalid of [
    { roles: [] },
    { roles: [role, role] },
    { roles: [definition.roles[1]] },
    { root_type: { id: '..', version: 1 } },
    { panels: [{ ...definition.panels[0], kind: 'float' }] },
    { panels: [{ ...definition.panels[0], unit: null }] },
    {
      roles: Array.from({ length: 5 }, (_, i) => ({
        ...role,
        id: 'motor.' + i,
      })),
      panels: Array(17).fill(definition.panels[0]),
    },
  ])
    expect(valid(invalid)).toBe(false);
});

test('closed presentation matches layout and validates all display bands', () => {
  const layout = {
    schema_version: 2,
    title: 'Test',
    panels: [{ label: 'Winding', property_id: 'a', version: 1, width: 'wide' }],
  };
  const gauge = { type: 'gauge', min: -50, max: 100, warning: 0, critical: 90 };
  const catalogue = {
    schema_version: 4,
    layout,
    instructions: '',
    alerts: false,
    views: [gauge],
  };
  const valid = (changes: object) =>
    isDashboard({
      dashboard_id: 'traction',
      revision: 1,
      actor_id: 'A',
      recorded_at_ms: 0,
      definition: { ...catalogue, ...changes },
    });
  expect(valid({})).toBe(true);
  for (const bad of [
    { layout: catalogue },
    { views: [] },
    { views: [{ type: 'value', command: 'run' }] },
    { alerts: 1 },
    { instructions: 'a\nb' },
    { views: [{ ...gauge, critical: 0 }] },
    { views: [{ ...gauge, warning: 3.5 }] },
    { views: [{ ...gauge, max: 2147483648 }] },
  ])
    expect(valid(bad)).toBe(false);
});
