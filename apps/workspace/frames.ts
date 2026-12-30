import type { Asset } from './contract.ts';
import {
  type Attribution,
  counter,
  integer,
  type Panel,
  readChange,
  record,
  text,
} from './traction-contract.ts';

export type Cell = {
  asset: Asset;
  panel: Panel;
  expected?: Attribution;
  role?: string;
  handover?: { previous: string; at: number };
};
export const key = (c: Cell) =>
  JSON.stringify([
    c.asset.tenant_id,
    c.asset.id,
    c.panel.property_id,
    c.panel.version,
    c.expected?.binding,
    c.expected?.revision,
    c.expected?.start,
    c.expected?.end,
  ]);
export const distinct = (cells: Cell[]) => [
  ...new Map(cells.map((c) => [key(c), c])).values(),
];
export function target(c: Cell) {
  const b = c.expected;
  return {
    asset_id: c.asset.id,
    property_id: c.panel.property_id,
    version: c.panel.version,
    ...(b
      ? {
          binding: {
            id: b.binding,
            revision: b.revision,
            start_ms: String(b.start),
            end_ms: b.end === null ? null : String(b.end),
          },
        }
      : {}),
  };
}
export function columns(width: number, span: number, signals: number) {
  return Math.max(
    1,
    Math.min(64, Math.floor(width / 16), span, Math.floor(2048 / signals)),
  );
}
export function windowMode(start: number, end: number, count: number) {
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start >= end ||
    end - start > 604800000 ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 64
  )
    throw new RangeError();
  return {
    type: 'window' as const,
    start_at_ms: String(start),
    end_at_ms: String(end),
    columns: count,
  };
}
export type Mode = { type: 'live' } | ReturnType<typeof windowMode>;
function valid(test: unknown): asserts test {
  if (!test) throw new Error('Incompatible telemetry response');
}
function count(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 2048;
}
function numeric(x: unknown): x is string {
  return typeof x === 'string' && /^-?\d+(\.\d+)?$/.test(x);
}
function buckets(
  input: unknown,
  mode: Mode,
  enabled: boolean,
  samples: number,
) {
  valid(Array.isArray(input));
  if (mode.type === 'live' || !enabled) {
    valid(input.length === 0);
    return [];
  }
  const start = Number(mode.start_at_ms);
  const end = Number(mode.end_at_ms);
  const width = Math.ceil((end - start) / mode.columns);
  valid(input.length === Math.ceil((end - start) / width));
  let total = 0;
  const result = input.map((b: unknown, i) => {
    const left = start + i * width;
    const right = Math.min(left + width, end);
    valid(
      record(b, 6) &&
        b.start_at_ms === String(left) &&
        b.end_at_ms === String(right) &&
        count(b.count) &&
        count(b.excluded),
    );
    const { min, max } = b;
    if (b.count === 0) valid(min === null && max === null);
    else valid(numeric(min) && numeric(max));
    total += b.count + b.excluded;
    return {
      left,
      right,
      min: min as string | null,
      max: max as string | null,
      count: b.count,
      excluded: b.excluded,
    };
  });
  valid(total === samples);
  return result;
}
function decodeSeries(
  s: unknown,
  c: Cell,
  mode: Mode,
  evaluated: string,
  limit: number,
) {
  valid(
    record(s, 10) &&
      s.asset_id === c.asset.id &&
      s.property_id === c.panel.property_id &&
      s.version === c.panel.version,
  );
  const { kind, unit, coverage, samples, filtered, changes } = s;
  valid(
    coverage === 'unavailable' ||
      (mode.type === 'live'
        ? coverage === 'current'
        : coverage === 'hot' ||
          coverage === 'partial' ||
          coverage === 'archived'),
  );
  const withheld = coverage === 'unavailable' || coverage === 'archived';
  valid(
    count(samples) &&
      count(filtered) &&
      samples + filtered <= (withheld ? 0 : limit),
  );
  valid(coverage !== 'partial' || samples + filtered === limit);
  valid(
    withheld
      ? kind === null && unit === null
      : (kind === 'decimal' ||
          kind === 'integer' ||
          kind === 'boolean' ||
          kind === 'text') &&
          (unit === null || text(unit)),
  );
  valid(Array.isArray(changes) && changes.length === Math.min(samples, 8));
  const expected = c.expected;
  let mismatch =
    !!expected &&
    !withheld &&
    (kind !== expected.requirement.kind ||
      unit !== (expected.requirement.unit || null));
  let last: bigint | undefined;
  const readings = changes.map((change: unknown) => {
    const reading = readChange(change, c.asset, c.panel, evaluated);
    valid(reading);
    valid(
      change &&
        typeof change === 'object' &&
        'value' in change &&
        record(change.value, 2) &&
        change.value.kind === kind &&
        reading.unit === unit,
    );
    if (expected && !readChange(change, c.asset, c.panel, evaluated, expected))
      mismatch = true;
    const time = BigInt(reading.time);
    valid(last === undefined || last >= time);
    valid(
      mode.type === 'live' ||
        (time >= BigInt(mode.start_at_ms) && time < BigInt(mode.end_at_ms)),
    );
    last = time;
    return reading;
  });
  if (mismatch)
    return {
      numeric: false,
      coverage: 'mismatch',
      samples: 0,
      filtered: 0,
      readings: [],
      unit: '',
      buckets: [],
    };
  return {
    numeric: kind === 'integer' || kind === 'decimal',
    coverage,
    samples,
    filtered,
    readings,
    unit: typeof unit === 'string' ? unit : '',
    buckets: buckets(
      s.buckets,
      mode,
      kind === 'decimal' || kind === 'integer',
      samples,
    ),
  };
}
export type Series = ReturnType<typeof decodeSeries>;
export function decode(value: unknown, targets: Cell[], mode: Mode) {
  valid(
    record(value, 6) &&
      targets.length > 0 &&
      targets.length <= 100 &&
      value.tenant_id === targets[0]?.asset.tenant_id &&
      counter(value.generation) &&
      counter(value.revision) &&
      typeof value.pending === 'boolean' &&
      integer(value.evaluated_at_ms) &&
      Array.isArray(value.series) &&
      value.series.length === targets.length,
  );
  const clock = Number(value.evaluated_at_ms);
  valid(Number.isSafeInteger(clock) && clock > 0 && clock < 8640000000000000);
  const evaluated =
    mode.type === 'live'
      ? value.evaluated_at_ms
      : String(Number(mode.end_at_ms) - 1);
  const limit = mode.type === 'live' ? 1 : Math.floor(2048 / targets.length);
  const series = value.series.map((s: unknown, i) => {
    const cell = targets[i];
    valid(cell && cell.asset.tenant_id === value.tenant_id);
    return decodeSeries(s, cell, mode, evaluated, limit);
  });
  return {
    clock,
    evaluated,
    generation: value.generation,
    revision: value.revision,
    pending: value.pending,
    series,
  };
}
