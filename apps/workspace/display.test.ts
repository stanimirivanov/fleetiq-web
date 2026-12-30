import { expect, test } from 'vitest';
import { alternate, zoned } from './display.ts';

test('rounds only the derived temperature without a binary floating point conversion', () => {
  expect(alternate('118.00000000000000001', '°C', '°F')).toBe('244.40');
  expect(alternate('9.007199254740993e15', '°C', '°F')).toBe(
    '16212958658533819.40',
  );
  expect(alternate('-40', '°F', '°C')).toBe('-40.00');
  expect(alternate('31', 'degF', '°C')).toBe('-0.56');
  for (const v of [null, '', 'true', '"2"', '1e999999', '0x1'])
    expect(alternate(v, '°C', '°F')).toBeUndefined();
  for (const u of ['°F', 'V', null])
    expect(alternate('1', u, '°F')).toBeUndefined();
  expect(alternate('1', '°C', 'source')).toBeUndefined();
});
test('local display identifies the zone and DST offset and falls back to canonical evidence', () => {
  expect(zoned('1791277200000', 'America/New_York')).toContain(
    '05:00:00.000 GMT-04:00',
  );
  expect(zoned('0', 'America/New_York')).toContain('19:00:00.000 GMT-05:00');
  expect(zoned('0', 'Asia/Kolkata')).toContain('05:30:00.000 GMT+05:30');
  for (const zone of ['UTC', 'invalid'])
    expect(zoned('0', zone)).toBeUndefined();
  expect(zoned('9223372036854775807', 'Asia/Kolkata')).toBeUndefined();
});
