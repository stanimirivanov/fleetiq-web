import { createSignal, onCleanup, onMount } from 'solid-js';
import {
  type AssetPage,
  isAssets,
  isTenants,
  type TenantPage,
} from './contract.ts';

type Selection = { tenants: string[]; tenant: string; assets: string[] };
const initial = (): Selection => ({ tenants: [], tenant: '', assets: [] });
function query(trail: string[]) {
  const params = new URLSearchParams({ limit: '25' });
  const last = trail.at(-1);
  if (last) params.set('after', last);
  return '?' + params.toString();
}
export function createReader(expire: () => void) {
  return async function read(
    path: string,
    signal: AbortSignal,
    body?: string,
    method: 'POST' | 'PUT' = 'POST',
  ) {
    try {
      const response = await fetch('/api/v1/' + path, {
        credentials: 'same-origin',
        ...(body === undefined
          ? {}
          : {
              method,
              headers: {
                'Content-Type': 'application/json',
                'X-FleetIQ-CSRF': '1',
              },
              body,
            }),
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      });
      const value: unknown =
        response.status === 200
          ? await response.json().catch(() => null)
          : null;
      if (signal.aborted) return;
      if (response.status === 401) {
        expire();
        return;
      }
      return { code: response.status, value };
    } catch {
      if (!signal.aborted) return { code: 0, value: null };
    }
  };
}
export function createCatalogue(expire: () => void) {
  const [position, setPosition] = createSignal(initial());
  const [page, tenants] = createSignal<TenantPage>();
  const [list, assets] = createSignal<AssetPage>();
  const [tenantMessage, tenantStatus] = createSignal('');
  const [message, status] = createSignal('');
  const selected = () =>
    page()?.tenants.find((t) => t.tenant_id === position().tenant);
  const historyEntries = new Map<string, Selection>();
  let controller: AbortController | undefined;
  function remember(selection: Selection, replace = false) {
    const key = crypto.randomUUID();
    historyEntries.set(key, selection);
    if (replace) history.replaceState({ key }, '');
    else history.pushState({ key }, '');
  }
  function reset(selection: Selection) {
    controller?.abort();
    controller = new AbortController();
    assets(undefined);
    status('');
    setPosition(selection);
    return controller.signal;
  }
  const read = createReader(expire);
  async function loadTenants(next: Selection, denied = false) {
    const signal = reset(next);
    tenants(undefined);
    tenantStatus('Loading tenants…');
    const result = await read('me/tenants' + query(next.tenants), signal);
    if (!result || signal.aborted) return;
    if (result.code !== 200) return tenantStatus('Tenant list unavailable');
    if (!isTenants(result.value))
      return tenantStatus('Incompatible tenant response');
    tenants(result.value);
    tenantStatus(result.value.tenants.length ? '' : 'No assigned tenants');
    if (denied) {
      status('Access denied. Grants refreshed.');
      return;
    }
    if (selected()) await loadAssets(next);
  }
  async function loadAssets(next: Selection) {
    const signal = reset(next);
    const tenant = selected();
    if (!tenant?.actions.includes('metadata.read')) return;
    if (next.tenant === '.' || next.tenant === '..')
      return status('Incompatible tenant identifier');
    status('Loading equipment…');
    const result = await read(
      'tenants/' +
        encodeURIComponent(next.tenant) +
        '/assets' +
        query(next.assets),
      signal,
    );
    if (!result || signal.aborted) return;
    if (result.code === 403) {
      await loadTenants({ ...next, assets: [] }, true);
      return;
    }
    if (result.code !== 200) return status('Equipment unavailable');
    if (!isAssets(result.value, next.tenant))
      return status('Incompatible equipment response');
    assets(result.value);
    status(result.value.assets.length ? '' : 'No equipment found');
  }
  function go(next: Selection, changePage = false) {
    remember(next);
    if (changePage) void loadTenants(next);
    else void loadAssets(next);
  }
  onMount(() => {
    remember(initial(), true);
    const restore = (event: PopStateEvent) => {
      void loadTenants(historyEntries.get(event.state?.key) ?? initial());
    };
    window.addEventListener('popstate', restore);
    void loadTenants(initial());
    onCleanup(() => {
      controller?.abort();
      historyEntries.clear();
      window.removeEventListener('popstate', restore);
    });
  });
  return {
    read,
    denied: () => void loadTenants({ ...position(), assets: [] }, true),
    page,
    list,
    selected,
    position,
    message,
    tenantMessage,
    select: (tenant: string) => go({ ...position(), tenant, assets: [] }),
    tenantPage: (tenants: string[]) => go({ ...initial(), tenants }, true),
    assetPage: (assets: string[]) => go({ ...position(), assets }),
    refreshTenants: () => void loadTenants(position()),
    refreshAssets: () => void loadAssets(position()),
  };
}
