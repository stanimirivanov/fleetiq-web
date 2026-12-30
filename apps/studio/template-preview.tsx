/** @jsxImportSource solid-js */
import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { resolveTemplate } from '../workspace/resolution.ts';
import { TemplateView } from '../workspace/template-view.tsx';
import type { Template } from '../workspace/traction-contract.ts';
import type { Scope } from '../workspace/traction-controller.ts';
import { synthetic, type Target, targets } from './synthetic.ts';

export function TemplatePreview(props: { scope: Scope; template: Template }) {
  const [selected, select] = createSignal<Target | 'real'>('Six motors');
  const [results, set] = createSignal(new Map<Target, string>());
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  onMount(() => {
    const at = Date.now();
    for (const name of targets) {
      void resolveTemplate(
        synthetic(name),
        props.template,
        { at, known: at, current: true },
        controller.signal,
      ).then((result) => {
        if (result && !controller.signal.aborted)
          set((prev) => new Map(prev).set(name, result.status));
      });
    }
  });
  return (
    <div class="template-preview">
      <h3>Synthetic compatibility</h3>
      <p>
        Check each configuration before publication. Incompatible or unverified
        targets are blocked. Saving preserves a draft only.
      </p>
      <div class="row">
        <For each={targets}>
          {(name) => (
            <button
              type="button"
              aria-pressed={selected() === name}
              onClick={() => select(name)}
            >
              {name} · {results().get(name) ?? 'Checking'}
            </button>
          )}
        </For>
      </div>
      <button
        type="button"
        aria-pressed={selected() === 'real'}
        onClick={() => select('real')}
      >
        Check {props.scope.asset.name}
      </button>
      <Show keyed when={selected()}>
        {(name) =>
          name === 'real' ? (
            <TemplateView scope={props.scope} template={props.template} />
          ) : (
            <TemplateView
              scope={synthetic(name)}
              template={props.template}
              synthetic
            />
          )
        }
      </Show>
    </div>
  );
}
