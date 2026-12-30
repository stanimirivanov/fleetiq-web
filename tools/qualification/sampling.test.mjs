import { expect, test } from 'vitest';
import { day, progress, report } from './sampling.mjs';

test('latency distributions keep misses and reject absent observations', () => {
  expect(report([5, 2, 1, 1, 100], 5)).toEqual({
    count: 5,
    p50: 2,
    p95: 100,
    max: 100,
    target: 5,
    over: 1,
  });
  for (const input of [[], [-1], [NaN], [Infinity]])
    expect(() => report(input, 100)).toThrow();
});
test('duration never certifies a short or interrupted workload', () => {
  expect(progress(day - 1, 50, 0)).toBe('partial');
  expect(progress(day, 50, 0)).toBe('duration reached');
  expect(() => progress(day, 49, 0)).toThrow();
  expect(() => progress(day, 50, 1)).toThrow();
});
