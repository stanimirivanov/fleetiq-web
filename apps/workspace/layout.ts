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
export function effective(base: Base, sheet: Sheet): Edit[] {
  return sheet.digest === base.digest ? sheet.edits : [];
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
