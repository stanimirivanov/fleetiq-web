import type { Asset } from './contract.ts';

export interface Panel {
  label: string;
  property_id: string;
  version: number;
  width?: 'standard' | 'wide';
}
export type Definition = {
  schema_version: 1 | 2;
  title: string;
  panels: Panel[];
};
export interface Dashboard {
  dashboard_id: 'traction';
  revision: number;
  actor_id: string;
  recorded_at_ms: number;
  definition: Definition;
}

function record(
  value: unknown,
  keys: number,
): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys
  );
}
export function text(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim() === value &&
    value.length > 0 &&
    [...value].length <= 128 &&
    ![...value].some((c) => {
      const code = c.codePointAt(0) ?? 0;
      return (
        (code >= 55296 && code <= 57343) ||
        code < 32 ||
        (code >= 127 && code <= 159)
      );
    })
  );
}
export function version(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 4294967295
  );
}
export function segment(value: unknown): value is string {
  return text(value) && value !== '.' && value !== '..';
}
export function isDashboard(v: unknown): v is Dashboard {
  if (
    !record(v, 5) ||
    v.dashboard_id !== 'traction' ||
    !version(v.revision) ||
    !text(v.actor_id) ||
    !Number.isSafeInteger(v.recorded_at_ms)
  )
    return false;
  return isDefinition(v.definition);
}
export function isDefinition(d: unknown): d is Definition {
  return (
    record(d, 3) &&
    (d.schema_version === 1 || d.schema_version === 2) &&
    text(d.title) &&
    Array.isArray(d.panels) &&
    d.panels.length > 0 &&
    d.panels.length <= 20 &&
    d.panels.every(
      (p) =>
        record(p, d.schema_version === 1 ? 3 : 4) &&
        (d.schema_version === 1 ||
          p.width === 'standard' ||
          p.width === 'wide') &&
        text(p.label) &&
        segment(p.property_id) &&
        version(p.version),
    )
  );
}

function integer(v: unknown): v is string {
  if (typeof v !== 'string' || v.length > 20 || !/^-?(0|[1-9][0-9]*)$/.test(v))
    return false;
  const n = BigInt(v);
  return n >= -9223372036854775808n && n <= 9223372036854775807n;
}
function counter(v: unknown) {
  return integer(v) && !v.startsWith('-');
}
function value(v: unknown) {
  if (!record(v, 2)) return;
  const x = v.value;
  switch (v.kind) {
    case 'integer':
      return integer(x) ? x : undefined;
    case 'decimal':
      return typeof x === 'string' &&
        /^-?[0-9]+(\.[0-9]+)?([eE][+-]?[0-9]+)?$/.test(x)
        ? x
        : undefined;
    case 'boolean':
      return typeof x === 'boolean' ? String(x) : undefined;
    case 'text':
      return typeof x === 'string' ? JSON.stringify(x) : undefined;
    default:
      return;
  }
}
function source(s: unknown) {
  return (
    record(s, 9) &&
    text(s.message_id) &&
    text(s.protocol_package_id) &&
    text(s.protocol_package_version) &&
    text(s.device_asset_id) &&
    text(s.endpoint_id) &&
    text(s.signal_id) &&
    (s.output_index === 0 || version(s.output_index)) &&
    (s.device_recorded_at_ms === null || integer(s.device_recorded_at_ms)) &&
    integer(s.received_at_ms)
  );
}
export function instant(ms: string) {
  const n = Number(ms);
  return Math.abs(n) > 8640000000000000
    ? `${ms} ms since epoch`
    : new Date(n).toISOString().replace('T', ' ').replace('Z', ' UTC');
}

export function snapshot(data: unknown, asset: Asset, panel: Panel) {
  if (
    !record(data, 7) ||
    !counter(data.generation) ||
    !counter(data.revision) ||
    !counter(data.processed_count) ||
    typeof data.pending !== 'boolean' ||
    !integer(data.evaluated_at_ms) ||
    data.stale_after_ms !== 30000 ||
    !Array.isArray(data.items) ||
    data.items.length > 1
  )
    return;
  const info = { evaluated: data.evaluated_at_ms, pending: data.pending };
  if (data.items.length === 0) return { ...info, reading: null };
  const item = data.items[0];
  if (!record(item, 2)) return;
  const freshness = item.freshness;
  const c = item.change;
  if (
    !record(c, 15) ||
    c.tenant_id !== asset.tenant_id ||
    c.asset_id !== asset.id ||
    c.property_id !== panel.property_id ||
    c.property_version !== panel.version ||
    !integer(c.event_at_ms) ||
    !text(c.binding_id) ||
    !integer(c.binding_revision) ||
    BigInt(c.binding_revision) < 1n ||
    typeof c.interpretation !== 'string' ||
    c.interpretation.length > 8192 ||
    !/^v1\.[0-9a-f]+$/.test(c.interpretation) ||
    !integer(c.first_resolution_effective_at_ms) ||
    !integer(c.first_resolution_known_at_ms) ||
    !source(c.source)
  )
    return;
  const { event_time_basis: basis, source_unit: unit, quality } = c;
  if (
    typeof basis !== 'string' ||
    !['estimated', 'anchored', 'received_at', 'device_recorded'].includes(
      basis,
    ) ||
    (unit !== null && typeof unit !== 'string') ||
    (quality !== 'good' && quality !== 'invalid' && quality !== 'uncertain')
  )
    return;
  const exact = value(c.value);
  const age = BigInt(data.evaluated_at_ms) - BigInt(c.event_at_ms);
  if (
    exact === undefined ||
    freshness !== (age < 0n ? 'future' : age > 30000n ? 'stale' : 'fresh')
  )
    return;
  return {
    ...info,
    reading: {
      exact: quality === 'invalid' ? null : exact,
      quality,
      unit,
      freshness: String(freshness),
      time: c.event_at_ms,
      basis,
    },
  };
}
