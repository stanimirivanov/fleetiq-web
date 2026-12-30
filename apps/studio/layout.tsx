/** @jsxImportSource solid-js */
import { createSignal, For, Index, Show } from 'solid-js';
import { text } from '../workspace/traction-contract.ts';
import type { Draft, Property } from './document.ts';
import { SignalFields } from './requirements.tsx';
export function Layout(props: { draft: Draft; signals: Property[] }) {
  const d = props.draft;
  const [dragged, drag] = createSignal<number>();
  const [over, mark] = createSignal<number>();
  function end() {
    drag(undefined);
    mark(undefined);
  }
  return (
    <section class="canvas" aria-label="Panel layout">
      <div class="row">
        <h3>Layout</h3>
        <span>{d.panels().length} / 20 panels</span>
      </div>
      <Show
        when={d.panels().length}
        fallback={
          <div class="empty-layout">
            Choose a signal to add the first panel.
          </div>
        }
      >
        <div class="instruments">
          <Index each={d.panels()}>
            {(panel, i) => {
              const title = 'Panel ' + (i + 1);
              const position = () =>
                props.signals.findIndex(
                  (p) =>
                    p.id === panel().property_id &&
                    p.version === panel().version,
                );
              const move = (to: number) => {
                d.move(i, to);
                document.getElementById('panel-' + to)?.focus();
              };
              return (
                <section
                  class="tile"
                  classList={{
                    wide: panel().width === 'wide',
                    drop: over() === i,
                  }}
                  aria-label={title}
                  id={'panel-' + i}
                  tabindex="-1"
                  onDragOver={(e) => {
                    if (dragged() !== undefined) {
                      e.preventDefault();
                      mark(i);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const from = dragged();
                    if (from !== undefined) d.move(from, i);
                    end();
                  }}
                >
                  <div class="row tile-header">
                    <button
                      type="button"
                      class="grip"
                      disabled={d.locked()}
                      aria-label={'Configure ' + title}
                      onClick={() =>
                        document
                          .getElementById('panel-' + i)
                          ?.querySelector('input')
                          ?.focus()
                      }
                      draggable={!d.locked()}
                      onDragStart={(e) => {
                        drag(i);
                        e.dataTransfer?.setData(
                          'application/x-fleetiq-panel-index',
                          String(i),
                        );
                      }}
                      onDragEnd={end}
                      title="Drag to reorder or click to edit the label"
                    >
                      ⠿ {title}
                    </button>
                    <button
                      type="button"
                      aria-label={'Move panel ' + (i + 1) + ' earlier'}
                      disabled={d.locked() || i === 0}
                      onClick={() => move(i - 1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label={'Move panel ' + (i + 1) + ' later'}
                      disabled={d.locked() || i === d.panels().length - 1}
                      onClick={() => move(i + 1)}
                    >
                      ↓
                    </button>
                  </div>
                  <label>
                    Label
                    <input
                      aria-label={title + ' label'}
                      disabled={d.locked()}
                      aria-invalid={!text(panel().label)}
                      value={panel().label}
                      onInput={(e) =>
                        d.change(i, {
                          ...panel(),
                          label: e.currentTarget.value,
                        })
                      }
                    />
                  </label>
                  <Show
                    when={d.equipment()}
                    fallback={
                      <label>
                        Signal
                        <select
                          aria-label={title + ' signal'}
                          disabled={d.locked()}
                          value={position()}
                          onChange={(e) => {
                            const ref =
                              props.signals[Number(e.currentTarget.value)];
                            if (ref)
                              d.change(i, {
                                ...panel(),
                                property_id: ref.id,
                                version: ref.version,
                              });
                          }}
                        >
                          <Show when={position() < 0}>
                            <option value="-1">
                              {panel().property_id} · v{panel().version}{' '}
                              (unsupported)
                            </option>
                          </Show>
                          <For each={props.signals}>
                            {(ref, j) => (
                              <option value={j()} selected={position() === j()}>
                                {ref.id} · v{ref.version}
                              </option>
                            )}
                          </For>
                        </select>
                      </label>
                    }
                  >
                    <SignalFields
                      panel={panel()}
                      title={title}
                      locked={d.locked()}
                      change={(value) => d.change(i, value)}
                    />
                  </Show>
                  <label>
                    Width
                    <select
                      aria-label={title + ' width'}
                      disabled={d.locked()}
                      value={panel().width}
                      onChange={(e) =>
                        d.change(i, {
                          ...panel(),
                          width:
                            e.currentTarget.value === 'wide'
                              ? 'wide'
                              : 'standard',
                        })
                      }
                    >
                      <option value="standard">Standard</option>
                      <option value="wide">Wide · full row</option>
                    </select>
                  </label>
                  <div class="row tile-footer">
                    <button
                      type="button"
                      disabled={d.locked() || d.panels().length >= 20}
                      onClick={() => d.add(panel(), i + 1)}
                    >
                      Duplicate
                    </button>
                    <button
                      type="button"
                      disabled={d.locked()}
                      onClick={() => d.change(i)}
                    >
                      Remove
                    </button>
                  </div>
                </section>
              );
            }}
          </Index>
        </div>
      </Show>
    </section>
  );
}
