/** @jsxImportSource solid-js */
import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { Reading } from './reading.tsx';
import { type Report, resolveTemplate } from './resolution.ts';
import type { Point } from './template-metadata.ts';
import { instant, type Template } from './traction-contract.ts';
import type { Scope } from './traction-controller.ts';
import './template.css';

const utc = (n: number) => instant(String(n));
function installation(interval: { start_ms: number; end_ms: number | null }) {
  return (
    'Installed from ' +
    utc(interval.start_ms) +
    (interval.end_ms === null
      ? ''
      : ' until ' + utc(interval.end_ms) + ' (exclusive)')
  );
}
function parseUtc(input: string) {
  const ms = Date.parse(input + 'Z');
  return Number.isFinite(ms) &&
    new Date(ms).toISOString().slice(0, -1).startsWith(input) &&
    input.length >= 16
    ? ms
    : NaN;
}
export function TemplateView(props: {
  scope: Scope;
  template: Template;
  synthetic?: boolean;
}) {
  const [report, setReport] = createSignal<Report>();
  const [point, setPoint] = createSignal<Point>();
  const [message, setMessage] = createSignal('');
  let controller: AbortController | undefined;
  let effective!: HTMLInputElement;
  let known!: HTMLInputElement;
  async function check(current: boolean) {
    controller?.abort();
    setReport(undefined);
    const now = Date.now();
    const at = current ? now : parseUtc(effective.value);
    const cutoff = current ? now : parseUtc(known.value);
    if (!Number.isFinite(at) || !Number.isFinite(cutoff)) {
      setMessage('Enter both UTC instants.');
      return;
    }
    if (current)
      effective.value = known.value = new Date(now).toISOString().slice(0, -1);
    controller = new AbortController();
    const signal = controller.signal;
    const selection = { at, known: cutoff, current };
    setPoint(selection);
    setMessage('Checking equipment…');
    const result = await resolveTemplate(
      props.scope,
      props.template,
      selection,
      signal,
    );
    if (!signal.aborted && result) {
      setReport(result);
      setMessage('');
    }
  }
  onMount(() => void check(true));
  onCleanup(() => controller?.abort());
  return (
    <section class="equipment-report" aria-label="Equipment compatibility">
      <details>
        <summary>Check another time</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void check(false);
          }}
        >
          <label>
            Effective time (UTC)
            <input
              required
              type="datetime-local"
              step="0.001"
              ref={effective}
            />
          </label>
          <label>
            Known at (UTC)
            <input required type="datetime-local" step="0.001" ref={known} />
          </label>
          <button type="submit">Check time</button>
          <button type="button" onClick={() => void check(true)}>
            Use current time
          </button>
        </form>
        <p>Historical checks show equipment and sensor compatibility only.</p>
      </details>
      <Show when={message()}>
        <p role="status">{message()}</p>
      </Show>
      <Show when={report()} keyed>
        {(result) => (
          <>
            <div class="verdict" data-status={result.status} role="status">
              <strong>{result.status}</strong>
              <span>
                {props.scope.asset.id} ·{' '}
                {result.positions.filter((p) => p.asset).length} components
              </span>
              <span>{result.note}</span>
            </div>
            <Show when={point()} keyed>
              {(p) => (
                <p class="cutoff">
                  Effective {utc(p.at)} · Known at {utc(p.known)}
                </p>
              )}
            </Show>
            <For each={result.positions}>
              {(slot) => (
                <section class="position" aria-label={slot.role.id}>
                  <div class="row">
                    <strong>{slot.role.id}</strong>
                    <Show when={slot.asset}>
                      {(asset) => (
                        <span>
                          {asset().name === asset().id
                            ? asset().id
                            : asset().name + ' · ' + asset().id}
                        </span>
                      )}
                    </Show>
                    <Show when={slot.message}>
                      <span>{slot.message}</span>
                    </Show>
                  </div>
                  <Show when={slot.edge}>
                    {(edge) => (
                      <p class="cutoff">
                        {slot.handover
                          ? 'Replaced ' +
                            slot.handover +
                            ' at ' +
                            utc(edge().effective_interval.start_ms) +
                            ' · '
                          : ''}
                        {installation(edge().effective_interval)}
                      </p>
                    )}
                  </Show>
                  <div class="instruments">
                    <For each={slot.panels}>
                      {(cell) => (
                        <article
                          classList={{ wide: cell.panel.width === 'wide' }}
                        >
                          <h3>{cell.panel.label}</h3>
                          <code>
                            {cell.panel.property_id} · v{cell.panel.version} ·{' '}
                            {cell.panel.kind} · {cell.panel.unit || 'unitless'}
                          </code>
                          <Show
                            when={cell.data}
                            keyed
                            fallback={
                              <p class="missing">
                                {cell.message ||
                                  (result.status !== 'Compatible'
                                    ? 'Blocked by compatibility checks'
                                    : props.synthetic
                                      ? 'Synthetic · sensor available'
                                      : !point()?.current
                                        ? 'Historical metadata only'
                                        : 'Telemetry access required')}
                              </p>
                            }
                          >
                            {(data) => <Reading data={data} />}
                          </Show>
                        </article>
                      )}
                    </For>
                  </div>
                </section>
              )}
            </For>
          </>
        )}
      </Show>
    </section>
  );
}
