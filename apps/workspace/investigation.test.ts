import { expect, test } from 'vitest';
import { fragment, type Investigation, parse } from './investigation.ts';

const v: Investigation = {
  tenant: 'West',
  asset: 'Loc 6',
  revision: 1,
  start: 100,
  end: 500,
  known: 300,
  cursor: 350,
  focus: [2, 'motor', 'M3'],
};
test('investigations are canonical bounded selection tuples', () => {
  expect(parse(fragment(v))).toEqual(v);
  const pinned = { ...v, generation: 7 };
  expect(parse(fragment(pinned))).toEqual(pinned);
  expect(parse(fragment({ ...v, generation: 0 }))).toBeUndefined();
  for (const bad of [
    { tenant: '..' },
    { asset: '' },
    { cursor: 500 },
    { cursor: 99 },
    { start: 500 },
    { end: 604800101 },
    { known: 0 },
    { revision: 1.2 },
    { revision: 4294967296 },
    { focus: [20, null, 'M'] },
    { focus: [0, 'x', '..'] },
  ])
    expect(parse(fragment({ ...v, ...bad } as Investigation))).toBeUndefined();
  for (const bad of [
    '#investigation=%zz',
    fragment(v) + 'x',
    fragment(v).replace('%5B1', '%5B2'),
    fragment(v).replace('West', 'West%22%2C%22extra'),
    fragment(v) + 'x'.repeat(8192),
  ])
    expect(parse(bad)).toBeUndefined();
});
