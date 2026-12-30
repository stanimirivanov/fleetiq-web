/** @jsxImportSource solid-js */
import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import type { EditorScope } from '../workspace/equipment.tsx';
import { fetchLayer, reconcile } from '../workspace/layout.ts';
import {
  fingerprint,
  type Inspection,
  inspection,
  isSelection,
  packageRequest,
  publisher,
  type Selection,
  selection,
} from '../workspace/packages.ts';
import { record, text, version } from '../workspace/traction-contract.ts';
import { Dependencies } from './dependencies.tsx';

type Install = {
  digest: string;
  publisher: string;
  revision: number;
  installer: string;
  installed_at_ms: number;
};
type Event = {
  generation: number;
  action: 'activate' | 'rollback' | 'retire';
  digest: string | null;
  actor_id: string;
  recorded_at_ms: number;
};
type Library = { installed: Install[]; history: Event[] };
function library(v: unknown): v is Library {
  return (
    record(v, 2) &&
    Array.isArray(v.installed) &&
    v.installed.length <= 20 &&
    v.installed.every(
      (i) =>
        record(i, 5) &&
        fingerprint(i.digest) &&
        publisher(i.publisher) &&
        version(i.revision) &&
        text(i.installer) &&
        Number.isSafeInteger(i.installed_at_ms),
    ) &&
    Array.isArray(v.history) &&
    v.history.length <= 20 &&
    v.history.every(
      (h) =>
        record(h, 5) &&
        version(h.generation) &&
        text(h.actor_id) &&
        Number.isSafeInteger(h.recorded_at_ms) &&
        (h.action === 'retire'
          ? h.digest === null
          : (h.action === 'activate' || h.action === 'rollback') &&
            fingerprint(h.digest)),
    )
  );
}
type Proposal = Inspection & {
  review: ReturnType<typeof reconcile>;
  action: 'activate' | 'rollback';
};
export function Assignments(props: {
  scope: EditorScope;
  refresh: () => void;
}) {
  const [current, show] = createSignal<{ list: Library; active: Selection }>();
  const [proposal, offer] = createSignal<Proposal>();
  const [busy, wait] = createSignal(false);
  const [message, say] = createSignal('Loading assignments…');
  const controller = new AbortController();
  const signal = controller.signal;
  onCleanup(() => controller.abort());
  const send = (action: string, data: Record<string, unknown> = {}) =>
    packageRequest(props.scope, signal, {
      action,
      asset_id: props.scope.asset.id,
      ...data,
    });
  async function load() {
    const r = await send('library');
    if (!r || signal.aborted) return;
    if (r.code !== 200 || !library(r.value)) {
      say('Assignment history unavailable.');
      return;
    }
    const active = await selection(props.scope, signal);
    if (signal.aborted) return;
    const latest = r.value.history[0];
    if (
      !active ||
      active.generation !== (latest?.generation ?? 0) ||
      active.digest !== (latest?.digest ?? null)
    ) {
      say('Assignment unavailable or changed. Refresh assignments.');
      return;
    }
    show({ list: r.value, active });
    say('');
  }
  onMount(() => void load());
  async function preview(digest: string, action: Proposal['action']) {
    if (busy()) return;
    wait(true);
    offer(undefined);
    say('Rechecking equipment…');
    const r = await send('preview', { digest });
    if (!r || signal.aborted) return;
    const sheet = current()?.active.generation
      ? await fetchLayer(props.scope, signal, 'customer')
      : undefined;
    if (signal.aborted) return;
    wait(false);
    if (
      (current()?.active.generation && !sheet) ||
      r.code !== 200 ||
      !inspection(r.value, digest)
    ) {
      say('Preview unavailable. Refresh assignments.');
      return;
    }
    offer({
      ...r.value,
      action,
      review: sheet ? reconcile(r.value, sheet) : { edits: [], conflicts: [] },
    });
    say(
      r.value.reason
        ? 'Incompatible · ' + r.value.reason
        : 'Compatible with this equipment.',
    );
  }
  async function apply(action: Proposal['action'] | 'retire') {
    const active = current()?.active;
    const target = proposal();
    if (busy() || !active) return;
    if (action !== 'retire' && (target?.action !== action || target.reason))
      return;
    if (
      action === 'retire' &&
      !window.confirm(
        'Retire the dashboard for ' +
          props.scope.asset.name +
          '? Historical investigations remain available.',
      )
    )
      return;
    wait(true);
    const digest = action === 'retire' ? null : target?.digest;
    const r = await send(action, {
      generation: active.generation,
      ...(digest ? { digest } : {}),
    });
    if (!r || signal.aborted) return;
    wait(false);
    offer(undefined);
    if (
      r.code !== 200 ||
      !isSelection(r.value) ||
      r.value.generation !== active.generation + 1 ||
      r.value.digest !== digest
    ) {
      show(undefined);
      say(
        'Assignment conflict or unavailable. Refresh assignments and review the current equipment before trying again.',
      );
      return;
    }
    props.refresh();
  }
  return (
    <div class="release">
      <div class="row">
        <strong>Equipment assignment</strong>
        <button type="button" disabled={busy()} onClick={props.refresh}>
          Refresh assignments
        </button>
      </div>
      <p>
        Changes apply to tenant readers of this equipment. Telemetry and alert
        permissions remain separate.
      </p>
      <p role="status">{message()}</p>
      <Show when={current()} keyed>
        {(c) => (
          <>
            <Show
              when={c.active.manifest}
              keyed
              fallback={
                <p>
                  {c.active.generation
                    ? 'Retired · Assignment ' + c.active.generation
                    : 'Never assigned · Uses the local draft if available'}
                </p>
              }
            >
              {(m) => (
                <div class="row">
                  <strong>
                    Active · {m.publisher} · Revision {m.revision} · Assignment{' '}
                    {c.active.generation}
                  </strong>
                  <button
                    type="button"
                    disabled={busy()}
                    onClick={() => void apply('retire')}
                  >
                    Retire dashboard
                  </button>
                </div>
              )}
            </Show>
            <strong>Recent installations</strong>
            <For
              each={c.list.installed}
              fallback={<p>No installed packages.</p>}
            >
              {(i) => (
                <div class="row">
                  <button
                    type="button"
                    disabled={busy() || c.active.digest === i.digest}
                    onClick={() => void preview(i.digest, 'activate')}
                  >
                    Preview {i.publisher} · Revision {i.revision}
                  </button>
                  <small>
                    Installed by {i.installer} ·{' '}
                    {new Date(i.installed_at_ms).toUTCString()} ·{' '}
                    <code>{i.digest.slice(0, 12)}</code>
                  </small>
                </div>
              )}
            </For>
            <Show when={proposal()} keyed>
              {(p) => (
                <div class="change">
                  <Show
                    when={c.active.manifest}
                    keyed
                    fallback={
                      <strong>
                        {c.active.generation
                          ? 'Restore after retirement'
                          : 'First assignment'}
                      </strong>
                    }
                  >
                    {(m) => (
                      <>
                        <strong>
                          Current · {m.publisher} · Revision {m.revision}
                        </strong>
                        <Dependencies definition={m.definition} />
                      </>
                    )}
                  </Show>
                  <strong>
                    Proposed · {p.manifest.publisher} · Revision{' '}
                    {p.manifest.revision}
                  </strong>
                  <Dependencies definition={p.manifest.definition} />
                  <p>
                    SHA-256 · <code>{p.digest}</code>
                  </p>
                  <Show
                    when={p.review.edits.length || p.review.conflicts.length}
                  >
                    <p>
                      {p.review.edits.length} shared edits carry forward.{' '}
                      {p.review.conflicts.length} need review.
                    </p>
                    <For each={p.review.conflicts}>
                      {(c) => (
                        <p>
                          {c.property} · {c.edit.field} · {c.edit.value} →{' '}
                          {c.incoming ?? 'No compatible panel'}
                        </p>
                      )}
                    </For>
                    <Show when={p.review.conflicts.length}>
                      <p>
                        Conflicting edits stay in history. After switching,
                        resolve them in Workspace under Customer layout.
                      </p>
                    </Show>
                  </Show>
                  <Show when={!p.reason}>
                    <button
                      type="button"
                      disabled={busy()}
                      onClick={() => void apply(p.action)}
                    >
                      {p.action === 'rollback' ? 'Roll back' : 'Activate'} on{' '}
                      {props.scope.asset.name}
                    </button>
                  </Show>
                </div>
              )}
            </Show>
            <Show when={c.list.history.length}>
              <strong>Recent assignment history</strong>
              <For each={c.list.history}>
                {(h) => (
                  <div class="row">
                    <p>
                      #{h.generation} · {h.action} · {h.actor_id} ·{' '}
                      {new Date(h.recorded_at_ms).toUTCString()} ·{' '}
                      {h.digest?.slice(0, 12)}
                    </p>
                    <Show
                      when={
                        h.digest && h.digest !== c.active.digest && h.digest
                      }
                      keyed
                    >
                      {(digest) => (
                        <button
                          type="button"
                          disabled={busy()}
                          onClick={() => void preview(digest, 'rollback')}
                        >
                          Preview rollback to #{h.generation}
                        </button>
                      )}
                    </Show>
                  </div>
                )}
              </For>
            </Show>
          </>
        )}
      </Show>
    </div>
  );
}
