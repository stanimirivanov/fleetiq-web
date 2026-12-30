import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, onTestFinished, test } from 'vitest';
import { stage, verify } from './bundle.mjs';

const source = '1'.repeat(40);
const pin = { source, platform: '2'.repeat(40), contract: '3'.repeat(64) };
function fixture() {
  const temp = mkdtempSync(join(tmpdir(), 'fleetiq-release-'));
  onTestFinished(() => rmSync(temp, { recursive: true, force: true }));
  const input = join(temp, 'dist');
  const dir = join(temp, 'workspace');
  mkdirSync(input + '/assets', { recursive: true });
  writeFileSync(
    input + '/index.html',
    '<script src="/assets/index-a.js"></script><link href="/assets/index-b.css">',
  );
  for (const name of ['index-a.js', 'index-b.css'])
    writeFileSync(input + '/assets/' + name, 'demo');
  return { input, dir };
}
test('checks a standalone artifact against its external digest and intended route', () => {
  const { input, dir } = fixture();
  const digest = stage(input, dir, 'workspace', pin);
  expect(verify(dir, 'workspace', digest).manifest).toMatchObject({
    ...pin,
    path: '/',
  });
  expect(() => verify(dir, 'studio', digest)).toThrow();
  expect(() => verify(dir, 'workspace', '0'.repeat(64))).toThrow();
  expect(() => stage(input, dir + '2', 'studio', pin)).toThrow();
  expect(() =>
    stage(input, dir + '3', 'workspace', { ...pin, source: 'main' }),
  ).toThrow();
});
test.each([
  'missing',
  'extra',
  'changed',
  'link',
  'metadata',
  'empty directory',
])('rejects %s content before serving', (mode) => {
  const { input, dir } = fixture();
  const digest = stage(input, dir, 'workspace', pin);
  const script = dir + '/files/assets/index-a.js';
  if (mode === 'missing' || mode === 'link') unlinkSync(script);
  if (mode === 'link') symlinkSync(input + '/assets/index-a.js', script);
  if (mode === 'extra') writeFileSync(dir + '/files/.env', '');
  if (mode === 'changed') writeFileSync(script, 'changed');
  if (mode === 'metadata') writeFileSync(dir + '/manifest.json', '{}');
  if (mode === 'empty directory') mkdirSync(dir + '/other');
  expect(() => verify(dir, 'workspace', digest)).toThrow();
});
