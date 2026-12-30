import { useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

function useCell<T>(value: () => T) {
  const [state, set] = useState(value);
  return [() => state, set] as const;
}
function Chart({ series }: { series: Trace }) {
  const ref = useRef<HTMLDivElement>(null);
  const graph = useRef<ReturnType<typeof plot> | null>(null);
  useLayoutEffect(() => {
    if (!graph.current && ref.current)
      graph.current = plot(ref.current, series);
    graph.current?.update(series);
  }, [series]);
  useLayoutEffect(
    () => () => {
      graph.current?.destroy();
      graph.current = null;
    },
    [],
  );
  return <div ref={ref} />;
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
  const [read, set] = useCell(() => model());
  const [tiles, arrange] = useCell(() => initial());
  const [saved, save] = useCell(() => '');
  const [light, toggle] = useCell(() => false);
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
    <main className={light() ? 'light' : 'dark'}>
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
            <option key={v}>{v}</option>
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
          <div className="grid">
            {active(tiles(), read()).map(({ id, title }) => (
              <article
                key={id}
                data-time={read().time}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const from = e.dataTransfer?.getData('application/x-tile');
                  if (from) reorder(Number(from), id);
                }}
              >
                <div className="bar">
                  <button
                    type="button"
                    draggable={true}
                    aria-label={'Drag ' + panel(id)}
                    onDragStart={(e) =>
                      e.dataTransfer?.setData('application/x-tile', String(id))
                    }
                    onClick={() => shift(id, -1)}
                  >
                    ⠿
                  </button>
                  <input
                    aria-label={'Title for ' + panel(id)}
                    maxLength={48}
                    value={title}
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
                <div className="chart">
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
                    <div key={r.id}>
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
            ))}
          </div>
        </>
      )}
    </main>
  );
}

const root = document.querySelector<HTMLElement>('#app');
if (root) createRoot(root).render(<App />);
