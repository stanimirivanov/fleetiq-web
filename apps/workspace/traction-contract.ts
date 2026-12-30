import type { Asset } from './contract.ts';

export interface Panel {
  label: string;
  property_id: string;
  version: number;
  width?: 'standard' | 'wide';
}
export type Ref = { id: string; version: number };
export type Role = Ref & { required: boolean };
export type Requirement = Panel & {
  width: 'wide' | 'standard';
  kind: 'integer' | 'decimal' | 'boolean' | 'text';
  unit: string;
  required: boolean;
};
export type Template = {
  schema_version: 3;
  title: string;
  root_type: Ref;
  component_type: Ref;
  roles: Role[];
  panels: Requirement[];
};
export type Definition =
  | Template
  | {
      schema_version: 1 | 2;
      title: string;
      panels: Panel[];
    };
export interface Dashboard {
  dashboard_id: 'traction';
  revision: number;
  actor_id: string;
  recorded_at_ms: number;
  definition: Definition | Catalogue;
}

export function record(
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
  return isDefinition(v.definition) || isCatalogue(v.definition);
}
export const names = {
  value: 'Single value',
  time_series: 'Time series',
  gauge: 'Gauge',
  status: 'Status',
  table: 'Table',
  timeline: 'Event timeline',
};
export type Gauge = {
  type: 'gauge';
  min: number;
  warning: number;
  critical: number;
  max: number;
};
export type View = Gauge | { type: Exclude<keyof typeof names, 'gauge'> };
export type Catalogue = {
  schema_version: 4;
  layout: Definition;
  views: View[];
  instructions: string;
  alerts: boolean;
};
function view(v: unknown, panel: Panel | undefined): v is View {
  if (
    !panel ||
    (!record(v, 1) && !record(v, 5)) ||
    typeof v.type !== 'string' ||
    !Object.hasOwn(names, v.type)
  )
    return false;
  if (
    (v.type === 'time_series' || v.type === 'gauge') &&
    'kind' in panel &&
    panel.kind !== 'integer' &&
    panel.kind !== 'decimal'
  )
    return false;
  if (v.type !== 'gauge') return record(v, 1);
  if (!record(v, 5)) return false;
  const { min, warning, critical, max } = v;
  const band = (n: unknown): n is number =>
    typeof n === 'number' &&
    Number.isInteger(n) &&
    n >= -2147483648 &&
    n <= 2147483647;
  return (
    band(min) &&
    band(warning) &&
    band(critical) &&
    band(max) &&
    min < warning &&
    warning < critical &&
    critical < max
  );
}
export function isCatalogue(v: unknown): v is Catalogue {
  if (
    !record(v, 5) ||
    v.schema_version !== 4 ||
    typeof v.alerts !== 'boolean' ||
    (v.instructions !== '' && !text(v.instructions))
  )
    return false;
  const layout = v.layout;
  return (
    isDefinition(layout) &&
    layout.schema_version !== 1 &&
    Array.isArray(v.views) &&
    v.views.length === layout.panels.length &&
    v.views.every((x, i) => view(x, layout.panels[i]))
  );
}
export function dashboard(v: unknown) {
  if (!isDashboard(v)) return;
  const d = v.definition;
  return {
    revision: v.revision,
    definition: d.schema_version === 4 ? d.layout : d,
    catalogue: d.schema_version === 4 ? d : undefined,
  };
}
function typeRef(x: unknown) {
  return record(x, 2) && segment(x.id) && version(x.version);
}

export function isTemplate(d: unknown): d is Template {
  if (
    !record(d, 6) ||
    d.schema_version !== 3 ||
    !text(d.title) ||
    !typeRef(d.root_type) ||
    !typeRef(d.component_type)
  )
    return false;
  const { roles, panels } = d;
  return (
    Array.isArray(roles) &&
    roles.length >= 1 &&
    roles.length <= 8 &&
    roles.every(
      (r) =>
        record(r, 3) &&
        segment(r.id) &&
        version(r.version) &&
        typeof r.required === 'boolean',
    ) &&
    roles.some((r) => r.required) &&
    new Set(roles.map((r) => r.id)).size === roles.length &&
    Array.isArray(panels) &&
    panels.length >= 1 &&
    panels.length <= 20 &&
    roles.length * panels.length <= 80 &&
    panels.every(
      (p) =>
        record(p, 7) &&
        text(p.label) &&
        segment(p.property_id) &&
        version(p.version) &&
        (p.width === 'standard' || p.width === 'wide') &&
        typeof p.required === 'boolean' &&
        (p.unit === '' || text(p.unit)) &&
        typeof p.kind === 'string' &&
        ['integer', 'decimal', 'boolean', 'text'].includes(p.kind),
    )
  );
}
export function isDefinition(d: unknown): d is Definition {
  return (
    isTemplate(d) ||
    (record(d, 3) &&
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
      ))
  );
}

export function integer(v: unknown): v is string {
  if (typeof v !== 'string' || v.length > 20 || !/^-?(0|[1-9][0-9]*)$/.test(v))
    return false;
  const n = BigInt(v);
  return n >= -9223372036854775808n && n <= 9223372036854775807n;
}
export function counter(v: unknown): v is string {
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

export type Attribution = {
  binding: string;
  revision: string;
  start: number;
  end: number | null;
  at: number;
  known: number;
  requirement: Requirement;
};
export function snapshot(
  data: unknown,
  asset: Asset,
  panel: Panel,
  expected?: Attribution,
) {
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
  const reading = readChange(
    item.change,
    asset,
    panel,
    info.evaluated,
    expected,
  );
  if (!reading || reading.freshness !== item.freshness) return;
  return { ...info, reading };
}

export function readChange(
  c: unknown,
  asset: Asset,
  panel: Panel,
  evaluated: string,
  expected?: Attribution,
) {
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
    !record(c.source, 9) ||
    !integer(c.source.received_at_ms) ||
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
  if (expected) {
    const time = BigInt(c.event_at_ms);
    if (
      c.binding_id !== expected.binding ||
      c.binding_revision !== expected.revision ||
      time < expected.start ||
      (expected.end !== null && time >= expected.end) ||
      time > expected.at ||
      BigInt(c.first_resolution_known_at_ms) > expected.known ||
      !record(c.value, 2) ||
      c.value.kind !== expected.requirement.kind ||
      unit !== (expected.requirement.unit || null)
    )
      return;
  }
  const exact = value(c.value);
  if (exact === undefined) return;
  const age = BigInt(evaluated) - BigInt(c.event_at_ms);
  return {
    exact: quality === 'invalid' ? null : exact,
    quality,
    unit,
    time: c.event_at_ms,
    basis,
    freshness: age < 0n ? 'future' : age > 30000n ? 'stale' : 'fresh',
    age: age.toString(),
    offset: (
      BigInt(c.source.received_at_ms) - BigInt(c.event_at_ms)
    ).toString(),
    received: c.source.received_at_ms,
    interpretation: c.interpretation,
    binding: c.binding_id,
    revision: c.binding_revision,
    known: c.first_resolution_known_at_ms,
    effective: c.first_resolution_effective_at_ms,
    source: c.source,
  };
}
