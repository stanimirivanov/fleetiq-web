/** @jsxImportSource solid-js */
import { createSignal, For, onCleanup, Show } from 'solid-js';
import {
  apply,
  type Edit,
  effective,
  fetchLayer,
  type Layouts,
  layerResult,
  reconcile,
  type Sheet,
} from './layout.ts';
import { packageRequest, template } from './packages.ts';
import { type Template, text } from './traction-contract.ts';
import type { Scope } from './traction-controller.ts';
import './layout.css';

type Context = { scope: Scope; layers: Layouts; refresh: () => void };
export function LayoutEditor(props: Context) {
  const { base, customer, personal } = props.layers;
  const original = template(base.manifest.definition);
  return (
    <section class="layout-settings" aria-label="Assigned layout">
      <div class="row">
        <span class="eyebrow">Equipment layout</span>
        <span>Customer revision {customer.revision}</span>
        <Show when={personal}>
          {(mine) => <span>Personal revision {mine().revision}</span>}
        </Show>
      </div>
      <Show when={reconcile(base, customer).conflicts.length}>
        <p role="status">
          Some shared edits need review by an assignment administrator. These
          fields use the manufacturer layout.
        </p>
      </Show>
      <Show when={personal && reconcile(base, personal).conflicts.length}>
        <p role="status">Review conflicting widths in My layout.</p>
      </Show>
      <Show when={props.scope.actions?.includes('dashboards.assign')}>
        <Fields {...props} source={original} sheet={customer} />
      </Show>
      <Show when={personal}>
        {(mine) => (
          <Fields
            {...props}
            source={apply(original, effective(base, customer))}
            sheet={mine()}
          />
        )}
      </Show>
    </section>
  );
}
function Fields(props: Context & { source: Template; sheet: Sheet }) {
  const { sheet, source } = props;
  const { base } = props.layers;
  const shared = sheet.layer === 'customer';
  const title = shared ? 'Customer' : 'My';
  const initial = reconcile(base, sheet);
  const [edits, set] = createSignal(initial.edits);
  const [pending, conflicts] = createSignal(initial.conflicts);
  const [restoring, restore] = createSignal(0);
  let earlier!: HTMLInputElement;
  function preview(candidate: Sheet) {
    const result = reconcile(base, candidate);
    conflicts(result.conflicts);
    set(result.edits);
    restore(candidate === sheet ? 0 : candidate.revision);
    say('');
  }
  async function history() {
    const n = earlier.valueAsNumber;
    if (!Number.isInteger(n) || n < 1 || n >= sheet.revision)
      return say('Choose an earlier revision.');
    wait(true);
    const old = await fetchLayer(
      props.scope,
      controller.signal,
      sheet.layer,
      n,
    );
    if (controller.signal.aborted) return;
    wait(false);
    if (!old) return say('Revision unavailable. Check access and refresh.');
    preview(old);
  }
  const [busy, wait] = createSignal(false);
  const [message, say] = createSignal('');
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  function field(panel: number, key: Edit['field']) {
    return (
      edits().find((e) => e.panel === panel && e.field === key)?.value ?? ''
    );
  }
  function change(panel: number, key: Edit['field'], value: string) {
    const other = edits().filter((e) => e.panel !== panel || e.field !== key);
    if (key === 'label' && value) other.push({ panel, field: 'label', value });
    if (key === 'width' && (value === 'standard' || value === 'wide'))
      other.push({ panel, field: 'width', value });
    set(other);
    say('');
  }
  async function save(values: Edit[]) {
    if (busy()) return;
    if (values.some((e) => !text(e.value)))
      return say(
        'Remove surrounding spaces and control characters from labels.',
      );
    wait(true);
    const { signal } = controller;
    const r = await packageRequest(props.scope, signal, {
      action: 'save_layout',
      asset_id: props.scope.asset.id,
      layer: sheet.layer,
      revision: sheet.revision,
      generation: base.generation,
      digest: base.digest,
      edits: values,
    });
    if (signal.aborted) return;
    wait(false);
    if (r?.code === 409)
      return say(
        'Layout or assignment changed elsewhere. Copy unsaved edits before refreshing the dashboard.',
      );
    if (
      r?.code !== 200 ||
      !layerResult(r.value, sheet.layer) ||
      r.value.revision !== sheet.revision + 1 ||
      r.value.generation !== base.generation ||
      r.value.digest !== base.digest
    )
      return say(
        'Save unconfirmed. Refresh the dashboard to check the latest revision.',
      );
    props.refresh();
  }
  return (
    <details>
      <summary>{title} layout</summary>
      <p>
        {shared
          ? 'Shared with viewers of this equipment. Leave a label blank to use the manufacturer label.'
          : 'Only you see these widths. Inherit uses the customer layout.'}
      </p>
      <Show when={sheet.revision > 1}>
        <div class="row">
          <label>
            Earlier {sheet.layer} revision
            <input
              type="number"
              min="1"
              max={sheet.revision - 1}
              ref={earlier}
              value={sheet.revision - 1}
            />
          </label>
          <button
            type="button"
            disabled={busy()}
            onClick={() => void history()}
          >
            Preview revision
          </button>
        </div>
      </Show>
      <Show when={restoring()}>
        <p role="status">Restoring revision {restoring()} as a new revision.</p>
      </Show>
      <For each={pending()}>
        {(conflict) => (
          <div class="layout-review">
            <strong>
              {conflict.property} · {conflict.edit.field}
            </strong>
            <p>Saved · {conflict.edit.value}</p>
            <p>
              {conflict.target
                ? 'Incoming · ' + conflict.incoming
                : 'No unique compatible panel in this package.'}
            </p>
            <div class="row">
              <Show when={conflict.target}>
                {(target) => (
                  <button
                    type="button"
                    disabled={busy()}
                    onClick={() => {
                      change(
                        target(),
                        conflict.edit.field,
                        conflict.edit.value,
                      );
                      conflicts((items) =>
                        items.filter((item) => item !== conflict),
                      );
                    }}
                  >
                    Keep {conflict.edit.value}
                  </button>
                )}
              </Show>
              <button
                type="button"
                disabled={busy()}
                onClick={() =>
                  conflicts((items) =>
                    items.filter((item) => item !== conflict),
                  )
                }
              >
                {conflict.target ? 'Use incoming' : 'Drop this edit'}
              </button>
            </div>
          </div>
        )}
      </For>
      <fieldset disabled={busy() || !!pending().length}>
        <legend>
          {shared ? 'Shared panel settings' : 'Private panel settings'}
        </legend>
        <For each={source.panels}>
          {(p, i) => (
            <div class="layout-line">
              <div>
                <strong>{p.label}</strong>
                <small>
                  {p.property_id} · v{p.version}
                </small>
              </div>
              <Show when={shared}>
                <label>
                  Customer label {i() + 1}
                  <input
                    maxlength="128"
                    placeholder={p.label}
                    value={field(i() + 1, 'label')}
                    onInput={(e) =>
                      change(i() + 1, 'label', e.currentTarget.value)
                    }
                  />
                </label>
              </Show>
              <label>
                {title} width {i() + 1}
                <select
                  value={field(i() + 1, 'width')}
                  onChange={(e) =>
                    change(i() + 1, 'width', e.currentTarget.value)
                  }
                >
                  <option value="">Inherit · {p.width}</option>
                  <option value="standard">Standard</option>
                  <option value="wide">Wide</option>
                </select>
              </label>
            </div>
          )}
        </For>
        <div class="row">
          <button
            class="action"
            type="button"
            onClick={() => void save(edits())}
          >
            Save {title.toLowerCase()} layout
          </button>
          <button
            type="button"
            disabled={!sheet.revision}
            onClick={() => void save([])}
          >
            Reset {title.toLowerCase()} layout
          </button>
        </div>
      </fieldset>
      <button type="button" disabled={busy()} onClick={() => preview(sheet)}>
        Cancel edits
      </button>
      <p role="status">{message()}</p>
    </details>
  );
}
