/** @jsxImportSource solid-js */
import { createSignal, onCleanup, Show } from 'solid-js';
import type { Cell, Series } from './frames.ts';
import { instant, readChange } from './traction-contract.ts';
import type { Scope } from './traction-controller.ts';

type Reading = Series['readings'][number];
function matches(a: Reading, b: Reading) {
  return (
    a.interpretation === b.interpretation &&
    a.time === b.time &&
    a.known === b.known &&
    a.effective === b.effective &&
    a.exact === b.exact &&
    a.unit === b.unit &&
    a.quality === b.quality &&
    a.basis === b.basis &&
    a.binding === b.binding &&
    a.revision === b.revision &&
    Object.entries(a.source).every(([k, v]) => b.source[k] === v)
  );
}
export function Provenance(props: {
  scope: Scope;
  cell: Cell;
  reading: Reading;
}) {
  const [status, set] = createSignal('');
  const [verified, show] = createSignal<Reading>();
  let active: AbortController | undefined;
  function back() {
    active?.abort();
    set('');
    show(undefined);
  }
  async function inspect() {
    back();
    active = new AbortController();
    const signal = active.signal;
    const { cell, reading, scope } = props;
    const { asset, panel } = cell;
    const path = [
      'tenants',
      asset.tenant_id,
      'assets',
      asset.id,
      'properties',
      panel.property_id,
      'versions',
      String(panel.version),
      'interpretations',
      reading.interpretation,
    ]
      .map(encodeURIComponent)
      .join('/');
    set('Checking interpretation…');
    const r = await scope.read(path, signal);
    if (!r || signal.aborted) return;
    if (r.code === 403) return scope.denied();
    const result =
      r.code === 200
        ? readChange(r.value, asset, panel, reading.time, cell.expected)
        : undefined;
    if (!result || !matches(result, reading))
      return set(
        'Evidence unavailable · missing or inconsistent with the selected reading.',
      );
    show(result);
    set('Verified interpretation');
  }
  onCleanup(() => active?.abort());
  return (
    <div class="provenance">
      <Show
        when={status()}
        fallback={
          <button type="button" onClick={inspect}>
            Review interpretation
          </button>
        }
      >
        <p role="status">{status()}</p>
        <Show when={verified()}>
          {(r) => (
            <>
              <p>
                {props.cell.asset.id} · {props.cell.panel.property_id} v
                {props.cell.panel.version}
              </p>
              <p>
                Message {String(r().source.message_id)} · Output{' '}
                {String(r().source.output_index)}
              </p>
              <p>
                Protocol {String(r().source.protocol_package_id)} v
                {String(r().source.protocol_package_version)} · Signal{' '}
                {String(r().source.signal_id)}
              </p>
              <p>
                Observed {instant(r().time)} · Received {instant(r().received)}
              </p>
              <p>Receipt offset {r().offset} ms · Cause unknown</p>
            </>
          )}
        </Show>
        <button type="button" onClick={back}>
          Back to readings
        </button>
      </Show>
    </div>
  );
}
