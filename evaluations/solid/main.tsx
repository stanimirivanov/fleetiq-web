/** @jsxImportSource solid-js */
import { createEffect, createSignal, For, onCleanup, onMount } from 'solid-js';
import { render } from 'solid-js/web';

function Chart(props: { series: Trace }) {
  let el!: HTMLDivElement;
  onMount(() => {
    const graph = plot(el, props.series);
    createEffect(() => graph.update(props.series));
    onCleanup(graph.destroy);
  });
  return <div ref={el} />;
}

import { vehicles } from '../../scenarios/fleet.ts';
import { plot } from '../shared/chart.ts';
import {
  active,
  at,
  initial,
  model,
  move,
  panel,
  restore,
  step,
  type Trace,
} from '../shared/model.ts';
import '../shared/style.css';

function App() {
  const [read, set] = createSignal(model());
  const [tiles, arrange] = createSignal(initial());
  const [saved, save] = createSignal('');
  const [light, toggle] = createSignal(false);
  const reorder = (source: number, target: number) =>
    arrange(move(tiles(), source, target));
  const shift = (id: number, by: number) => {
    const all = active(tiles(), read());
    const target = all[all.findIndex((p) => p.id === id) + by];
    if (target) reorder(id, target.id);
  };
  const seek = (time: number) => set({ ...read(), time });
  const reset = (vehicle: string) => {
    save('');
    arrange(initial());
    set(model(vehicle));
  };
  return (
    <main class={light() ? 'light' : 'dark'}>
      <header>
        <h1>
          Traction <small> / Synthetic replay</small>
        </h1>
        <select
          aria-label="Vehicle"
          value={read().vehicle}
          onChange={(e) => reset(e.currentTarget.value)}
        >
          {vehicles.map((v) => (
            <option>{v}</option>
          ))}
        </select>
        <button type="button" onClick={() => toggle(!light())}>
          {light() ? 'Dark' : 'Light'} theme
        </button>
      </header>
      {read().panels.length === 0 ? (
        <h2>Access denied</h2>
      ) : (
        <>
          <section>
            <select
              aria-label="Window"
              value={read().span}
              onChange={(e) =>
                set(
                  model(
                    read().vehicle,
                    read().end,
                    Number(e.currentTarget.value),
                  ),
                )
              }
            >
              <option value="60">Last 60 s</option>
              <option value="15">Last 15 s</option>
            </select>
            <input
              aria-label="Event second"
              type="range"
              min={read().end - read().span + 1}
              max={read().end}
              value={read().time}
              onInput={(e) => seek(Number(e.currentTarget.value))}
            />
            <output>{read().time} s</output>
            <button type="button" onClick={() => set(step(read()))}>
              Next second
            </button>
            {read().vehicle === 'LOC-417' && read().end - read().span < 48 && (
              <button type="button" onClick={() => seek(48)}>
                Correction at 48 s
              </button>
            )}
            <button type="button" onClick={() => save(JSON.stringify(tiles()))}>
              Save layout
            </button>
            <button
              type="button"
              disabled={!saved()}
              onClick={() => arrange(restore(saved()))}
            >
              Restore layout
            </button>
          </section>
          <div class="grid">
            <For each={active(tiles(), read()).map((t) => t.id)}>
              {(id) => (
                <article
                  data-time={read().time}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const from = e.dataTransfer?.getData('application/x-tile');
                    if (from) reorder(Number(from), id);
                  }}
                >
                  <div class="bar">
                    <button
                      type="button"
                      draggable={true}
                      aria-label={'Drag ' + panel(id)}
                      onDragStart={(e) =>
                        e.dataTransfer?.setData(
                          'application/x-tile',
                          String(id),
                        )
                      }
                      onClick={() => shift(id, -1)}
                    >
                      ⠿
                    </button>
                    <input
                      aria-label={'Title for ' + panel(id)}
                      maxLength={48}
                      value={tiles().find((t) => t.id === id)?.title}
                      onInput={(e) => {
                        const title = e.currentTarget.value;
                        arrange(
                          tiles().map((t) => (t.id === id ? { id, title } : t)),
                        );
                      }}
                    />
                    <button
                      type="button"
                      aria-label={'Move ' + panel(id) + ' earlier'}
                      onClick={() => shift(id, -1)}
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      aria-label={'Move ' + panel(id) + ' later'}
                      onClick={() => shift(id, 1)}
                    >
                      →
                    </button>
                  </div>
                  <div class="chart">
                    <Chart series={read().panels[id] as Trace} />
                    <i
                      style={{
                        left:
                          ((read().time - read().end + read().span - 1) /
                            (read().span - 1)) *
                            100 +
                          '%',
                      }}
                    />
                  </div>
                  <dl>
                    {at(read(), id).map((r) => (
                      <div>
                        <dt>{r.id.split('.')[1]}</dt>
                        <dd>
                          {r.values.length
                            ? r.values.map((v) => v.exact).join(' → ') +
                              ' ' +
                              r.unit
                            : r.quality}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <small>
                    {at(read(), id)[0]?.component} ·{' '}
                    {at(read(), id)[0]?.values.length} interpretations
                  </small>
                </article>
              )}
            </For>
          </div>
        </>
      )}
    </main>
  );
}

const root = document.querySelector<HTMLElement>('#app');
if (root) render(() => <App />, root);
