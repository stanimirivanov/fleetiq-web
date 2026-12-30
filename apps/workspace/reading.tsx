/** @jsxImportSource solid-js */
import { Show } from 'solid-js';
import { instant } from './traction-contract.ts';
import type { Data } from './traction-controller.ts';
export function Reading(props: { data: Data }) {
  return (
    <Show
      when={props.data.reading}
      keyed
      fallback={
        <p class="missing">
          {props.data.pending ? 'Pending' : 'No current reading'}
        </p>
      }
    >
      {(r) => (
        <>
          <div class="measurement">
            <strong>{r.exact ?? 'Withheld'}</strong>
            <Show when={r.exact !== null && r.unit}>
              <span>{r.unit}</span>
            </Show>
          </div>
          <div class="flags">
            <span data-level={r.quality}>{r.quality}</span>
            <span data-level={r.freshness}>{r.freshness}</span>
            <Show when={props.data.pending}>
              <span>Projection pending</span>
            </Show>
          </div>
          <dl>
            <dt>Observed</dt>
            <dd>{instant(r.time)}</dd>
            <dt>Time basis</dt>
            <dd>{r.basis.replaceAll('_', ' ')}</dd>
            <dt>Evaluated</dt>
            <dd>{instant(props.data.evaluated)}</dd>
          </dl>
        </>
      )}
    </Show>
  );
}
