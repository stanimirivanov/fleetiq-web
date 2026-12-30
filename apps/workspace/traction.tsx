/** @jsxImportSource solid-js */

import { createSignal, For, onMount, Show } from 'solid-js';
import { Alerts } from './alerts.tsx';
import { LayoutEditor } from './layout-editor.tsx';
import { CoordinatedView } from './monitor.tsx';
import { Reading } from './reading.tsx';
import { TemplateView } from './template-view.tsx';
import type { Panel } from './traction-contract.ts';
import {
  createPanelReadings,
  createTraction,
  type Scope,
} from './traction-controller.ts';
export function Traction(props: Scope & { close: () => void }) {
  const [monitor, setMonitor] = createSignal(false);
  const board = createTraction(props);
  let heading!: HTMLHeadingElement;
  onMount(() => heading.focus());
  return (
    <section class="traction" aria-label="Traction dashboard">
      <div class="row">
        <button type="button" onClick={props.close}>
          ← Back to equipment
        </button>
        <button
          type="button"
          onClick={() => {
            setMonitor(false);
            void board.refresh();
          }}
        >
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
          <span class="revision">Revision {board.document()?.revision}</span>
        </Show>
      </div>
      <Show when={board.document()} keyed>
        {(doc) =>
          'generation' in doc && (
            <p>
              {doc.publisher} · Assignment {doc.generation}
            </p>
          )
        }
      </Show>
      <Show when={board.layers()} keyed>
        {(layers) => (
          <LayoutEditor
            layers={layers}
            scope={props}
            refresh={() => void board.refresh()}
          />
        )}
      </Show>
      <Show when={!props.telemetry && board.document()?.catalogue?.alerts}>
        <Alerts scope={props} preview={false} />
      </Show>
      <Show when={board.message()}>
        <p role="status">{board.message()}</p>
      </Show>
      <Show when={!board.message()}>
        <Show when={board.document()} keyed>
          {(doc) => (
            <Show
              when={monitor() || (!!doc.catalogue && props.telemetry)}
              fallback={
                <>
                  <Show when={props.telemetry}>
                    <button type="button" onClick={() => setMonitor(true)}>
                      Start live
                    </button>
                  </Show>
                  {doc.definition.schema_version === 3 ? (
                    <TemplateView scope={props} template={doc.definition} />
                  ) : (
                    <DashboardPanels
                      {...props}
                      panels={doc.definition.panels}
                    />
                  )}
                </>
              }
            >
              <CoordinatedView
                scope={props}
                definition={doc.definition}
                revision={doc.revision}
                generation={'generation' in doc ? doc.generation : undefined}
                catalogue={doc.catalogue}
                close={() =>
                  doc.catalogue ? props.close() : setMonitor(false)
                }
              />
            </Show>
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
