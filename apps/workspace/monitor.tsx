/** @jsxImportSource solid-js */
import { createSignal, For, Index, Show } from 'solid-js';
import { Alerts } from './alerts.tsx';
import { type Cell, key, type Series } from './frames.ts';
import { type Investigation, matchesPanel, panelRef } from './investigation.ts';
import { createMonitor, type Range } from './monitor-state.ts';
import { Provenance } from './provenance.tsx';
import { Reading } from './reading.tsx';
import { createDrilldown, Schematic } from './schematic.tsx';
import { Share } from './share.tsx';
import type { Catalogue, View } from './traction-contract.ts';
import { type Definition, instant } from './traction-contract.ts';
import type { Scope } from './traction-controller.ts';
import { Visual } from './visuals.tsx';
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

function Evidence(props: {
  scope: Scope;
  cell: Cell;
  series: Series;
  select: (r: Range) => void;
}) {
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
                <Show when={props.cell.expected}>
                  {(a) => (
                    <Show when={b.left < a().start}>
                      <span>
                        {b.right <= a().start
                          ? 'Outside verified interval'
                          : 'Spans a boundary · clipped to verified interval'}
                      </span>
                    </Show>
                  )}
                </Show>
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
                <Show when={r().interpretation} keyed>
                  {(_id) => (
                    <Provenance
                      scope={props.scope}
                      cell={props.cell}
                      reading={r()}
                    />
                  )}
                </Show>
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
function Instrument(props: {
  scope: Scope;
  view: View | undefined;
  cell: Cell;
  monitor: Monitor;
  series: Series;
}) {
  const s = () => props.series;
  const m = props.monitor;
  return (
    <>
      <Show when={s().filtered}>
        <p>{s().filtered} outside verified attribution</p>
      </Show>
      <Show when={s().samples > s().readings.length}>
        <p class="missing">
          Showing newest {s().readings.length} of {s().samples} exact readings.
          Narrow the interval for more.
        </p>
      </Show>
      <Show when={s().coverage === 'partial'}>
        <p class="missing">
          Incomplete history · newest samples only. Zoom in for more detail.
        </p>
      </Show>
      <Show
        when={s().readings[0]}
        fallback={
          <p class="missing">
            {s().coverage === 'mismatch'
              ? 'Reading outside verified attribution'
              : s().coverage === 'unavailable'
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
            <Show when={props.view}>
              {(v) => <Visual series={s()} view={v()} monitor={m} />}
            </Show>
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
      <Evidence
        scope={props.scope}
        cell={props.cell}
        series={s()}
        select={m.select}
      />
    </>
  );
}
export function CoordinatedView(props: {
  scope: Scope;
  definition: Definition;
  catalogue?: Catalogue | undefined;
  preview?: boolean;
  revision?: number;
  generation?: number | undefined;
  initial?: Investigation | undefined;
  close: () => void;
}) {
  let root!: HTMLElement;
  const m = createMonitor(
    props.scope,
    props.definition,
    () => root.clientWidth,
    props.initial,
  );
  const drill = createDrilldown(m, props.definition);
  return (
    <section ref={root} aria-label="Telemetry monitor">
      <Controls monitor={m} close={props.close} />
      <Show when={m.range() && m.frame() && props.revision}>
        {(revision) => (
          <Share
            selection={{
              tenant: props.scope.asset.tenant_id,
              asset: props.scope.asset.id,
              revision: revision(),
              generation: props.generation,
              start: m.range()?.start ?? 0,
              end: m.range()?.end ?? 0,
              known: m.known(),
              cursor: m.cursor() ?? null,
              focus: m.focus(),
            }}
          />
        )}
      </Show>
      <Show when={m.focus() && !m.frame()}>
        <button
          type="button"
          onClick={() => {
            m.highlight(null);
            void m.refresh();
          }}
        >
          Clear panel focus
        </button>
      </Show>
      <Show when={props.catalogue?.instructions}>
        {(msg) => (
          <aside class="instructions">
            <b>Instructions</b>
            <p>{msg()}</p>
          </aside>
        )}
      </Show>
      <Show when={props.catalogue?.alerts}>
        <Alerts scope={props.scope} preview={!!props.preview} />
      </Show>
      <Show when={m.cursor() !== undefined}>
        <p class="cutoff">
          Review time · {utc(m.cursor() ?? 0)}{' '}
          <button type="button" onClick={() => m.pointAt(undefined)}>
            Clear cursor
          </button>
        </p>
      </Show>
      <Show when={m.selection()?.point}>
        {(p) => (
          <p class="cutoff">
            Equipment effective {utc(p().at)} · Known at {utc(p().known)}
          </p>
        )}
      </Show>
      <For each={m.selection()?.notices}>{(note) => <p>{note}</p>}</For>
      <Show when={drill.roles && m.selection()}>
        <Schematic monitor={m} drill={drill} />
      </Show>
      <div class="instruments coordinated">
        <Index each={drill.cells()}>
          {(cell) => (
            <Show when={key(cell())} keyed>
              {(_identity) => (
                <article
                  classList={{
                    wide: cell().panel.width === 'wide',
                    focused: matchesPanel(m.focus(), props.definition, cell()),
                  }}
                >
                  <Show when={m.range() && props.revision}>
                    <button
                      type="button"
                      class="focus-panel"
                      aria-pressed={matchesPanel(
                        m.focus(),
                        props.definition,
                        cell(),
                      )}
                      onClick={() =>
                        m.highlight(
                          matchesPanel(m.focus(), props.definition, cell())
                            ? null
                            : panelRef(props.definition, cell()),
                        )
                      }
                    >
                      Focus panel
                    </button>
                  </Show>
                  <Show when={cell().role}>
                    <span class="eyebrow">
                      {cell().role} · {cell().asset.id}
                    </span>
                  </Show>
                  <h3>{cell().panel.label}</h3>
                  <code>
                    {cell().panel.property_id} · v{cell().panel.version}
                  </code>
                  <Show when={cell().handover}>
                    {(h) => (
                      <p>
                        Replaced {h().previous} at {utc(h().at)}
                      </p>
                    )}
                  </Show>
                  <Show when={cell().expected}>
                    {(a) => (
                      <>
                        <p>
                          Binding {a().binding} · Revision {a().revision}
                        </p>
                        <Show when={(m.range()?.start ?? Infinity) < a().start}>
                          <p>
                            Window clipped at {utc(a().start)} · Installation or
                            binding changed
                          </p>
                        </Show>
                      </>
                    )}
                  </Show>
                  <Show when={m.series(cell())}>
                    {(series) => (
                      <Instrument
                        scope={props.scope}
                        view={
                          props.catalogue?.views[
                            props.definition.panels.findIndex(
                              (p) => p === cell().panel,
                            )
                          ]
                        }
                        cell={cell()}
                        monitor={m}
                        series={series()}
                      />
                    )}
                  </Show>
                </article>
              )}
            </Show>
          )}
        </Index>
      </div>
    </section>
  );
}
