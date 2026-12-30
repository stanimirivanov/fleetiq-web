/** @jsxImportSource solid-js */
import { createEffect, createSignal, For, onCleanup, Show } from 'solid-js';
import type { EditorScope } from '../workspace/equipment.tsx';
import { type Draft, describeSignal, type Property } from './document.ts';

const size = 8;
export function Signals(props: {
  scope: EditorScope;
  draft: Draft;
  signals: Property[];
}) {
  const [query, filter] = createSignal('');
  const [start, page] = createSignal(0);
  const matches = () =>
    props.signals.filter((p) =>
      p.id.toLowerCase().includes(query().toLowerCase().trim()),
    );
  const [details, setDetails] = createSignal(
    new Map<Property, Awaited<ReturnType<typeof describeSignal>>>(),
  );
  createEffect(() => {
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    setDetails(new Map());
    const pending = matches().slice(start(), start() + size);
    async function worker() {
      while (!controller.signal.aborted) {
        const ref = pending.shift();
        if (!ref) return;
        const value = await describeSignal(props.scope, ref, controller.signal);
        if (!controller.signal.aborted)
          setDetails((prev) => new Map(prev).set(ref, value));
      }
    }
    for (let i = 0; i < 4; i++) void worker();
  });
  return (
    <aside aria-label="Available signals" class="signals">
      <h3>
        Signals <small>{props.signals.length}</small>
      </h3>
      <input
        aria-label="Filter by signal ID"
        placeholder="Filter by signal ID"
        type="search"
        value={query()}
        onInput={(e) => {
          filter(e.currentTarget.value);
          page(0);
        }}
      />
      <For
        each={matches().slice(start(), start() + size)}
        fallback={
          <p>
            {props.signals.length
              ? 'No matching IDs.'
              : 'This equipment has no supported signals.'}
          </p>
        }
      >
        {(ref) => {
          const detail = () => details().get(ref);
          const label = () => detail()?.label ?? ref.id;
          return (
            <button
              type="button"
              class="signal"
              aria-label={'Add ' + label()}
              disabled={
                props.draft.locked() ||
                props.draft.panels().length >= 20 ||
                !details().has(ref)
              }
              onClick={() =>
                props.draft.add({
                  label: label(),
                  property_id: ref.id,
                  version: ref.version,
                  width: 'standard',
                })
              }
            >
              <span>
                <strong>{label()}</strong>
                <small>
                  {ref.id} · v{ref.version}
                  {detail()?.unit ? ' · ' + detail()?.unit : ''}
                </small>
              </span>
              <span aria-hidden="true">＋</span>
            </button>
          );
        }}
      </For>
      <Show when={matches().length > size}>
        <div class="row">
          <button
            type="button"
            disabled={start() === 0}
            onClick={() => page(start() - size)}
          >
            Previous
          </button>
          <button
            type="button"
            disabled={start() + size >= matches().length}
            onClick={() => page(start() + size)}
          >
            Next
          </button>
        </div>
      </Show>
    </aside>
  );
}
