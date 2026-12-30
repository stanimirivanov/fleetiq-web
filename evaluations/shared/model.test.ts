import { expect, test } from 'vitest';
import { initial, move, restore, trace } from './model.ts';

test('rejects duplicate or unknown panels and invalid titles', () => {
  const list = initial();
  for (const bad of [
    list.slice(1),
    [list[1], ...list.slice(1)],
    [{ id: 100, title: 'x' }, ...list.slice(1)],
    [{ id: 0, title: 23 }, ...list.slice(1)],
  ])
    expect(() => restore(JSON.stringify(bad))).toThrow();
  expect(move(list, 0, 1)[1]).toEqual(list[0]);
  expect(restore(JSON.stringify(list))).toEqual(list);
});
test('plot points are unique approximations and raw evidence stays exact', () => {
  const motor = trace('LOC-417', 59, 60)[0];
  expect(motor?.ys[40]).toBeNull();
  expect(motor?.ys[48]).toBe(118);
  expect(motor?.rows[48]?.[0]?.values[1]?.exact).toBe('118.00000000000000001');
  expect(new Set(motor?.xs).size).toBe(60);
  expect(trace('LOC-422', 59, 60)).toEqual([]);
});
