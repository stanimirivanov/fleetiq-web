import {
  fingerprint,
  isManifest,
  type Manifest,
  packageRequest,
  template,
} from './packages.ts';
import { record, type Template, text, version } from './traction-contract.ts';
import type { Scope } from './traction-controller.ts';

export type Layer = 'customer' | 'personal';
export type Edit = { panel: number } & (
  | { field: 'label'; value: string }
  | { field: 'width'; value: 'wide' | 'standard' }
);
export type Sheet = {
  layer: Layer;
  revision: number;
  generation: number;
  digest: string | null;
  manifest: Manifest | null;
  edits: Edit[];
};
export type Base = { generation: number; digest: string; manifest: Manifest };
export type Layouts = { base: Base; customer: Sheet; personal?: Sheet };

export function layerResult(v: unknown, layer: Layer): v is Sheet {
  if (
    !record(v, 6) ||
    v.layer !== layer ||
    !Array.isArray(v.edits) ||
    v.edits.length > 40
  )
    return false;
  if (v.revision === 0)
    return (
      v.generation === 0 &&
      v.digest === null &&
      v.manifest === null &&
      !v.edits.length
    );
  if (
    !version(v.revision) ||
    !version(v.generation) ||
    !fingerprint(v.digest) ||
    !isManifest(v.manifest)
  )
    return false;
  const limit = template(v.manifest.definition).panels.length;
  const seen = new Set<string>();
  for (const e of v.edits) {
    if (!record(e, 3) || !version(e.panel) || e.panel > limit) return false;
    if (
      e.field === 'label'
        ? layer !== 'customer' || !text(e.value)
        : e.field !== 'width' || (e.value !== 'wide' && e.value !== 'standard')
    )
      return false;
    const key = e.panel + '-' + e.field;
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}
export async function fetchLayer(
  scope: Scope,
  signal: AbortSignal,
  layer: Layer,
  revision = 0,
) {
  const r = await packageRequest(scope, signal, {
    action: 'layout',
    asset_id: scope.asset.id,
    layer,
    revision,
  });
  if (
    r?.code === 200 &&
    layerResult(r.value, layer) &&
    (!revision || revision === r.value.revision)
  )
    return r.value;
}
export function apply(source: Template, edits: Edit[]): Template {
  const panels = source.panels.map((p) => ({ ...p }));
  for (const edit of edits) {
    const panel = panels[edit.panel - 1];
    if (!panel) throw Error('Missing layout panel');
    if (edit.field === 'label') panel.label = edit.value;
    else panel.width = edit.value;
  }
  return { ...source, panels };
}
type Conflict = {
  edit: Edit;
  property: string;
  target?: number;
  incoming?: string;
};
export function reconcile(
  base: Pick<Base, 'digest' | 'manifest'>,
  sheet: Sheet,
) {
  const edits: Edit[] = [];
  const conflicts: Conflict[] = [];
  if (!sheet.manifest || sheet.digest === base.digest)
    return { edits: sheet.edits, conflicts };
  const original = template(sheet.manifest.definition);
  const current = template(base.manifest.definition);
  const sameType = (a: Template['root_type'], b: Template['root_type']) =>
    a.id === b.id && a.version === b.version;
  const compatible =
    sheet.manifest.publisher === base.manifest.publisher &&
    sameType(original.root_type, current.root_type) &&
    sameType(original.component_type, current.component_type);
  for (const edit of sheet.edits) {
    const prior = original.panels[edit.panel - 1];
    if (!prior) throw Error('Missing layout base');
    const same = (p: Template['panels'][number]) =>
      p.property_id === prior.property_id && p.version === prior.version;
    const property = prior.property_id + ' v' + prior.version;
    const matches = current.panels.filter(same);
    const panel = matches[0];
    if (
      !compatible ||
      !panel ||
      matches.length !== 1 ||
      original.panels.filter(same).length !== 1 ||
      panel.kind !== prior.kind ||
      panel.unit !== prior.unit
    ) {
      conflicts.push({ edit, property });
      continue;
    }
    const target = current.panels.indexOf(panel) + 1;
    const incoming = panel[edit.field];
    if (prior[edit.field] !== incoming && incoming !== edit.value)
      conflicts.push({ edit, property, target, incoming });
    else edits.push({ ...edit, panel: target });
  }
  return { edits, conflicts };
}
export function effective(base: Base, sheet: Sheet) {
  return reconcile(base, sheet).edits;
}
export async function loadLayouts(
  scope: Scope,
  signal: AbortSignal,
  base: Base,
) {
  const customer = await fetchLayer(scope, signal, 'customer');
  if (!customer || signal.aborted) return;
  const personal = scope.actions?.includes('dashboards.personalize')
    ? await fetchLayer(scope, signal, 'personal')
    : undefined;
  if (scope.actions?.includes('dashboards.personalize') && !personal) return;
  for (const sheet of [customer, personal]) {
    if (
      sheet?.digest === base.digest &&
      JSON.stringify(sheet.manifest) !== JSON.stringify(base.manifest)
    )
      return;
  }
  const layers: Layouts = { base, customer, ...(personal ? { personal } : {}) };
  const shared = apply(
    template(base.manifest.definition),
    effective(base, customer),
  );
  return {
    layers,
    definition: personal ? apply(shared, effective(base, personal)) : shared,
  };
}
