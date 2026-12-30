/** @jsxImportSource solid-js */
import { createSignal, onCleanup, onMount, Show } from 'solid-js';
import type { EditorScope } from '../workspace/equipment.tsx';
import { CoordinatedView } from '../workspace/monitor.tsx';
import { DashboardPanels } from '../workspace/traction.tsx';
import { text } from '../workspace/traction-contract.ts';
import { Customer } from './customer.tsx';
import { createDraft, type Loaded, load } from './document.ts';
import { Layout } from './layout.tsx';
import { Release } from './release.tsx';
import { EquipmentFields } from './requirements.tsx';
import { Signals } from './signals.tsx';
import { TemplatePreview } from './template-preview.tsx';

export function Studio(props: EditorScope) {
  const [base, setBase] = createSignal<Loaded>();
  const [message, setMessage] = createSignal('Opening traction…');
  let request: AbortController | undefined;
  async function reload() {
    request?.abort();
    request = new AbortController();
    const signal = request.signal;
    setBase(undefined);
    setMessage('Opening traction…');
    const data = await load(props, signal);
    if (!data || signal.aborted) return;
    if (typeof data === 'string') setMessage(data);
    else setBase(data);
  }
  onMount(() => {
    void reload();
  });
  onCleanup(() => request?.abort());
  return (
    <div class="studio">
      <Show
        when={props.actions.some((a) =>
          [
            'dashboards.review',
            'dashboards.assign',
            'dashboards.install',
          ].includes(a),
        )}
      >
        <Customer scope={props} />
      </Show>
      <Show
        when={base()}
        keyed
        fallback={
          <div class="row">
            <button type="button" onClick={props.close}>
              ← Back to equipment
            </button>
            <p role="status">{message()}</p>
            <button type="button" onClick={() => void reload()}>
              Retry
            </button>
          </div>
        }
      >
        {(data) => <Editor scope={props} data={data} reload={reload} />}
      </Show>
    </div>
  );
}
function Editor(props: {
  scope: EditorScope;
  data: Loaded;
  reload: () => Promise<void>;
}) {
  const d = createDraft(props.scope, props.data);
  const [preview, show] = createSignal(!d.authorized());
  const [narrow, resize] = createSignal(false);
  const discard = () =>
    !d.dirty() ||
    window.confirm('Discard unsaved changes and leave this draft?');
  const warn = (e: BeforeUnloadEvent) => {
    if (d.dirty()) e.preventDefault();
  };
  onMount(() => window.addEventListener('beforeunload', warn));
  onCleanup(() => window.removeEventListener('beforeunload', warn));
  return (
    <>
      <div class="row draft-bar">
        <button
          type="button"
          class="back"
          onClick={() => {
            if (discard()) props.scope.close();
          }}
        >
          ← Back to equipment
        </button>
        <span>{props.scope.asset.name} · Traction</span>
        <span class="badge">
          {d.revision() ? 'Revision ' + d.revision() : 'New draft'}
          {d.dirty() ? ' · Unsaved' : ''}
        </span>
        <button
          type="button"
          disabled={d.phase() === 'saving'}
          onClick={() => {
            if (discard()) void props.reload();
          }}
        >
          Reload latest
        </button>
        <button
          type="button"
          disabled={!preview() && !!d.problem()}
          onClick={() => show(!preview())}
        >
          {preview() ? (d.locked() ? 'View layout' : 'Edit layout') : 'Preview'}
        </button>
        <Show when={d.authorized()}>
          <button
            type="button"
            disabled={d.locked() || d.copying()}
            onClick={() => void d.detach()}
          >
            Copy assigned layout to draft
          </button>
          <button
            type="button"
            class="save"
            disabled={
              d.phase() !== 'retry' &&
              (d.locked() || !d.dirty() || !!d.problem())
            }
            onClick={() => void d.commit()}
          >
            {d.phase() === 'retry'
              ? 'Retry save'
              : 'Save revision ' + (d.revision() + 1)}
          </button>
        </Show>
      </div>
      <p class="scope-note">
        Saving changes the traction draft for unassigned equipment in{' '}
        <strong>{props.scope.asset.tenant_id}</strong>.{' '}
        {d.equipment() ? 'Real equipment target' : 'Preview uses'}{' '}
        {props.scope.asset.name}.
      </p>
      <Show
        when={props.scope.actions.some((a) =>
          [
            'dashboards.review',
            'dashboards.publish',
            'dashboards.distribute',
          ].includes(a),
        )}
      >
        <Release scope={props.scope} draft={d} />
      </Show>
      <Show when={d.notice()}>
        <p role="status" class="notice">
          {d.notice()}
        </p>
      </Show>
      <Show when={!d.authorized()}>
        <p class="notice">
          Read-only. Editing this revision requires dashboard edit access.
        </p>
      </Show>
      <Show
        when={preview()}
        fallback={
          <>
            <div class="draft-heading">
              <label>
                Dashboard title
                <input
                  disabled={d.locked()}
                  aria-invalid={!text(d.title())}
                  value={d.title()}
                  onInput={(e) => d.rename(e.currentTarget.value)}
                />
              </label>
              <Show when={d.problem()}>
                <span role="status">{d.problem()}</span>
              </Show>
            </div>
            <Show
              when={d.equipment()}
              fallback={
                <button
                  type="button"
                  class="repeat"
                  disabled={d.locked()}
                  onClick={d.repeat}
                >
                  {d.panels().length
                    ? 'Repeat over components'
                    : 'Use motor template'}
                </button>
              }
            >
              <EquipmentFields draft={d} />
            </Show>
            <div class="design" classList={{ repeating: !!d.equipment() }}>
              <Show when={!d.equipment()}>
                <Signals
                  draft={d}
                  scope={props.scope}
                  signals={props.data.signals}
                />
              </Show>
              <Layout draft={d} signals={props.data.signals} />
            </div>
            <div class="row presentation">
              <label>
                Instructions
                <input
                  disabled={d.locked()}
                  value={d.instructions()}
                  placeholder="Optional plain text"
                  onInput={(e) => d.instruct(e.currentTarget.value)}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  disabled={d.locked()}
                  checked={d.alerts()}
                  onChange={(e) => d.include(e.currentTarget.checked)}
                />{' '}
                Include alert list
              </label>
            </div>
          </>
        }
      >
        <section class="preview traction" aria-label="Dashboard preview">
          <div class="row">
            <h2>{d.title()}</h2>
            <button
              type="button"
              aria-pressed={narrow()}
              onClick={() => resize(true)}
            >
              Narrow
            </button>
            <button
              type="button"
              aria-pressed={!narrow()}
              onClick={() => resize(false)}
            >
              Wide
            </button>
          </div>
          <div classList={{ narrow: narrow() }}>
            <Show
              when={props.scope.telemetry && d.catalogue()}
              keyed
              fallback={
                <>
                  <Show when={d.catalogue()}>
                    {(v) => (
                      <p class="instructions">
                        {v().instructions} · Telemetry access required for view
                        preview
                      </p>
                    )}
                  </Show>
                  <Show
                    when={d.template()}
                    keyed
                    fallback={
                      <DashboardPanels {...props.scope} panels={d.panels()} />
                    }
                  >
                    {(template) => (
                      <TemplatePreview
                        template={template}
                        scope={props.scope}
                      />
                    )}
                  </Show>
                </>
              }
            >
              {(v) => (
                <CoordinatedView
                  preview
                  scope={props.scope}
                  definition={v.layout}
                  catalogue={v}
                  close={() => show(false)}
                />
              )}
            </Show>
          </div>
        </section>
      </Show>
    </>
  );
}
