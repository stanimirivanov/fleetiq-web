import type { Asset } from './contract.ts';
import {
  type Binding,
  Denied,
  type Edge,
  Incomplete,
  Interrupted,
  matches,
  metadata,
  type Point,
} from './template-metadata.ts';
import {
  type Attribution,
  isTemplate,
  type Requirement,
  type Role,
  segment,
  snapshot,
  type Template,
} from './traction-contract.ts';
import type { Data, Scope } from './traction-controller.ts';

type PanelResult = {
  panel: Requirement;
  message: string;
  expected?: Attribution;
  data?: Data;
};
type Position = {
  role: Role;
  message: string;
  asset?: Asset;
  edge?: Edge;
  handover?: string;
  panels: PanelResult[];
};
export type Report = {
  status: 'Compatible' | 'Incompatible' | 'Unverified';
  note: string;
  positions: Position[];
  interrupted?: boolean;
};
type Lookup = ReturnType<typeof metadata>;
function attribution(
  edge: Edge,
  b: Binding,
  requirement: Requirement,
  p: Point,
): Attribution {
  const a = edge.effective_interval;
  const c = b.effective_interval;
  const end = Math.min(a.end_ms ?? Infinity, c.end_ms ?? Infinity);
  return {
    binding: b.id,
    revision: b.revision,
    start: Math.max(a.start_ms, c.start_ms),
    end: Number.isFinite(end) ? end : null,
    at: p.at,
    known: p.known,
    requirement,
  };
}
async function compatibility(
  scope: Scope,
  t: Template,
  p: Point,
  lookup: Lookup,
): Promise<Report> {
  const positions: Position[] = [];
  const report: Report = { status: 'Compatible', note: '', positions };
  function block(reason: string) {
    report.status = 'Incompatible';
    return reason;
  }
  // A catalogue row may outlive its grant. Recheck even a type mismatch.
  const root = await lookup.asset(scope.asset.id);
  if (!matches(root.asset_type, t.root_type)) {
    report.note = block('Root type or version mismatch');
    return report;
  }
  const edges = await lookup.edges();
  const supported = await lookup.properties(t.component_type);
  if (!supported) {
    report.note = block('Component type unavailable');
    return report;
  }
  const assigned = new Set<string>();
  for (const role of t.roles) {
    const slot: Position = { role, message: '', panels: [] };
    positions.push(slot);
    const hits = edges.filter((e) => e.relationship_type.id === role.id);
    const edge = hits[0];
    if (!edge) {
      slot.message = role.required
        ? block('Required position absent')
        : 'Optional position absent';
      continue;
    }
    if (hits.length !== 1) {
      slot.message = block('Ambiguous position');
      continue;
    }
    if (!matches(edge.relationship_type, role)) {
      slot.message = block('Role version mismatch');
      continue;
    }
    const id = edge.target_asset_id;
    if (id === scope.asset.id || assigned.has(id)) {
      slot.message = block('Cyclic or repeated component');
      continue;
    }
    assigned.add(id);
    const asset = await lookup.asset(id);
    if (!matches(asset.asset_type, t.component_type)) {
      slot.message = block('Component type or version mismatch');
      continue;
    }
    slot.asset = asset;
    slot.edge = edge;
    const bindings = await lookup.bindings(id);
    for (const panel of t.panels) {
      const cell: PanelResult = { panel, message: '' };
      slot.panels.push(cell);
      const ref = { id: panel.property_id, version: panel.version };
      const property = await lookup.property(ref);
      const available = supported.some((r) => matches(r, ref));
      const candidates = bindings.filter((b) =>
        matches(b.target.property, ref),
      );
      const binding = candidates[0];
      if (!property) cell.message = block('Unknown property version');
      else if (
        property.value_kind !== panel.kind ||
        property.canonical_unit !== (panel.unit || null)
      )
        cell.message = block('Kind or unit mismatch');
      else if (!available && supported.some((r) => r.id === ref.id))
        cell.message = block('Property version mismatch');
      else if (!available && binding)
        cell.message = block('Unsupported binding');
      else if (candidates.length > 1)
        cell.message = block('Ambiguous signal binding');
      else if (
        !binding &&
        bindings.some((b) => b.target.property.id === ref.id)
      )
        cell.message = block('Binding version mismatch');
      else if (!available || !binding)
        cell.message = panel.required
          ? block('Required sensor absent')
          : 'Optional sensor absent';
      else cell.expected = attribution(edge, binding, panel, p);
    }
  }
  return report;
}
// Only name a predecessor when the same recorded cutoff proves adjacency.
async function handovers(
  scope: Scope,
  report: Report,
  p: Point,
  signal: AbortSignal,
) {
  const history = new Map<number, Edge[]>();
  for (const slot of report.positions) {
    const edge = slot.edge;
    if (!edge) continue;
    const start = edge.effective_interval.start_ms;
    const at = start - 1;
    if (!Number.isSafeInteger(at)) continue;
    let previous = history.get(at);
    if (!previous) {
      previous = await metadata(scope, { ...p, at }, signal).edges();
      history.set(at, previous);
    }
    const candidates = previous.filter(
      (r) => r.relationship_type.id === slot.role.id,
    );
    const old = candidates[0];
    if (candidates.length > 1) slot.message = 'Ambiguous previous position';
    if (
      candidates.length === 1 &&
      old &&
      matches(old.relationship_type, slot.role) &&
      old.effective_interval.end_ms === start &&
      old.target_asset_id !== edge.target_asset_id
    )
      slot.handover = old.target_asset_id;
  }
}
async function observations(scope: Scope, report: Report, signal: AbortSignal) {
  const requests = new Map<
    string,
    Array<{ cell: PanelResult; asset: Asset; expected: Attribution }>
  >();
  for (const { asset, panels } of report.positions) {
    if (!asset) continue;
    for (const cell of panels) {
      const { panel, expected } = cell;
      if (!expected) continue;
      const path = [
        'tenants',
        encodeURIComponent(asset.tenant_id),
        'assets',
        encodeURIComponent(asset.id),
        'properties',
        encodeURIComponent(panel.property_id),
        'versions',
        panel.version,
        'current',
      ].join('/');
      const group = requests.get(path) ?? [];
      group.push({ cell, asset, expected });
      requests.set(path, group);
    }
  }
  const queue = Array.from(requests);
  const controller = new AbortController();
  const active = AbortSignal.any([signal, controller.signal]);
  async function worker() {
    while (!active.aborted) {
      const job = queue.shift();
      if (!job) return;
      const [path, targets] = job;
      const response = await scope.read(path, active);
      if (active.aborted) return;
      if (response?.code === 403) throw new Denied();
      for (const { cell, asset, expected } of targets) {
        const reading =
          response?.code === 200
            ? snapshot(response.value, asset, cell.panel, expected)
            : undefined;
        if (reading) cell.data = reading;
        else
          cell.message =
            response?.code === 200
              ? 'Reading outside verified attribution'
              : 'Reading unavailable';
      }
    }
  }
  try {
    await Promise.all(
      Array.from({ length: Math.min(4, queue.length) }, worker),
    );
  } finally {
    controller.abort();
  }
}
export async function resolveTemplate(
  scope: Scope,
  t: Template,
  p: Point,
  signal: AbortSignal,
): Promise<Report | undefined> {
  try {
    if (
      !segment(scope.asset.id) ||
      !segment(scope.asset.tenant_id) ||
      !isTemplate(t) ||
      !Number.isSafeInteger(p.at) ||
      !Number.isSafeInteger(p.known)
    )
      throw new Incomplete('Invalid template or time');
    const report = await compatibility(scope, t, p, metadata(scope, p, signal));
    await handovers(scope, report, p, signal);
    if (report.status === 'Compatible' && p.current && scope.telemetry)
      await observations(scope, report, signal);
    if (!signal.aborted) return report;
  } catch (error) {
    if (signal.aborted) return;
    if (error instanceof Denied) {
      scope.denied();
      return;
    }
    return {
      status: 'Unverified',
      interrupted: error instanceof Interrupted,
      note:
        error instanceof Incomplete ? error.message : 'Equipment unavailable',
      positions: [],
    };
  }
}
