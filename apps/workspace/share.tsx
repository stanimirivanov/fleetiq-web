/** @jsxImportSource solid-js */
import { createEffect, createSignal, Show } from 'solid-js';
import { fragment, type Investigation, parse } from './investigation.ts';
export function Share(props: { selection: Investigation }) {
  const [open, toggle] = createSignal(false);
  const [copied, mark] = createSignal('');
  const hash = () => fragment(props.selection);
  const link = () => location.origin + '/' + hash();
  createEffect(() => {
    hash();
    mark('');
  });
  async function copy() {
    const text = link();
    try {
      await navigator.clipboard.writeText(text);
      if (link() === text) mark('Copied.');
    } catch {
      mark('Select the link and copy it manually.');
    }
  }
  return (
    <div class="share">
      <button
        type="button"
        aria-expanded={open()}
        onClick={() => {
          toggle(!open());
          mark('');
        }}
      >
        {open() ? 'Hide link' : 'Share investigation'}
      </button>
      <Show when={open()}>
        <Show
          when={parse(hash())}
          fallback={<p>Selection outside shareable limits.</p>}
        >
          <p>
            Anyone with the link can see equipment identifiers, time and
            revision. Share only with intended reviewers. Recipients need
            current access. Results may change.
          </p>
          <div class="row">
            <input
              aria-label="Investigation link"
              readonly
              value={link()}
              onFocus={(e) => e.currentTarget.select()}
            />
            <button type="button" onClick={copy}>
              Copy link
            </button>
          </div>
          <p role="status">{copied()}</p>
        </Show>
      </Show>
    </div>
  );
}
