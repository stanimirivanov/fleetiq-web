/** @jsxImportSource solid-js */
import { createMemo, createSignal, For, Match, Show, Switch } from 'solid-js';
import type { Series } from './frames.ts';
import type { createMonitor } from './monitor-state.ts';
import { type Gauge, instant, names, type View } from './traction-contract.ts';

type Monitor = ReturnType<typeof createMonitor>;
type Data = { series: Series; monitor: Monitor };
const utc = (n: number) => instant(String(n));

// Compare against integer bands before rounding coordinates to screen pixels.
function floorForBands(value: string) {
  const [mantissa = '', e = '0'] = value
    .replace(/^-/, '')
    .toLowerCase()
    .split('e');
  const [whole = '', part = ''] = mantissa.split('.');
  const digits = whole + part;
  const first = digits.search(/[1-9]/);
  if (first === -1) return 0;
  const point = whole.length + Number(e);
  const integer =
    point - first > 10
      ? Infinity
      : point <= first
        ? 0
        : Number(digits.slice(first, point).padEnd(point - first, '0'));
  return value.startsWith('-')
    ? -integer - Number(/[1-9]/.test(digits.slice(Math.max(0, point))))
    : integer;
}
function Bands(props: { value: string; gauge: Gauge }) {
  const g = props.gauge;
  const at = (x: number) =>
    100 * Math.min(1, Math.max(0, (x - g.min) / (g.max - g.min))) + '%';
  const label = () => {
    const v = floorForBands(props.value);
    return v < g.min
      ? 'Below scale'
      : v < g.warning
        ? 'Normal'
        : v < g.critical
          ? 'Warning'
          : 'Critical';
  };
  return (
    <div class="scale">
      <div class="row">
        <span>Display only</span>
        <strong>{label()}</strong>
      </div>
      <div
        class="track"
        style={{
          background:
            'linear-gradient(to right,#19977e ' +
            at(g.warning) +
            ', #e3a32f ' +
            at(g.warning) +
            ' ' +
            at(g.critical) +
            ',#d2574f ' +
            at(g.critical) +
            ')',
        }}
      >
        <i style={{ left: at(Number(props.value)) }} />
      </div>
      <div class="labels">
        <span>Normal ≥ {g.min}</span>
        <span>Warning ≥ {g.warning}</span>
        <span>Critical ≥ {g.critical}</span>
        <span>Max {g.max}</span>
      </div>
    </div>
  );
}
function Trace(props: Data) {
  const m = props.monitor;
  const buckets = () => props.series.buckets;
  const limits = createMemo(() => {
    const values = buckets().flatMap((b) =>
      b.count ? [Number(b.min), Number(b.max)] : [],
    );
    const low = Math.min(...values),
      high = Math.max(...values);
    return Number.isFinite(high - low) ? { low, high } : undefined;
  });
  const y = (n: string | null) => {
    const l = limits();
    return !l || l.high === l.low
      ? 44
      : 80 - (72 * (Number(n) - l.low)) / (l.high - l.low);
  };
  const selected = () =>
    buckets().find(
      (b) =>
        b.left <= (m.cursor() ?? -Infinity) &&
        b.right > (m.cursor() ?? Infinity),
    );
  return (
    <Show
      when={m.range()}
      fallback={<p>Latest sample only · Pause for history</p>}
    >
      {(r) => {
        const x = (t: number) =>
          (600 * (t - r().start)) / (r().end - r().start);
        return (
          <div class="trace">
            <Show when={limits()} fallback={<p>No plottable range</p>}>
              <b>
                Display scale · {limits()?.low} to {limits()?.high}{' '}
                {props.series.unit}
              </b>
              <svg
                viewBox="0 0 600 90"
                role="img"
                aria-label="Signal range by interval. Blank columns have no good samples."
              >
                <title>Good values · minimum to maximum</title>
                <For each={buckets()}>
                  {(b) => (
                    <Show when={b.count}>
                      <rect
                        x={x(b.left) + 0.4}
                        width={Math.max(1, x(b.right) - x(b.left) - 0.8)}
                        y={y(b.max) - 2}
                        height={Math.max(4, y(b.min) - y(b.max) + 4)}
                        fill="currentColor"
                      >
                        <title>
                          {b.min} – {b.max} {props.series.unit}
                        </title>
                      </rect>
                    </Show>
                  )}
                </For>
                <Show when={m.cursor() !== undefined}>
                  <path
                    stroke="var(--text)"
                    stroke-width="2"
                    d={'M ' + x(m.cursor() ?? 0) + ' 0 v90'}
                  />
                </Show>
              </svg>
            </Show>
            <input
              type="range"
              aria-label="Review time"
              min={r().start}
              max={r().end - 1}
              value={m.cursor() ?? r().end - 1}
              aria-valuetext={utc(m.cursor() ?? r().end - 1)}
              onInput={(e) => m.pointAt(e.currentTarget.valueAsNumber)}
            />
            <div class="labels">
              <span>{utc(r().start)}</span>
              <span>{utc(r().end)} exclusive</span>
            </div>
            <p>Good samples · gaps left blank</p>
            <Show when={selected()}>
              {(b) => (
                <p>
                  Cursor ·{' '}
                  {b().count
                    ? b().min + ' – ' + b().max + ' ' + props.series.unit
                    : 'No good samples'}{' '}
                  · {b().excluded} excluded
                </p>
              )}
            </Show>
          </div>
        );
      }}
    </Show>
  );
}
function Events(props: Data & { timeline: boolean }) {
  const [offset, setOffset] = createSignal(0);
  const rows = () => props.series.readings;
  const start = () => (offset() < rows().length ? offset() : 0);
  const page = () => rows().slice(start(), start() + 4);
  return (
    <div class="events">
      <Show
        when={props.timeline}
        fallback={
          <table>
            <thead>
              <tr>
                <th>Observed · UTC</th>
                <th>Value</th>
                <th>Quality</th>
              </tr>
            </thead>
            <tbody>
              <For each={page()}>
                {(r) => (
                  <tr>
                    <td>{instant(r.time)}</td>
                    <td>
                      {r.exact ?? 'Withheld'} {r.exact !== null && r.unit}
                    </td>
                    <td>{r.quality}</td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
        }
      >
        <p>Newest observations first · cause unknown</p>
        <ol>
          <For each={page()}>
            {(r) => (
              <li>
                <b>{instant(r.time)}</b> · {r.quality}
                <br />
                Received {instant(r.received)}
                <br />
                Known {instant(r.known)}
              </li>
            )}
          </For>
        </ol>
      </Show>
      <div class="row">
        <button
          type="button"
          disabled={!start()}
          onClick={() => setOffset(start() - 4)}
        >
          Newer
        </button>
        <span>
          {start() + 1}–{start() + page().length} of {rows().length}
        </span>
        <button
          type="button"
          disabled={start() + 4 >= rows().length}
          onClick={() => setOffset(start() + 4)}
        >
          Older
        </button>
      </div>
    </div>
  );
}
export function Visual(props: Data & { view: View }) {
  const reading = () => props.series.readings[0];
  const gauge = () => {
    const v = props.view;
    return v.type === 'gauge' ? v : undefined;
  };
  return (
    <>
      <p class="view-name">
        {names[props.view.type]} ·{' '}
        {props.monitor.range() ? 'Latest in window' : 'Live'}
      </p>
      <Switch>
        <Match
          when={
            !props.series.numeric &&
            (gauge() || props.view.type === 'time_series')
          }
        >
          <p>Numeric signal required</p>
        </Match>
        <Match when={props.view.type === 'time_series'}>
          <Trace {...props} />
        </Match>
        <Match when={gauge()}>
          {(g) => (
            <Show when={reading()?.exact}>
              {(x) => <Bands gauge={g()} value={x()} />}
            </Show>
          )}
        </Match>
        <Match when={props.view.type === 'status'}>
          <p class="condition">
            {reading()?.quality === 'good'
              ? '✓ good'
              : reading()?.quality === 'uncertain'
                ? '? uncertain'
                : '× invalid'}{' '}
            · {reading()?.freshness}
          </p>
        </Match>
        <Match
          when={props.view.type === 'timeline' || props.view.type === 'table'}
        >
          <Events {...props} timeline={props.view.type === 'timeline'} />
        </Match>
      </Switch>
    </>
  );
}
