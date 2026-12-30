import type { Asset } from './contract.ts';
import { type Ref, segment, text, version } from './traction-contract.ts';
import type { Scope } from './traction-controller.ts';

export type Point = { at: number; known: number; current: boolean };
type Interval = { start_ms: number; end_ms: number | null };
type Revision = Record<string, unknown> & {
  id: string;
  revision: string;
  effective_interval: Interval;
};
export type Edge = Revision & {
  relationship_type: Ref;
  source_asset_id: string;
  target_asset_id: string;
};
export type Binding = Revision & {
  target: { asset_id: string; property: Ref };
};

export class Incomplete extends Error {}
export class Interrupted extends Incomplete {}
export class Denied extends Error {}
export function object(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === 'object' && !Array.isArray(x);
}
function ref(x: unknown): x is Ref {
  return object(x) && segment(x.id) && version(x.version);
}
export function matches(x: unknown, r: Ref): boolean {
  return ref(x) && x.id === r.id && x.version === r.version;
}
function time(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n);
}
function active(x: unknown, at: number): x is Interval {
  return (
    object(x) &&
    time(x.start_ms) &&
    x.start_ms <= at &&
    (x.end_ms === null || (time(x.end_ms) && at < x.end_ms))
  );
}
function revision(v: unknown, tenant: string, point: Point): v is Revision {
  return (
    object(v) &&
    text(v.id) &&
    v.tenant_id === tenant &&
    typeof v.revision === 'string' &&
    /^[1-9][0-9]{0,19}$/.test(v.revision) &&
    BigInt(v.revision) <= 18446744073709551615n &&
    time(v.recorded_at_ms) &&
    v.recorded_at_ms <= point.known &&
    active(v.effective_interval, point.at)
  );
}
export function metadata(scope: Scope, point: Point, signal: AbortSignal) {
  const tenant = scope.asset.tenant_id;
  const root = 'tenants/' + encodeURIComponent(tenant) + '/';
  const cache = new Map<string, unknown>();
  async function get(path: string, optional = false) {
    signal.throwIfAborted();
    if (cache.has(path)) return cache.get(path);
    const response = await scope.read(root + path, signal);
    signal.throwIfAborted();
    if (
      response &&
      (response.code === 0 || response.code === 429 || response.code >= 500)
    )
      throw new Interrupted('Metadata unavailable');
    if (response?.code === 403) throw new Denied();
    if (response?.code === 404 && optional) {
      cache.set(path, null);
      return null;
    }
    if (response?.code !== 200 || !object(response.value))
      throw new Incomplete('Metadata unavailable');
    cache.set(path, response.value);
    return response.value;
  }
  const assetPath = (id: string) => 'assets/' + encodeURIComponent(id);
  const query =
    '?effective_at_ms=' +
    point.at +
    '&known_at_ms=' +
    point.known +
    '&limit=100';
  async function page(id: string, key: 'relationships' | 'bindings') {
    const value = await get(
      assetPath(id) +
        (key === 'relationships' ? '/relationships' : '/signal-bindings') +
        query,
    );
    if (
      !object(value) ||
      value.asset_id !== id ||
      value.effective_at_ms !== point.at ||
      value.known_at_ms !== point.known
    )
      throw new Incomplete('Mismatched snapshot');
    const rows = value[key];
    if (value.next_after !== null || !Array.isArray(rows) || rows.length > 100)
      throw new Incomplete('Incomplete ' + key + ' page');
    if (
      !rows.every((row) => revision(row, tenant, point)) ||
      new Set(rows.map((row) => row.id)).size !== rows.length
    )
      throw new Incomplete('Invalid ' + key + ' evidence');
    return rows;
  }
  async function edges() {
    const id = scope.asset.id;
    const rows = await page(id, 'relationships');
    if (
      !rows.every(
        (r): r is Edge =>
          object(r) &&
          ref(r.relationship_type) &&
          segment(r.source_asset_id) &&
          segment(r.target_asset_id) &&
          (r.source_asset_id === id || r.target_asset_id === id),
      )
    )
      throw new Incomplete('Invalid relationship');
    return rows.filter((r) => r.source_asset_id === id);
  }
  async function bindings(id: string) {
    const rows = await page(id, 'bindings');
    if (
      !rows.every(
        (r): r is Binding =>
          object(r) &&
          object(r.target) &&
          r.target.asset_id === id &&
          ref(r.target.property) &&
          object(r.source) &&
          text(r.source.device_asset_id) &&
          text(r.source.endpoint_id) &&
          text(r.source.signal_id),
      )
    )
      throw new Incomplete('Invalid signal binding');
    return rows;
  }
  async function asset(id: string): Promise<Asset> {
    const v = await get(assetPath(id));
    if (
      !object(v) ||
      v.id !== id ||
      v.tenant_id !== tenant ||
      typeof v.name !== 'string' ||
      !v.name ||
      !ref(v.asset_type)
    )
      throw new Incomplete('Mismatched component');
    return { id, tenant_id: tenant, name: v.name, asset_type: v.asset_type };
  }
  async function definition(path: string, r: Ref) {
    const v = await get(
      path + '/' + encodeURIComponent(r.id) + '/versions/' + r.version,
      true,
    );
    if (v === null) return null;
    if (!object(v) || !matches(v, r))
      throw new Incomplete('Mismatched definition');
    return v;
  }
  async function properties(type: Ref) {
    const v = await definition('asset-types', type);
    if (!v) return null;
    const refs = v.supported_properties;
    if (!Array.isArray(refs) || !refs.every(ref))
      throw new Incomplete('Invalid component definition');
    return refs;
  }
  return {
    asset,
    edges,
    bindings,
    properties,
    property: (r: Ref) => definition('properties', r),
  };
}
