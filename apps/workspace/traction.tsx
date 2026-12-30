/** @jsxImportSource solid-js */
import { For, onMount, Show } from 'solid-js';
import { instant, type Panel } from './traction-contract.ts';
import {
  createPanelReadings,
  createTraction,
  type Data,
  type Scope,
} from './traction-controller.ts';

function Reading(props: { data: Data }) {
  return (
    <Show
      when={props.data.reading}
      keyed
      fallback={
        <p class="missing">
          {props.data.pending ? 'Pending' : 'No current reading'}
        </p>
      }
    >
      {(r) => (
        <>
          <div class="measurement">
            <strong>{r.exact ?? 'Withheld'}</strong>
            <Show when={r.exact !== null && r.unit}>
              <span>{r.unit}</span>
            </Show>
          </div>
          <div class="flags">
            <span data-level={r.quality}>{r.quality}</span>
            <span data-level={r.freshness}>{r.freshness}</span>
            <Show when={props.data.pending}>
              <span>Projection pending</span>
            </Show>
          </div>
          <dl>
            <dt>Observed</dt>
            <dd>{instant(r.time)}</dd>
            <dt>Time basis</dt>
            <dd>{r.basis.replaceAll('_', ' ')}</dd>
            <dt>Evaluated</dt>
            <dd>{instant(props.data.evaluated)}</dd>
          </dl>
        </>
      )}
    </Show>
  );
}
export function Traction(props: Scope & { close: () => void }) {
  const board = createTraction(props);
  let heading!: HTMLHeadingElement;
  onMount(() => heading.focus());
  return (
    <section class="traction" aria-label="Traction dashboard">
      <div class="row">
        <button type="button" onClick={props.close}>
          ← Back to equipment
        </button>
        <button type="button" onClick={() => void board.refresh()}>
          Refresh dashboard
        </button>
      </div>
      <div class="row title">
        <div>
          <span class="eyebrow">
            {props.asset.name} · {props.asset.id}
          </span>
          <h2 tabindex="-1" ref={heading}>
            {board.document()?.definition.title ?? 'Traction'}
          </h2>
        </div>
        <Show when={board.document()}>
          {(doc) => <span class="revision">Revision {doc().revision}</span>}
        </Show>
      </div>
      <Show when={board.message()}>
        <p role="status">{board.message()}</p>
      </Show>
      <Show when={!board.message()}>
        <Show when={board.document()} keyed>
          {(doc) => (
            <DashboardPanels {...props} panels={doc.definition.panels} />
          )}
        </Show>
      </Show>
    </section>
  );
}

export function DashboardPanels(props: Scope & { panels: Panel[] }) {
  const reading = createPanelReadings(props, props.panels);
  return (
    <>
      <p class="snapshot-note">
        Snapshot · Freshness is shown at each reading’s evaluation time.
      </p>
      <div class="instruments">
        <For each={props.panels}>
          {(panel) => {
            const data = () => {
              const result = reading(panel);
              return typeof result === 'string' ? null : result;
            };
            return (
              <article classList={{ wide: panel.width === 'wide' }}>
                <h3>{panel.label}</h3>
                <code>
                  {panel.property_id} · v{panel.version}
                </code>
                <Show
                  when={data()}
                  keyed
                  fallback={<p class="missing">{String(reading(panel))}</p>}
                >
                  {(result) => <Reading data={result} />}
                </Show>
              </article>
            );
          }}
        </For>
      </div>
    </>
  );
}
