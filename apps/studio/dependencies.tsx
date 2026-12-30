/** @jsxImportSource solid-js */
import { For, Show } from 'solid-js';
import { type Portable, template } from '../workspace/packages.ts';

export function Dependencies(props: { definition: Portable }) {
  const layout = () => template(props.definition);
  const requirement = (required: boolean) =>
    required ? 'required' : 'optional';
  const catalogue = () => {
    const doc = props.definition;
    return doc.schema_version === 4 ? doc : undefined;
  };
  function view(i: number) {
    const v = catalogue()?.views[i];
    return v?.type === 'gauge'
      ? 'gauge (' + [v.min, v.warning, v.critical, v.max].join(' / ') + ')'
      : (v?.type ?? 'value');
  }
  return (
    <div class="dependencies">
      <div>
        <strong>{layout().title}</strong>
        <p>
          {layout().root_type.id} v{layout().root_type.version} →{' '}
          {layout().component_type.id} v{layout().component_type.version}
        </p>
        <For each={layout().roles}>
          {(r) => (
            <p>
              {r.id} v{r.version} · {requirement(r.required)}
            </p>
          )}
        </For>
      </div>
      <div>
        <strong>Signal requirements</strong>
        <For each={layout().panels}>
          {(p, i) => (
            <p>
              {p.label} · {p.property_id} v{p.version} · {p.kind} {p.unit} ·{' '}
              {requirement(p.required)} · {p.width} · {view(i())}
            </p>
          )}
        </For>
        <Show when={catalogue()}>
          {(v) => (
            <p>
              {v().instructions} {v().alerts ? 'Includes alert list' : ''}
            </p>
          )}
        </Show>
      </div>
    </div>
  );
}
