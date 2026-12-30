import {
  counter,
  integer,
  record,
  segment,
  text,
  version,
} from './traction-contract.ts';

export const phases = ['firing', 'pending', 'resolved', 'inactive'];
export function receipt(x: unknown, expected: string) {
  if (
    record(x, 3) &&
    x.version === expected &&
    text(x.actor_id) &&
    integer(x.recorded_at_ms)
  )
    return { actor: x.actor_id, at: x.recorded_at_ms };
}
function summary(x: unknown) {
  if (
    !record(x, 10) ||
    !segment(x.rule_id) ||
    !version(x.rule_revision) ||
    !text(x.scope_asset_id) ||
    !text(x.target_asset_id) ||
    !counter(x.version) ||
    x.version === '0' ||
    typeof x.phase !== 'string' ||
    !phases.includes(x.phase) ||
    typeof x.selected !== 'boolean' ||
    !(x.candidate_since_ms === null || integer(x.candidate_since_ms)) ||
    !integer(x.last_event_at_ms)
  )
    return;
  const t = x.latest_transition;
  if (
    !(record(t, 6) || record(t, 7)) ||
    t.version !== x.version ||
    t.phase !== x.phase ||
    !integer(t.event_at_ms) ||
    !integer(t.recorded_at_ms) ||
    !version(t.activation_generation) ||
    !record(t.evidence, 3) ||
    t.evidence.scope_asset_id !== x.scope_asset_id ||
    !text(t.evidence.evaluation_id)
  )
    return;
  const output = t.evidence.output_index;
  if (
    output !== null &&
    !(
      typeof output === 'number' &&
      Number.isInteger(output) &&
      output >= 0 &&
      output <= 1023
    )
  )
    return;
  const ack = receipt(t.acknowledgement, x.version);
  if (
    (Object.keys(t).length === 7 && !('acknowledgement' in t)) ||
    (t.acknowledgement != null && !ack)
  )
    return;
  return {
    rule: x.rule_id,
    revision: x.rule_revision,
    scope: x.scope_asset_id,
    target: x.target_asset_id,
    version: x.version,
    phase: x.phase,
    selected: x.selected,
    last: x.last_event_at_ms,
    at: t.event_at_ms,
    recorded: t.recorded_at_ms,
    evaluation: t.evidence.evaluation_id,
    output,
    ack,
  };
}
export type Alert = NonNullable<ReturnType<typeof summary>>;
export function queue(x: unknown) {
  if (!record(x, 2) || !Array.isArray(x.alerts) || x.alerts.length > 100)
    return;
  const cursor = x.next_after;
  if (
    cursor !== null &&
    !(
      typeof cursor === 'string' &&
      cursor.length <= 8192 &&
      /^v1\.(?:[0-9a-f]{2})+$/.test(cursor)
    )
  )
    return;
  const items: Alert[] = [];
  for (const raw of x.alerts) {
    const a = summary(raw);
    if (!a) return;
    items.push(a);
  }
  return { items, cursor };
}
export function detail(x: unknown, requested: Alert) {
  if (!record(x, 2) || !record(x.definition, 14)) return;
  const a = summary(x.alert);
  const d = x.definition;
  if (
    !a ||
    a.rule !== requested.rule ||
    a.revision !== requested.revision ||
    a.target !== requested.target ||
    a.scope !== requested.scope ||
    d.kind !== 'numeric-threshold-v1' ||
    d.scope !== a.scope ||
    d.target !== a.target ||
    !text(d.output_property) ||
    !version(d.output_version) ||
    typeof d.threshold !== 'string' ||
    d.threshold.length > 256 ||
    !/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(d.threshold) ||
    !(d.threshold_unit === null || text(d.threshold_unit)) ||
    typeof d.comparison !== 'string' ||
    !['gt', 'gte', 'lt', 'lte'].includes(d.comparison)
  )
    return;
  return {
    ...a,
    property: d.output_property,
    propertyVersion: d.output_version,
    comparison: d.comparison,
    threshold: d.threshold,
    unit: d.threshold_unit,
  };
}
