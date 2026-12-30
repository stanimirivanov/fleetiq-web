import assert from 'node:assert/strict';
export const day = 86400000;
export function report(times, target) {
  assert(times.length && times.every((t) => Number.isFinite(t) && t >= 0));
  const sorted = times.toSorted((a, b) => a - b);
  const at = (p) => Math.ceil(sorted[Math.ceil(sorted.length * p) - 1]);
  return {
    count: times.length,
    p50: at(0.5),
    p95: at(0.95),
    max: at(1),
    target,
    over: times.filter((t) => t > target).length,
  };
}
export function progress(ms, viewers, faults) {
  assert.equal(viewers, 50);
  assert.equal(faults, 0);
  return ms >= day ? 'duration reached' : 'partial';
}
