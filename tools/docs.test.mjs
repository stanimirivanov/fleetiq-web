import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';

const read = (path) => readFileSync(path, 'utf8');

test('local Markdown references resolve from the project index', () => {
  const pending = new Set([resolve('README.md')]);
  for (const path of pending) {
    for (const [, target] of read(path).matchAll(
      /\]\(([^)#\s]+)(?:#[^)]*)?\)/g,
    )) {
      if (!target.startsWith('https://') && target.endsWith('.md')) {
        pending.add(resolve(dirname(path), target));
      }
    }
  }
  for (const path of [
    'vision',
    'personas-and-workflows',
    'dashboard-requirements',
    'telemetry-semantics',
    'authoring-and-distribution',
    'release-scope',
  ]) {
    assert.ok(
      pending.has(resolve('docs/product', path + '.md')),
      'Unlinked: ' + path,
    );
  }
});

test('release plan has an ordered exit condition for every milestone', () => {
  const milestones = read('docs/product/release-scope.md')
    .split(/^## M(?=\d\d - )/m)
    .slice(1);
  assert.equal(milestones.length, 11);
  for (const [index, section] of milestones.entries()) {
    assert.equal(section.slice(0, 2), String(index).padStart(2, '0'));
    assert.ok(section.split('\n\n')[1]?.trim());
  }
});
