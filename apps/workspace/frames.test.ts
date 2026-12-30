import { expect, test } from 'vitest';
import { columns, decode, distinct, windowMode } from './frames.ts';

const asset = {
  id: 'M1',
  tenant_id: 'T',
  name: 'Motor',
  asset_type: { id: 'motor', version: 1 },
};
const cell = {
  asset,
  panel: { property_id: 'voltage', version: 1, label: 'V' },
};
const mode = windowMode(10, 12, 2);
const column = {
  start_at_ms: '10',
  end_at_ms: '11',
  min: null,
  max: null,
  count: 0,
  excluded: 0,
};
const series = {
  asset_id: 'M1',
  property_id: 'voltage',
  version: 1,
  kind: 'decimal',
  unit: 'V',
  coverage: 'hot',
  samples: 0,
  filtered: 0,
  changes: [],
  buckets: [column, { ...column, start_at_ms: '11', end_at_ms: '12' }],
};
const frame = {
  tenant_id: 'T',
  generation: '1',
  revision: '2',
  evaluated_at_ms: '1000',
  pending: false,
  series: [series],
};
test('coalesces by equipment and version and bounds resolution by pixels, span and signal count', () => {
  expect(
    distinct([cell, cell, { ...cell, asset: { ...asset, id: 'M2' } }]),
  ).toHaveLength(2);
  expect(columns(5000, 2, 1)).toBe(2);
  expect(columns(5000, 10000, 1)).toBe(64);
  expect(columns(300, 10000, 1)).toBeLessThan(columns(1500, 10000, 1));
  expect(columns(5000, 10000, 100)).toBeLessThanOrEqual(20);
  expect(() => windowMode(1, 1, 1)).toThrow();
  expect(() => windowMode(1, 604800002, 1)).toThrow();
});
test('rejects mixed scope, unexpected series, invented zero and gaps in bucket boundaries', () => {
  const read = (s: object) => decode({ ...frame, series: [s] }, [cell], mode);
  expect(read(series).series[0]?.buckets[0]?.min).toBeNull();
  for (const change of [
    { asset_id: 'M2' },
    { version: 2 },
    { samples: 1 },
    { coverage: 'current' },
    { buckets: [] },
    { buckets: [column, column] },
    { buckets: [{ ...column, min: '0' }, series.buckets[1]] },
  ]) {
    expect(() => read({ ...series, ...change })).toThrow();
  }
  expect(() => decode({ ...frame, tenant_id: 'X' }, [cell], mode)).toThrow();
  expect(() => decode(frame, [cell, cell], mode)).toThrow();
});
