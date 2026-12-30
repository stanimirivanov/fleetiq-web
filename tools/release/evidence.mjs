import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { products, verify } from './bundle.mjs';

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const gates = [
  'targets',
  'security',
  'accessibility',
  'load',
  'soak',
  'routing',
  'rollback',
  'admission',
];
function localEvidence(log, expected) {
  const [header, ...rows] = log
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  assert.deepEqual(header.candidate, expected);
  assert(Date.parse(header.end) > Date.parse(header.start));
  assert.equal(header.selections, 5);
  assert.match(header.prior.web, /^[a-f0-9]{40}$/);
  assert.notEqual(header.prior.web, expected.web);
  for (const app of products) {
    assert.match(header.prior[app], /^[a-f0-9]{64}$/);
    assert.notEqual(header.prior[app], expected[app]);
  }
  const host = rows.find((r) => r.host);
  assert(
    host?.network &&
      host.ram > 0 &&
      host.logical > 0 &&
      host.panels === 20 &&
      host.distinctPerDashboard === 2 &&
      host.signalsPerQuery === 100,
  );
  assert.deepEqual(header.journeys, [
    'viewer',
    'studio',
    'equipment',
    'distribution',
  ]);
  const cases = rows.filter((r) => r.engine);
  assert.equal(cases.length, 54);
  for (const engine of ['chromium', 'firefox', 'webkit']) {
    for (const [width, height] of [
      [1024, 768],
      [1366, 768],
      [1920, 1080],
      [2560, 1440],
      [3840, 2160],
    ]) {
      for (const product of width === 1024
        ? ['Workspace']
        : ['Workspace', 'Studio']) {
        for (const theme of ['light', 'dark']) {
          const row = cases.find(
            (r) =>
              r.engine === engine &&
              r.product === product &&
              r.width === width &&
              r.height === height &&
              r.colorScheme === theme,
          );
          assert(row?.version && row.interactionMs >= 0 && row.setupMs >= 0);
        }
      }
    }
  }
  const samples = rows.filter((r) => r.latencyMs);
  assert(samples.length >= 2);
  for (const s of samples) {
    assert(
      s.sessions === 50 &&
        s.signals === 100 &&
        s.concurrency === 50 &&
        s.completed === 50 &&
        s.failures === 0 &&
        s.errors.length === 0,
    );
  }
  for (const [name, count, target] of [
    ['firstMs', 50, 3000],
    ['switchMs', 50, 1000],
    ['zoomMs', 10, 1000],
    ['visibleMs', 50, 2000],
  ]) {
    const metric = rows.find((r) => r[name])?.[name];
    assert(
      metric?.count === count &&
        metric.target === target &&
        metric.p50 >= 0 &&
        metric.p95 >= metric.p50 &&
        metric.max >= metric.p95 &&
        metric.over === 0 &&
        metric.max <= target,
    );
  }
  const points = rows.filter((r) => r.totalJsHeap);
  assert(points.length >= 2 && points.at(-1).elapsed >= 30000);
  assert(
    points.every(
      (r, i) =>
        r.otherErrors === 0 &&
        r.faults === 0 &&
        r.totalJsHeap >= r.maxJsHeap &&
        r.maxJsHeap > 0 &&
        r.driverRss > 0 &&
        Number.isInteger(r.limited) &&
        r.limited >= 0 &&
        r.queries >= r.limited &&
        (i === 0
          ? r.elapsed === 0
          : r.elapsed > points[i - 1].elapsed &&
            r.queries > points[i - 1].queries &&
            r.limited >= points[i - 1].limited),
    ),
  );
  assert.equal(points.length, samples.length);
  assert(
    rows.some((r) => r.recovery === true) &&
      rows.some((r) => r.shiftRehearsed === true),
  );
  assert(rows.at(-1).finished === true && rows.at(-1).installed === false);
}

// Record integrity only. Deployment validates the referenced decisions and
// their authority independently before any release action.
export function evaluate(record, expected, log) {
  assert.deepEqual(record.candidate, expected);
  for (const id of [expected.web, expected.platform])
    assert.match(id, /^[a-f0-9]{40}$/);
  for (const digest of [
    expected.contract,
    expected.server,
    ...products.map((p) => expected[p]),
  ])
    assert.match(digest, /^[a-f0-9]{64}$/);
  assert.equal(record.localSha256, hash(log));
  localEvidence(log, expected);
  assert.deepEqual(Object.keys(record.installed).sort(), gates.toSorted());
  return gates.filter((name) => {
    const evidence = record.installed[name];
    if (evidence === null) return true;
    assert.deepEqual(evidence.candidate, expected);
    assert.equal(typeof evidence.owner, 'string');
    assert(evidence.owner.trim());
    assert.equal(new URL(evidence.reference).protocol, 'https:');
    if (evidence.decision === 'failed') return true;
    assert.equal(evidence.decision, 'accepted');
    if (name === 'soak') {
      assert(
        Number.isSafeInteger(evidence.durationMs) &&
          evidence.durationMs >= 86400000,
      );
      assert.equal(evidence.restarts, 0);
      assert.equal(evidence.failures, 0);
      assert.equal(evidence.memoryReviewed, true);
    }
    return false;
  });
}

if (import.meta.main) {
  const [root, binary, web, platform, openapi] = process.argv.slice(2);
  const record = JSON.parse(
    readFileSync('docs/architecture/m08-record.json', 'utf8'),
  );
  const expected = {
    web,
    platform,
    contract: hash(readFileSync(openapi)),
    server: hash(readFileSync(binary)),
  };
  for (const app of products) {
    const digest = record.candidate[app];
    const { manifest } = verify(join(root, app), app, digest);
    assert.equal(manifest.source, web);
    assert.equal(manifest.platform, platform);
    assert.equal(manifest.contract, expected.contract);
    expected[app] = digest;
  }
  const holds = evaluate(
    record,
    expected,
    readFileSync('docs/architecture/m08-local.jsonl', 'utf8'),
  );
  if (holds.length) {
    console.error('HOLD', holds.join(', '));
    process.exitCode = 2;
  } else
    console.log(
      'Evidence complete. Independent release authorization required.',
    );
}
