/** @jsxImportSource solid-js */
import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import type { EditorScope } from '../workspace/equipment.tsx';
import {
  fileFingerprint,
  fingerprint,
  isManifest,
  packageRequest,
  publisher,
} from '../workspace/packages.ts';
import { record, text } from '../workspace/traction-contract.ts';
import { Dependencies } from './dependencies.tsx';
import type { Draft } from './document.ts';
import { grafana } from './grafana.ts';

type Evidence = {
  author: string;
  created_at_ms: number;
  reviewer: string | null;
  reviewed_at_ms: number | null;
  publisher: string | null;
  digest: string | null;
  note: string | null;
  published_by: string | null;
  published_at_ms: number | null;
};
function evidence(v: unknown, revision: number): v is Evidence {
  if (
    !record(v, 10) ||
    v.revision !== revision ||
    !text(v.author) ||
    !date(v.created_at_ms)
  )
    return false;
  const published = text(v.published_by) && date(v.published_at_ms);
  if (!published && (v.published_by !== null || v.published_at_ms !== null))
    return false;
  if (v.reviewer === null)
    return (
      !published &&
      v.reviewed_at_ms === null &&
      v.publisher === null &&
      v.digest === null &&
      v.note === null
    );
  return (
    text(v.reviewer) &&
    v.reviewer !== v.author &&
    date(v.reviewed_at_ms) &&
    publisher(v.publisher) &&
    fingerprint(v.digest) &&
    text(v.note)
  );
}
function date(v: unknown) {
  return (
    typeof v === 'number' &&
    Number.isSafeInteger(v) &&
    v > 0 &&
    v <= 8640000000000000
  );
}
const when = (ms: number | null) => (ms ? new Date(ms).toISOString() : '');

