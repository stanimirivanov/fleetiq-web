import { expect, test } from 'vitest';
import { sample, workload } from './fleet.ts';

test('the reference replay is deterministic at a fixed instant and varies over time', () => {
  const first = sample('LOC-417', 0);
  expect(first).toEqual(sample('LOC-417', 0));
  expect(first).not.toEqual(sample('LOC-417', 1));
  expect(first.kind).toBe('frame');
  if (first.kind !== 'frame') throw Error('Missing frame');
  expect(first.signals).toHaveLength(100);
  expect(new Set(first.signals.map((s) => s.id)).size).toBe(100);
  expect(workload).toHaveLength(20);
  expect(new Set(workload.flatMap((p) => p.signals)).size).toBe(100);
  expect(first.signals.map((s) => s.id)).toEqual(
    workload.flatMap((p) => p.signals),
  );
  expect(sample('LOC-422', 0)).toEqual({ kind: 'denied' });
});

function first(vehicle: string, t: number, offset = 0) {
  const frame = sample(vehicle, t);
  const r = frame.kind === 'frame' && frame.signals[offset];
  if (!r) throw Error('Missing reading');
  return r;
}
test('four motors drop only their two groups and absent sensors have no value', () => {
  const frame = sample('LOC-418', 0);
  expect(frame.kind === 'frame' && frame.signals.length).toBe(90);
  expect(first('LOC-418', 0, 20).id).toBe('7.Temperature');
  expect(first('LOC-419', 0, 4)).toMatchObject({
    quality: 'unsupported',
    values: [],
    received: null,
  });
  expect(sample('unknown', 0)).toEqual({ kind: 'denied' });
});
test('a late sample keeps the motor at observation time', () => {
  const old = first('LOC-420', 29),
    next = first('LOC-420', 30);
  expect(old.component).toBe('LOC-420/1/A');
  expect(next.component).toBe('LOC-420/1/B');
  expect(old.received).toBeGreaterThan(next.time);
  expect(next.received).toBe(next.time + 100);
});
test('invalid, interrupted and corrected are distinct from zero', () => {
  expect(first('LOC-421', 43)).toMatchObject({
    quality: 'interrupted',
    values: [],
    received: null,
  });
  expect(first('LOC-421', 44).quality).toBe('valid');
  expect(first('LOC-417', 50, 1)).toMatchObject({
    quality: 'invalid',
    values: [],
  });
  const r = first('LOC-417', 48);
  expect(r.values).toHaveLength(2);
  expect(r.values[1]).toEqual({
    revision: 2,
    exact: '118.00000000000000001',
    recorded: r.time + 2500,
  });
  expect(sample('LOC-417', 54)).toMatchObject({
    alert: { acknowledged: false },
  });
  expect(sample('LOC-417', 55)).toMatchObject({
    alert: { active: true, acknowledged: true },
  });
  expect(() => sample('LOC-417', -1)).toThrow(RangeError);
});
