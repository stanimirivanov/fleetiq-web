export interface OperatorSession {
  actor_id: string;
  expires_at_ms: number;
}
function object(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
function positive(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
}
export function isSession(v: unknown): v is OperatorSession {
  return (
    object(v) &&
    Object.keys(v).length === 2 &&
    typeof v.actor_id === 'string' &&
    v.actor_id.length > 0 &&
    positive(v.expires_at_ms) &&
    v.expires_at_ms <= 8640000000000000
  );
}
const actions = [
  'alerts.read',
  'alerts.manage',
  'analytics.manage',
  'access.manage',
  'metadata.manage',
  'metadata.read',
  'protocol.manage',
  'telemetry.read',
  'alerts.acknowledge',
  'operations.read',
  'operations.manage',
  'dashboards.read',
  'dashboards.create',
  'dashboards.edit',
  'dashboards.review',
  'dashboards.publish',
  'dashboards.distribute',
  'dashboards.install',
  'dashboards.assign',
  'dashboards.personalize',
] as const;
export type Tenant = { tenant_id: string; actions: (typeof actions)[number][] };
export type Asset = {
  id: string;
  tenant_id: string;
  name: string;
  asset_type: { id: string; version: number };
};
export type TenantPage = { tenants: Tenant[]; next_after: string | null };
export type AssetPage = { assets: Asset[]; next_after: string | null };
function id(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && [...v].length <= 128;
}
function cursor(v: unknown) {
  return v === null || id(v);
}
export function isTenants(v: unknown): v is TenantPage {
  return (
    object(v) &&
    Object.keys(v).length === 2 &&
    cursor(v.next_after) &&
    Array.isArray(v.tenants) &&
    v.tenants.length <= 100 &&
    v.tenants.every(
      (t) =>
        object(t) &&
        Object.keys(t).length === 2 &&
        id(t.tenant_id) &&
        Array.isArray(t.actions) &&
        t.actions.length >= 1 &&
        t.actions.length <= actions.length &&
        new Set(t.actions).size === t.actions.length &&
        t.actions.every((a) => actions.includes(a)),
    ) &&
    new Set(v.tenants.map((t) => t.tenant_id)).size === v.tenants.length
  );
}
export function isAssets(v: unknown, tenant: string): v is AssetPage {
  return (
    object(v) &&
    cursor(v.next_after) &&
    Array.isArray(v.assets) &&
    v.assets.length <= 100 &&
    v.assets.every(
      (a) =>
        object(a) &&
        id(a.id) &&
        a.tenant_id === tenant &&
        typeof a.name === 'string' &&
        a.name.length > 0 &&
        object(a.asset_type) &&
        id(a.asset_type.id) &&
        positive(a.asset_type.version) &&
        a.asset_type.version <= 4294967295,
    )
  );
}
