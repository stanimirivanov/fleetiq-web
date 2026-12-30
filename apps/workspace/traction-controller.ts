import { createSignal, onCleanup, onMount } from 'solid-js';
import type { Asset } from './contract.ts';
import { type Layouts, loadLayouts } from './layout.ts';
import { assigned, selection } from './packages.ts';
import {
  dashboard,
  type Panel,
  segment,
  snapshot,
} from './traction-contract.ts';

type Reader = (
  path: string,
  signal: AbortSignal,
  body?: string,
  method?: 'POST' | 'PUT',
) => Promise<{ code: number; value: unknown } | undefined>;
export type Data = NonNullable<ReturnType<typeof snapshot>>;
export type Scope = {
  actions?: readonly string[];
  asset: Asset;
  telemetry: boolean;
  alerts?: boolean;
  acknowledge?: boolean;
  read: Reader;
  denied: () => void;
};
type Result = Data | string;
const key = (panel: Panel) =>
  JSON.stringify([panel.property_id, panel.version]);
export function createTraction(scope: Scope) {
  const [document, setDocument] =
    createSignal<ReturnType<typeof dashboard | typeof assigned>>();
  const [layers, setLayers] = createSignal<Layouts>();
  const [message, setMessage] = createSignal('Loading dashboard…');
  let controller: AbortController | undefined;
  function clear() {
    controller?.abort();
    setDocument(undefined);
    setLayers(undefined);
  }
  async function refresh() {
    clear();
    controller = new AbortController();
    const signal = controller.signal;
    setMessage('Loading dashboard…');
    const asset = scope.asset;
    if (!segment(asset.tenant_id) || !segment(asset.id))
      return setMessage('Unsupported equipment identifier');
    const current = await selection(scope, signal);
    if (signal.aborted) return;
    if (!current)
      return setMessage('Assignment unavailable. Refresh to retry.');
    if (current.generation > 0) {
      const selected = assigned(current);
      if (!selected) return setMessage('Dashboard retired for this equipment.');
      if (!current.manifest || !current.digest) return;
      const result = await loadLayouts(scope, signal, {
        generation: current.generation,
        digest: current.digest,
        manifest: current.manifest,
      });
      if (signal.aborted) return;
      if (!result) return setMessage('Layout unavailable. Refresh to retry.');
      setLayers(result.layers);
      setDocument({
        ...selected,
        definition: result.definition,
        ...(selected.catalogue
          ? { catalogue: { ...selected.catalogue, layout: result.definition } }
          : {}),
      });
      setMessage('');
      return;
    }
    const root = `tenants/${encodeURIComponent(asset.tenant_id)}`;
    const response = await scope.read(root + '/dashboards/traction', signal);
    if (!response || signal.aborted) return;
    if (response.code === 403) return scope.denied();
    if (response.code === 404) return setMessage('No saved traction dashboard');
    if (response.code !== 200) return setMessage('Dashboard unavailable');
    const doc = dashboard(response.value);
    if (!doc) return setMessage('Incompatible dashboard response');

    setDocument(doc);
    if (!scope.telemetry && doc.definition.schema_version !== 3) {
      setMessage('Telemetry access required');
      return;
    }
    setMessage('');
  }
  onMount(() => {
    void refresh();
  });
  onCleanup(() => controller?.abort());
  return {
    document,
    layers,
    message,
    refresh,
  };
}

export function createPanelReadings(scope: Scope, panels: Panel[]) {
  const [results, setResults] = createSignal(new Map<string, Result>());
  const controller = new AbortController();
  const signal = controller.signal;
  async function load() {
    const asset = scope.asset;
    if (!scope.telemetry || !segment(asset.tenant_id) || !segment(asset.id))
      return;
    const root = `tenants/${encodeURIComponent(asset.tenant_id)}`;
    const work = [...new Map(panels.map((p) => [key(p), p])).values()];
    async function worker() {
      while (!signal.aborted) {
        const panel = work.shift();
        if (!panel) return;
        const path = `${root}/assets/${encodeURIComponent(asset.id)}/properties/${encodeURIComponent(panel.property_id)}/versions/${panel.version}/current`;
        const result = await scope.read(path, signal);
        if (!result || signal.aborted) return;
        if (result.code === 403) {
          controller.abort();
          setResults(new Map());
          scope.denied();
          return;
        }
        let reading: Result = 'Reading unavailable';
        if (result.code === 404) reading = 'Property unavailable';
        if (result.code === 200)
          reading =
            snapshot(result.value, asset, panel) ?? 'Incompatible reading';
        setResults((values) => new Map(values).set(key(panel), reading));
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, work.length) }, worker));
  }

  onMount(() => {
    void load();
  });
  onCleanup(() => controller.abort());
  return (p: Panel) =>
    results().get(key(p)) ??
    (scope.telemetry ? 'Loading reading…' : 'Telemetry access required');
}
