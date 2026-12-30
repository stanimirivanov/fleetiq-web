/** @jsxImportSource solid-js */
import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import {
  type Alert,
  detail,
  phases,
  queue,
  receipt,
} from './alert-contract.ts';
import { instant } from './traction-contract.ts';
import type { Scope } from './traction-controller.ts';

export function Alerts(props: { scope: Scope; preview: boolean }) {
  const scope = props.scope;
  const base =
    'tenants/' + encodeURIComponent(scope.asset.tenant_id) + '/alerts';
  const path = (a: Alert) =>
    base + '/' + encodeURIComponent(a.rule) + '/revisions/' + a.revision;
  const [page, show] = createSignal<ReturnType<typeof queue>>();
  const [phase, filter] = createSignal('');
  const [selected, select] = createSignal<ReturnType<typeof detail>>();
  const [status, message] = createSignal('');
  let active: AbortController | undefined;
  function begin() {
    active?.abort();
    active = new AbortController();
    show(undefined);
    select(undefined);
    message('Loading alerts…');
    return active.signal;
  }
  async function load(after?: string) {
    const signal = begin();
    const params = new URLSearchParams({ limit: '10' });
    if (phase()) params.set('phase', phase());
    if (after) params.set('after', after);
    const r = await scope.read(base + '?' + params, signal);
    if (!r || signal.aborted) return;
    if (r.code === 403) return scope.denied();
    const data = r.code === 200 ? queue(r.value) : undefined;
    if (!data) return message('Alert queue unavailable.');
    show(data);
    message(data.items.length ? '' : 'No alerts on this page.');
  }
  async function open(a: Alert) {
    const signal = begin();
    const r = await scope.read(path(a), signal);
    if (!r || signal.aborted) return;
    if (r.code === 403) return scope.denied();
    const next = r.code === 200 ? detail(r.value, a) : undefined;
    if (!next) return message('Alert detail unavailable.');
    select(next);
    message(
      next.version !== a.version
        ? 'Alert changed since the list was read. Review the current version.'
        : '',
    );
  }
  async function acknowledge() {
    const a = selected();
    if (
      !a ||
      props.preview ||
      !scope.acknowledge ||
      a.ack ||
      !['pending', 'firing'].includes(a.phase)
    )
      return;
    const signal = begin();
    message('Recording acknowledgement…');
    const r = await scope.read(
      path(a) + '/acknowledgement',
      signal,
      JSON.stringify({ expected_version: a.version }),
      'PUT',
    );
    if (!r || signal.aborted) return;
    if (r.code === 403) return scope.denied();
    if (r.code === 409)
      return message(
        'Alert changed or was already acknowledged. Refresh before reviewing again.',
      );
    const ack = r.code === 200 ? receipt(r.value, a.version) : undefined;
    if (!ack)
      return message(
        'Acknowledgement unconfirmed. Refresh to check the current version.',
      );
    select({ ...a, ack });
    message('');
  }
  onMount(() => {
    if (scope.alerts) void load();
  });
  onCleanup(() => active?.abort());
  return (
    <section class="queue" aria-label="Tenant alerts">
      <div class="row">
        <h3>Tenant alerts</h3>
        <span>Current queue · all equipment · independent of chart time</span>
      </div>
      <Show when={scope.alerts} fallback={<p>Alert read access required.</p>}>
        <div class="row">
          <label>
            Phase{' '}
            <select
              aria-label="Alert phase"
              value={phase()}
              onChange={(e) => {
                filter(e.currentTarget.value);
                void load();
              }}
            >
              <option value="">Open</option>
              <For each={phases}>{(p) => <option value={p}>{p}</option>}</For>
            </select>
          </label>
          <button type="button" onClick={() => void load()}>
            {selected() ? 'Back to alerts' : 'Refresh alerts'}
          </button>
          <Show when={page()?.cursor}>
            {(cursor) => (
              <button type="button" onClick={() => void load(cursor())}>
                Next alerts
              </button>
            )}
          </Show>
        </div>
        <Show when={status()}>
          <p role="status">{status()}</p>
        </Show>
        <For each={page()?.items}>
          {(a) => (
            <div class="row alert-line">
              <strong>{a.phase}</strong>
              <span>
                {a.target} · {a.rule} r{a.revision} · v{a.version}
              </span>
              <span>{instant(a.at)}</span>
              <span>{a.ack ? 'Acknowledged' : ''}</span>
              <button type="button" onClick={() => void open(a)}>
                Review {a.rule} r{a.revision}
              </button>
            </div>
          )}
        </For>
        <Show when={selected()} keyed>
          {(a) => (
            <div class="alert-line">
              <strong>
                {a.phase} · {a.rule} r{a.revision} · v{a.version}
              </strong>
              <p>
                {a.scope} → {a.target} ·{' '}
                {a.selected ? 'Selected for processing' : 'No longer selected'}
              </p>
              <p>
                {a.property} v{a.propertyVersion} · {a.comparison} {a.threshold}{' '}
                {a.unit}
              </p>
              <p>
                Transition {instant(a.at)} · Recorded {instant(a.recorded)} ·
                Latest event {instant(a.last)}
              </p>
              <p>Evaluation · {a.evaluation}</p>
              <p>
                {a.output === null ? 'Output unknown' : 'Output ' + a.output}
              </p>
              <Show
                when={a.ack}
                fallback={
                  <Show
                    when={
                      scope.acknowledge &&
                      !props.preview &&
                      ['pending', 'firing'].includes(a.phase)
                    }
                  >
                    <p>
                      Acknowledgement records a review. The phase and
                      notifications stay unchanged.
                    </p>
                    <button type="button" onClick={acknowledge}>
                      Acknowledge version {a.version}
                    </button>
                  </Show>
                }
              >
                {(ack) => (
                  <p role="status">
                    Acknowledged by {ack().actor} · {instant(ack().at)}
                  </p>
                )}
              </Show>
            </div>
          )}
        </Show>
      </Show>
    </section>
  );
}
