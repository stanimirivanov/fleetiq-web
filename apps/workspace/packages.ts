import {
  type Catalogue,
  isCatalogue,
  isTemplate,
  record,
  segment,
  type Template,
  text,
  version,
} from './traction-contract.ts';
import type { Scope } from './traction-controller.ts';

export const publisher = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-z][a-z0-9-]{0,62}$/.test(v);
export const fingerprint = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
export type Portable = Template | (Catalogue & { layout: Template });
export type Manifest = {
  format: 1;
  dashboard_id: 'traction';
  revision: number;
  publisher: string;
  definition: Portable;
};
export function template(d: Portable) {
  return d.schema_version === 4 ? d.layout : d;
}
export function isManifest(v: unknown): v is Manifest {
  if (
    !record(v, 5) ||
    v.format !== 1 ||
    v.dashboard_id !== 'traction' ||
    !version(v.revision) ||
    !publisher(v.publisher)
  )
    return false;
  const d = v.definition;
  const layout = isCatalogue(d) ? d.layout : d;
  return isTemplate(layout) && layout.panels.some((p) => p.required);
}
export async function fileFingerprint(file: string) {
  const bytes = new TextEncoder().encode(file);
  if (!bytes.length || bytes.length > 60000) return;
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');
}

export async function packageRequest(
  scope: Scope,
  signal: AbortSignal,
  command: Record<string, unknown>,
) {
  const tenant = scope.asset.tenant_id;
  if (!segment(tenant) || signal.aborted) return;
  const response = await scope.read(
    'tenants/' + encodeURIComponent(tenant) + '/dashboards/traction/packages',
    signal,
    JSON.stringify(command),
  );
  if (!response || signal.aborted) return;
  if (response.code === 403) {
    scope.denied();
    return;
  }
  return response;
}

export type Selection = {
  generation: number;
  digest: string | null;
  manifest: Manifest | null;
};
export function isSelection(v: unknown): v is Selection {
  return (
    record(v, 3) &&
    (version(v.generation) || v.generation === 0) &&
    ((v.digest === null && v.manifest === null) ||
      (v.generation !== 0 && fingerprint(v.digest) && isManifest(v.manifest)))
  );
}
export async function selection(
  scope: Scope,
  signal: AbortSignal,
  generation = 0,
) {
  const r = await packageRequest(scope, signal, {
    action: 'resolve',
    asset_id: scope.asset.id,
    generation,
  });
  if (
    r?.code !== 200 ||
    !isSelection(r.value) ||
    (generation && generation !== r.value.generation)
  )
    return;
  return r.value;
}
export function assigned(v: Selection | undefined) {
  if (!v?.manifest) return;
  const m = v.manifest;
  return {
    revision: m.revision,
    definition: template(m.definition),
    catalogue: m.definition.schema_version === 4 ? m.definition : undefined,
    publisher: m.publisher,
    generation: v.generation,
  };
}

export type Inspection = { digest: string; manifest: Manifest; reason: string };
export function inspection(v: unknown, expected: string): v is Inspection {
  return (
    record(v, 3) &&
    v.digest === expected &&
    isManifest(v.manifest) &&
    (v.reason === '' || text(v.reason))
  );
}
