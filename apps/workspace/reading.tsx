/** @jsxImportSource solid-js */
import { Show } from 'solid-js';
import { alternate } from './display.ts';
import { ReadingTime, useDisplayUnit } from './presentation.tsx';
import type { Data } from './traction-controller.ts';
export function Reading(props: { data: Data }) {
  const unit = useDisplayUnit();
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
          <Show
            when={alternate(r.exact, r.unit, unit())}
            fallback={
              <div class="measurement">
                <strong>{r.exact ?? 'Withheld'}</strong>
                <Show when={r.exact !== null && r.unit}>
                  <span>{r.unit}</span>
                </Show>
              </div>
            }
          >
            {(converted) => (
              <>
                <div class="measurement">
                  <strong>≈{converted()}</strong>
                  <span>{unit()}</span>
                </div>
                <small>
                  Source {r.exact} {r.unit}
                </small>
              </>
            )}
          </Show>
          <div class="flags">
            <span data-level={r.quality}>{r.quality}</span>
            <span data-level={r.freshness}>{r.freshness}</span>
            <Show when={props.data.pending}>
              <span>Projection pending</span>
            </Show>
          </div>
          <dl>
            <dt>Observed</dt>
            <dd>
              <ReadingTime ms={r.time} />
            </dd>
            <dt>Time basis</dt>
            <dd>{r.basis.replaceAll('_', ' ')}</dd>
            <dt>Evaluated</dt>
            <dd>
              <ReadingTime ms={props.data.evaluated} />
            </dd>
          </dl>
        </>
      )}
    </Show>
  );
}