async function verifiedFile(
  v: unknown,
  revision: number,
  current: Evidence | undefined,
  signal: AbortSignal,
) {
  if (
    !record(v, 3) ||
    typeof v.file !== 'string' ||
    !publisher(v.publisher) ||
    v.publisher !== current?.publisher ||
    !fingerprint(v.digest) ||
    v.digest !== current.digest
  )
    return;
  if ((await fileFingerprint(v.file)) !== v.digest || signal.aborted) return;
  const m: unknown = JSON.parse(v.file);
  if (!isManifest(m) || m.revision !== revision || m.publisher !== v.publisher)
    return;
  return {
    manifest: m,
    bytes: v.file,
    digest: v.digest,
    name: v.publisher + '-traction-r' + revision,
  };
}
function download(name: string, bytes: string) {
  const link = document.createElement('a');
  link.download = name + '.json';
  link.href = URL.createObjectURL(
    new Blob([bytes], { type: 'application/json' }),
  );
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function Release(props: { scope: EditorScope; draft: Draft }) {
  const d = props.draft;
  const [open, setOpen] = createSignal(false);
  const saved = () => {
    if (
      !open() ||
      d.phase() !== 'ready' ||
      d.problem() ||
      d.dirty() ||
      !d.revision()
    )
      return;
    const layout = d.template();
    if (!layout?.panels.some((p) => p.required)) return;
    const settings = d.catalogue();
    return {
      revision: d.revision(),
      definition: settings ? { ...settings, layout } : layout,
    };
  };
  return (
    <details class="package" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Review and publish</summary>
      <Show
        when={saved()}
        keyed
        fallback={
          <p>
            Save a valid equipment template with a required signal before
            requesting review.
          </p>
        }
      >
        {(snapshot) => (
          <>
            <Dependencies definition={snapshot.definition} />
            <Revision revision={snapshot.revision} scope={props.scope} />
          </>
        )}
      </Show>
    </details>
  );
}
function Revision(props: { scope: EditorScope; revision: number }) {
  const [state, set] = createSignal<Evidence>();
  const [preview, present] = createSignal<ReturnType<typeof grafana>>();
  const [note, setNote] = createSignal('');
  const [name, identify] = createSignal('');
  const [checked, confirm] = createSignal(false);
  const [pending, wait] = createSignal(false);
  const [message, say] = createSignal('');
  const controller = new AbortController();
  const signal = controller.signal;
  onCleanup(() => controller.abort());
  onMount(() => void run('status'));
  const allowed = (action: string) =>
    props.scope.actions.includes('dashboards.' + action);
  async function run(
    action: 'status' | 'review' | 'publish' | 'export' | 'export_pinned',
    save = false,
  ) {
    if (pending()) return;
    if (action !== 'export_pinned') present(undefined);
    wait(true);
    say('Checking release…');
    try {
      const revision = props.revision;
      const extra =
        action === 'review'
          ? { publisher: name(), note: note() }
          : action === 'publish' || action === 'export_pinned'
            ? { digest: state()?.digest }
            : {};
      const r = await packageRequest(props.scope, signal, {
        action,
        revision,
        ...extra,
      });
      if (!r || signal.aborted) return;
      if (r.code === 409) {
        set(undefined);
        present(undefined);
        if (action === 'export_pinned')
          return say('Publication changed or unavailable. Refresh evidence.');
        say(
          'Review or release conflict. A different actor must review the exact saved revision. Refresh evidence.',
        );
        return;
      }
      if (r.code === 200) {
        if (action === 'export' || action === 'export_pinned') {
          const file = await verifiedFile(r.value, revision, state(), signal);
          if (signal.aborted) return;
          if (file && action === 'export') {
            download(file.name, file.bytes);
            say(
              'Package downloaded. Send the publisher and SHA-256 through a separate authenticated channel.',
            );
            return;
          }
          if (file) {
            let next: ReturnType<typeof grafana>;
            try {
              next = grafana(file.manifest, file.digest);
            } catch {
              present(undefined);
              say(
                'Unsupported Grafana text in a title, label, unit or identifier. Export the FleetIQ package or publish a plain-text revision.',
              );
              return;
            }
            if (save && preview()) {
              download(
                file.name + '-grafana',
                JSON.stringify(next.dashboard, null, 2),
              );
              say('Grafana layout downloaded without telemetry.');
            } else {
              present(next);
              say('');
            }
            return;
          }
        } else if (evidence(r.value, revision)) {
          set(r.value);
          say('');
          return;
        }
      }
      set(undefined);
      present(undefined);
      say('Could not verify release evidence. Refresh before continuing.');
    } catch {
      if (!signal.aborted) {
        present(undefined);
        say('Could not verify the package. No file exported.');
      }
    } finally {
      if (!signal.aborted) wait(false);
    }
  }
  return (
    <div class="release">
      <div class="row">
        <strong>Validated template · Revision {props.revision}</strong>
        <button
          type="button"
          disabled={pending()}
          onClick={() => void run('status')}
        >
          Refresh evidence
        </button>
      </div>
      <Show when={state()} keyed>
        {(s) => (
          <>
            <p>
              By {s.author} · {when(s.created_at_ms)}
            </p>
            <Show
              when={s.reviewer}
              fallback={
                <Show
                  when={allowed('review')}
                  fallback={
                    <p>
                      Waiting for a second person with dashboard review access.
                    </p>
                  }
                >
                  <div class="row">
                    <label>
                      Public publisher
                      <input
                        placeholder="rail"
                        value={name()}
                        onInput={(e) => identify(e.currentTarget.value)}
                      />
                    </label>
                    <label>
                      Change note
                      <input
                        placeholder="Describe this revision"
                        value={note()}
                        onInput={(e) => setNote(e.currentTarget.value)}
                      />
                    </label>
                  </div>
                  <label class="attest">
                    <input
                      type="checkbox"
                      checked={checked()}
                      onChange={(e) => confirm(e.currentTarget.checked)}
                    />
                    I verified the template, dependencies and public text. No
                    customer data or credentials are included. I am a different
                    reviewer from the author.
                  </label>
                  <button
                    type="button"
                    disabled={
                      pending() ||
                      !checked() ||
                      !publisher(name()) ||
                      !text(note())
                    }
                    onClick={() => void run('review')}
                  >
                    Approve revision {props.revision}
                  </button>
                </Show>
              }
            >
              <p>
                Reviewed by {s.reviewer} · {when(s.reviewed_at_ms)}
              </p>
              <p>Change · {s.note}</p>
              <p>Publisher · {s.publisher}</p>
              <p>
                SHA-256 · <code>{s.digest}</code>
              </p>
              <Show
                when={s.published_by}
                fallback={
                  <Show
                    when={allowed('publish')}
                    fallback={
                      <p>
                        Waiting for a publisher with dashboard publication
                        access.
                      </p>
                    }
                  >
                    <button
                      type="button"
                      disabled={pending()}
                      onClick={() => void run('publish')}
                    >
                      Publish revision {props.revision}
                    </button>
                  </Show>
                }
              >
                <p>
                  Published by {s.published_by} · {when(s.published_at_ms)}
                </p>
                <Show
                  when={allowed('distribute')}
                  fallback={
                    <p>Export requires dashboard distribution access.</p>
                  }
                >
                  <button
                    type="button"
                    disabled={pending()}
                    onClick={() => void run('export')}
                  >
                    Export package
                  </button>
                  <Show
                    when={preview()}
                    fallback={
                      <button
                        type="button"
                        disabled={pending()}
                        onClick={() => void run('export_pinned')}
                      >
                        Preview Grafana layout
                      </button>
                    }
                  >
                    {(plan) => (
                      <section
                        class="grafana-layout"
                        aria-label="Grafana layout"
                      >
                        <div class="row">
                          <strong>Grafana layout</strong>
                          <span>No telemetry connection</span>
                        </div>
                        <p>
                          Only published panel settings are included. Equipment
                          bindings, readings, quality, investigations and
                          personal or customer edits stay in FleetIQ.
                        </p>
                        <For each={plan().losses}>
                          {(loss) => <p>{loss}</p>}
                        </For>
                        <ol>
                          <For each={plan().dashboard.panels.slice(1)}>
                            {(panel) => (
                              <li>
                                <span>{panel.title}</span>
                                <b>
                                  {panel.type === 'text'
                                    ? 'Placeholder'
                                    : panel.type}{' '}
                                  ·{' '}
                                  {panel.gridPos.w === 24 ? 'wide' : 'standard'}
                                </b>
                              </li>
                            )}
                          </For>
                        </ol>
                        <div class="row">
                          <button
                            type="button"
                            class="action"
                            disabled={pending()}
                            onClick={() => void run('export_pinned', true)}
                          >
                            Download Grafana JSON
                          </button>
                          <button
                            type="button"
                            disabled={pending()}
                            onClick={() => {
                              present(undefined);
                              say('');
                            }}
                          >
                            Close preview
                          </button>
                        </div>
                      </section>
                    )}
                  </Show>
                </Show>
              </Show>
            </Show>
          </>
        )}
      </Show>
      <p role="status">{message()}</p>
    </div>
  );
}
