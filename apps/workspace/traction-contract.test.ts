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
