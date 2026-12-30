import {
  type Catalogue,
  isCatalogue,
  isTemplate,
  record,
  segment,
  type Template,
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
