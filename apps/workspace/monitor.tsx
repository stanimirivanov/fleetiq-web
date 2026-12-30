/** @jsxImportSource solid-js */
import { createSignal, For, Index, Show } from 'solid-js';
import type { Series } from './frames.ts';
import { createMonitor, type Range } from './monitor-state.ts';
import { Reading } from './reading.tsx';
import { instant, type Panel } from './traction-contract.ts';
import type { Scope } from './traction-controller.ts';
import './monitor.css';

type Monitor = ReturnType<typeof createMonitor>;
const utc = (n: number) => instant(String(n));
const inputTime = (n: number) => new Date(n).toISOString().slice(0, -1);
function Controls(props: { monitor: Monitor; close: () => void }) {
  const m = props.monitor;
  const [error, setError] = createSignal('');
  let start!: HTMLInputElement;
  let end!: HTMLInputElement;
  function apply() {
    const from = Date.parse(start.value + 'Z');
    const until = Date.parse(end.value + 'Z');
    if (
      !Number.isFinite(from) ||
      !Number.isFinite(until) ||
      from >= until ||
      until - from > 604800000
    ) {
      setError('Use a positive UTC interval of at most seven days.');
      return;
    }
    setError('');
    m.select({ start: from, end: until });
  }
  return (
    <div class="timeline">
      <div class="row">
        <strong role="status" class="status">
          {m.status()}
        </strong>
        <Show
          when={m.range()}
          fallback={
            <button type="button" onClick={m.pause}>
              Pause
            </button>
          }
        >
          <button
            type="button"
            onClick={() => {
              setError('');
              m.select();
            }}
          >
            Resume live
          </button>
          <button
            type="button"
            disabled={(m.range()?.end ?? 0) - (m.range()?.start ?? 0) < 2}
            onClick={m.zoom}
          >
            Zoom in
          </button>
        </Show>
        <button type="button" onClick={() => void m.refresh()}>
          {m.frame() ? 'Refresh readings' : 'Retry'}
        </button>
        <button type="button" onClick={props.close}>
          Exit monitor
        </button>
      </div>
      <Show when={m.range()} keyed>
        {(r) => (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              apply();
            }}
          >
            <label>
              From (UTC)
              <input
                ref={start}
                type="datetime-local"
                step="0.001"
                required
                value={inputTime(r.start)}
              />
            </label>
            <label>
              Until (UTC, exclusive)
              <input
                ref={end}
                type="datetime-local"
                step="0.001"
                required
                value={inputTime(r.end)}
              />
            </label>
            <button type="submit">Apply range</button>
            <Show when={error()}>
              <span role="alert">{error()}</span>
            </Show>
          </form>
        )}
      </Show>
      <Show when={m.frame()}>
        {(frame) => (
          <p>
            As of {instant(frame().evaluated)} · Generation {frame().generation}{' '}
            · Revision {frame().revision} ·{' '}
            {frame().pending ? 'Projection pending' : 'Projection caught up'}
            {m.restart() ? ' · Projection restarted' : ''}
          </p>
        )}
      </Show>
    </div>
  );
}

function Evidence(props: { series: Series; select: (r: Range) => void }) {
  const s = () => props.series;
  return (
    <>
      <Show when={s().buckets.length}>
        <details>
          <summary>Range by interval · {s().buckets.length} columns</summary>
          <p>
            Good values only · {s().buckets.reduce((n, b) => n + b.excluded, 0)}{' '}
            excluded
          </p>
          <For each={s().buckets}>
            {(b) => (
              <button
                type="button"
                class="interval"
                onClick={() => props.select({ start: b.left, end: b.right })}
              >
                <span>
                  {utc(b.left)} to {utc(b.right)} (exclusive)
                </span>
                <b>
                  {b.count
                    ? b.min + ' – ' + b.max + ' ' + s().unit
                    : 'No good samples'}
                </b>
                <span>
                  {b.count} included · {b.excluded} excluded
                </span>
              </button>
            )}
          </For>
        </details>
      </Show>
      <Show when={s().readings.length}>
        <details>
          <summary>
            Exact evidence · {s().readings.length} of {s().samples}
          </summary>
          <Index each={s().readings}>
            {(r) => (
              <div class="interpretation">
                <strong>
                  {r().exact ?? 'Withheld'} {r().exact !== null && r().unit} ·{' '}
                  {r().quality}
                </strong>
                <p>
                  {instant(r().time)} · {r().basis}
                </p>
                <p>
                  Receipt {instant(r().received)} · Offset {r().offset} ms
                </p>
                <p>
                  Binding {r().binding} · Revision {r().revision}
                </p>
                <p>
                  Effective {instant(r().effective)} · Known{' '}
                  {instant(r().known)}
                </p>
                <code>{JSON.stringify(r().source)}</code>
                <p>
                  Interpretation <code>{r().interpretation}</code>
                </p>
                <Show
                  when={
                    s().readings.length &&
                    Number.isSafeInteger(Number(r().time)) &&
                    Math.abs(Number(r().time)) < 8640000000000000
                  }
                >
                  <button
                    type="button"
                    onClick={() =>
                      props.select({
                        start: Number(r().time),
                        end: Number(r().time) + 1,
                      })
                    }
                  >
                    Inspect this millisecond
                  </button>
                </Show>
              </div>
            )}
          </Index>
        </details>
      </Show>
    </>
  );
}
function Instrument(props: { monitor: Monitor; series: Series }) {
  const s = () => props.series;
  const m = props.monitor;
  return (
    <>
      <Show when={s().coverage === 'partial'}>
        <p class="missing">
          Incomplete history · newest samples only. Zoom in for more detail.
        </p>
      </Show>
      <Show
        when={s().readings[0]}
        fallback={
          <p class="missing">
            {s().coverage === 'unavailable'
              ? 'Signal unavailable'
              : s().coverage === 'archived'
                ? 'History archived'
                : m.range()
                  ? 'No readings in this range'
                  : 'No current reading'}
          </p>
        }
      >
        {(reading) => (
          <>
            <Reading
              data={{
                reading: reading(),
                pending: m.frame()?.pending ?? false,
                evaluated: m.frame()?.evaluated ?? '',
              }}
            />
            <dl>
              <dt>Age</dt>
              <dd>{reading().age} ms</dd>
              <dt>Receipt offset</dt>
              <dd>{reading().offset} ms</dd>
            </dl>
          </>
        )}
      </Show>
      <Evidence series={s()} select={m.select} />
    </>
  );
}
export function CoordinatedView(props: {
  scope: Scope;
  panels: Panel[];
  close: () => void;
}) {
  let root!: HTMLElement;
  const cells = props.panels.map((panel) => ({
    asset: props.scope.asset,
    panel,
  }));
  const m = createMonitor(props.scope, cells, () => root.clientWidth);
  return (
    <section ref={root} aria-label="Telemetry monitor">
      <Controls monitor={m} close={props.close} />
      <div class="instruments coordinated">
        <For each={cells}>
          {(cell) => (
            <article classList={{ wide: cell.panel.width === 'wide' }}>
              <h3>{cell.panel.label}</h3>
              <code>
                {cell.panel.property_id} · v{cell.panel.version}
              </code>
              <Show when={m.series(cell)}>
                {(series) => <Instrument monitor={m} series={series()} />}
              </Show>
            </article>
          )}
        </For>
      </div>
    </section>
  );
}
