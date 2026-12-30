/** @jsxImportSource solid-js */
import { createSignal, onCleanup, onMount, Show } from 'solid-js';
import { createReader } from './catalogue.ts';
import { type Asset, isAssets, isTenants } from './contract.ts';
import { type Investigation, parse } from './investigation.ts';
import { CoordinatedView } from './monitor.tsx';
import { assigned, selection } from './packages.ts';
import { dashboard } from './traction-contract.ts';
import type { Scope } from './traction-controller.ts';

async function resolve(
  link: Investigation,
  read: Scope['read'],
  signal: AbortSignal,
) {
  let cursor: string | null = null;
  for (let page = 0; page < 20; page++) {
    const params = new URLSearchParams({ limit: '100' });
    if (cursor) params.set('after', cursor);
    const r = await read('me/tenants?' + params, signal);
    if (!r || signal.aborted || r.code !== 200 || !isTenants(r.value)) return;
    const t = r.value.tenants.find((t) => t.tenant_id === link.tenant);
    if (!t) {
      if (!r.value.next_after || r.value.next_after === cursor) return;
      cursor = r.value.next_after;
      continue;
    }
    if (
      !t.actions.includes('metadata.read') ||
      !t.actions.includes('dashboards.read') ||
      !t.actions.includes('telemetry.read')
    )
      return;
    const root = 'tenants/' + encodeURIComponent(link.tenant);
    const res = await read(
      root + '/assets/' + encodeURIComponent(link.asset),
      signal,
    );
    if (!res || signal.aborted || res.code !== 200) return;
    const data = { assets: [res.value], next_after: null };
    if (!isAssets(data, link.tenant)) return;
    const asset: Asset | undefined = data.assets[0];
    if (!asset || asset.id !== link.asset) return;
    let doc: ReturnType<typeof dashboard | typeof assigned>;
    if (link.generation) {
      const scope = { asset, read, telemetry: true, denied: () => undefined };
      doc = assigned(await selection(scope, signal, link.generation));
    } else {
      const board = await read(
        root + '/dashboards/traction/revisions/' + link.revision,
        signal,
      );
      if (!board || signal.aborted || board.code !== 200) return;
      doc = dashboard(board.value);
    }
    if (!doc || doc.revision !== link.revision) return;
    return {
      asset,
      doc,
      alerts: t.actions.includes('alerts.read'),
      acknowledge: t.actions.includes('alerts.acknowledge'),
    };
  }
}

export function Reopen(props: {
  hash: string;
  expire: () => void;
  close: () => void;
}) {
  const selection = parse(props.hash);
  const read = createReader(props.expire);
  const controller = new AbortController();
  const [item, show] = createSignal<Awaited<ReturnType<typeof resolve>>>();
  const [status, message] = createSignal('Checking access…');
  function denied() {
    controller.abort();
    show(undefined);
    message(
      'Investigation unavailable. Check current access and the shared selection.',
    );
  }
  onMount(async () => {
    if (!selection) return denied();
    const result = await resolve(selection, read, controller.signal);
    if (controller.signal.aborted) return;
    if (!result) return denied();
    show(result);
  });
  onCleanup(() => controller.abort());
  return (
    <section class="catalogue traction">
      <div class="row">
        <button type="button" onClick={props.close}>
          Back to equipment
        </button>
        <strong>Shared investigation</strong>
      </div>
      <Show when={item()} keyed fallback={<p role="status">{status()}</p>}>
        {(result) => (
          <>
            <h2>
              {result.doc.definition.title} · Revision {result.doc.revision}
            </h2>
            <p>
              {result.asset.tenant_id} · {result.asset.name} · {result.asset.id}
            </p>
            <Show when={selection?.generation}>
              <p>Assignment {selection?.generation}</p>
            </Show>
            <p>
              Dynamic selection · corrections and retention can change these
              results.
            </p>
            <CoordinatedView
              scope={{
                asset: result.asset,
                alerts: result.alerts,
                acknowledge: result.acknowledge,
                read,
                denied,
                telemetry: true,
              }}
              definition={result.doc.definition}
              revision={result.doc.revision}
              generation={selection?.generation}
              catalogue={result.doc.catalogue}
              initial={selection}
              close={props.close}
            />
          </>
        )}
      </Show>
    </section>
  );
}
