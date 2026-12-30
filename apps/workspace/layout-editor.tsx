/** @jsxImportSource solid-js */
import { createSignal, For, onCleanup, Show } from 'solid-js';
import {
  apply,
  type Edit,
  effective,
  type Layouts,
  layerResult,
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
  const [edits, set] = createSignal(effective(base, sheet));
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
      <Show
        when={!sheet.edits.length || sheet.digest === base.digest}
        fallback={
          <p role="status">
            Earlier edits are pinned to another package. Review before changing
            them.
          </p>
        }
      >
        <fieldset disabled={busy()}>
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
      </Show>
      <p role="status">{message()}</p>
    </details>
  );
}
