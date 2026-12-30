import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { evaluate } from './evidence.mjs';

const read = (file) => readFileSync('docs/architecture/' + file, 'utf8');
const candidate = JSON.parse(read('m08-record.json'));
const log = read('m08-local.jsonl');
const check = (record) => evaluate(record, candidate.candidate, log);
function complete() {
  const record = structuredClone(candidate);
  for (const key of Object.keys(record.installed)) {
    record.installed[key] = {
      decision: 'accepted',
      reference: 'https://example.test/fixture/' + key,
      owner: 'test owner',
      candidate: record.candidate,
    };
  }
  Object.assign(record.installed.soak, {
    durationMs: 86400000,
    restarts: 0,
    memoryReviewed: true,
    failures: 0,
  });
  return record;
}
test('holds the real candidate and accepts a complete synthetic decision set', () => {
  expect(check(candidate)).toEqual([
    'targets',
    'security',
    'accessibility',
    'load',
    'soak',
    'routing',
    'rollback',
    'admission',
  ]);
  expect(check(complete())).toEqual([]);
});
test('keeps negative and missing decisions visible', () => {
  const record = complete();
  record.installed.security.decision = 'failed';
  record.installed.load = null;
  expect(check(record)).toEqual(['security', 'load']);
});
test('rejects stale inputs, invalid release decisions and partial duration', () => {
  for (const alter of [
    (r) => {
      r.candidate.web = 'c'.repeat(40);
    },
    (r) => {
      r.installed.rollback.candidate = {
        ...r.candidate,
        studio: 'd'.repeat(64),
      };
    },
    (r) => {
      r.installed.soak.durationMs = 86399999;
    },
    (r) => {
      r.installed.soak.restarts = 1;
    },
    (r) => {
      r.installed.soak.memoryReviewed = false;
    },
    (r) => {
      delete r.installed.targets;
    },
    (r) => {
      r.installed.security.reference = '';
    },
    (r) => {
      r.installed.admission.decision = 'pending';
    },
    (r) => {
      r.localSha256 = '0'.repeat(64);
    },
  ]) {
    const record = complete();
    alter(record);
    expect(() => check(record)).toThrow();
  }
});

test('rejects inconsistent observations even when the file digest is updated', () => {
  for (const mutate of [
    (rows) => {
      rows[0].prior.web = rows[0].candidate.web;
    },
    (rows) => {
      rows.find((r) => r.visibleMs).visibleMs.over = 1;
    },
    (rows) => {
      rows.find((r) => r.panels).panels = 10;
    },
    (rows) => {
      rows.find((r) => r.latencyMs).failures = 1;
    },
    (rows) => {
      rows.find((r) => r.queries).faults = 1;
    },
    (rows) => {
      rows.splice(1, 1);
    },
  ]) {
    const rows = log
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));
    mutate(rows);
    const changed = rows.map((r) => JSON.stringify(r)).join('\n');
    const record = complete();
    record.localSha256 = createHash('sha256').update(changed).digest('hex');
    expect(() => evaluate(record, candidate.candidate, changed)).toThrow();
  }
});
