/** @jsxImportSource solid-js */
import { createEffect, createSignal, For, Show } from 'solid-js';
import { type Cell, key } from './frames.ts';
import type { createMonitor } from './monitor-state.ts';
import type { Definition } from './traction-contract.ts';
import './schematic.css';

type Monitor = ReturnType<typeof createMonitor>;

// Physical order belongs to this drawing. The equipment resolver owns asset identity.
function positions(d: Definition) {
  if (
    d.schema_version !== 3 ||
    d.root_type.id !== 'locomotive' ||
    d.root_type.version !== 1 ||
    d.component_type.id !== 'motor' ||
    d.component_type.version !== 1 ||
    ![4, 6].includes(d.roles.length)
  )
    return;
  const roles = Array.from(
    { length: d.roles.length },
    (_, i) => 'motor.' + (i + 1),
  );
  if (roles.every((id) => d.roles.some((r) => r.id === id && r.version === 1)))
    return roles;
}
export function createDrilldown(m: Monitor, d: Definition) {
  const [picked, pick] = createSignal<Cell>();
  const all = () => m.selection()?.cells;
  const matches = (a: Cell, b: Cell) =>
    a.role === b.role && a.asset.id === b.asset.id;
  const active = () => {
    const chosen = picked();
    return (
      chosen && all()?.find((c) => matches(c, chosen) && key(c) === key(chosen))
    );
  };
  createEffect(() => {
    if (picked() && !active()) pick(undefined);
  });
  return {
    roles: positions(d),
    active,
    pick,
    cells: () => {
      const selected = active();
      return selected ? all()?.filter((c) => matches(c, selected)) : all();
    },
  };
}

type Drill = ReturnType<typeof createDrilldown>;
function Profile(props: {
  drill: Drill;
  bound: (role: string) => Cell | undefined;
}) {
  const roles = props.drill.roles ?? [];
  return (
    <svg
      viewBox="0 0 960 157"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      stroke-width="2.5"
      stroke-linejoin="round"
    >
      <path d="M4 135H956 M22 141H938" stroke="var(--line)" />
      <path d="M90 95H870V114H90Z M15 91H945V102H15Z" fill="var(--muted)" />
      <path d="M183 29L215 12H741L780 29Z" fill="var(--wash)" />
      <path
        d="M28 80L55 37Q59 28 72 28H888Q901 28 905 37L932 80V97H28Z"
        fill="var(--paper)"
      />
      <path
        d="M33 72H927L932 80V86H28V80Z"
        stroke="none"
        fill="var(--accent)"
      />
      <path
        d="M46 63L63 37H89V63Z M99 37H151V63H99Z M914 63L897 37H871V63Z M861 37H809V63H861Z"
        fill="var(--wash)"
      />
      <path
        d="M166 29V96 M794 29V96 M345 28V72 M615 28V72 M439 39L426 61H521L534 39Z"
        fill="var(--accent)"
      />
      <path d="M466 50H497" stroke="var(--paper)" stroke-width="5" />
      <For each={[192, 362, 545, 645, 703]}>
        {(x) => (
          <path
            transform={'translate(' + x + ' 41)'}
            d="M0 0H44 M0 6H44 M0 12H44 M0 18H44"
            stroke="var(--muted)"
          />
        )}
      </For>
      <For each={roles}>
        {(role, i) => (
          <g
            transform={
              'translate(' + ((i() + 0.5) * 960) / roles.length + ' 114)'
            }
            stroke={props.bound(role) ? 'var(--accent)' : 'var(--muted)'}
          >
            <circle r="20" fill="var(--paper)" stroke-width="4" />
            <circle
              r="14"
              fill={
                props.drill.active()?.role === role
                  ? 'var(--accent)'
                  : 'var(--wash)'
              }
              stroke="none"
            />
            <text
              y="6"
              text-anchor="middle"
              fill={
                props.drill.active()?.role === role
                  ? 'var(--paper)'
                  : 'var(--text)'
              }
              stroke="none"
              font-size="17"
              font-weight="700"
            >
              {i() + 1}
            </text>
            <path d="M0 24V43" stroke-dasharray="3 3" />
          </g>
        )}
      </For>
    </svg>
  );
}

export function Schematic(props: { monitor: Monitor; drill: Drill }) {
  const { monitor: m, drill } = props;
  const bound = (role: string) =>
    m.selection()?.cells.find((c) => c.role === role);
  let origin: HTMLButtonElement | undefined;
  let back!: HTMLButtonElement;
  return (
    <section aria-label="Traction diagram" class="schematic">
      <div class="row">
        <strong>Traction motors</strong>
        <span>
          {m.range() ? 'Newest in range' : 'Latest readings'} · Source units
        </span>
        <Show when={m.frame()?.pending}>
          <span>Projection pending</span>
        </Show>
      </div>
      <Profile drill={drill} bound={bound} />
      <div class="positions" style={{ '--positions': drill.roles?.length }}>
        <For each={drill.roles}>
          {(role) => {
            const cell = () => bound(role);
            const series = () => {
              const c = cell();
              return c && m.series(c);
            };
            return (
              <button
                type="button"
                disabled={!cell()}
                aria-pressed={drill.active()?.role === role}
                onClick={(event) => {
                  origin = event.currentTarget;
                  drill.pick(cell());
                  back.focus();
                  back.scrollIntoView({ block: 'start' });
                }}
              >
                <strong>
                  {role}
                  <Show when={cell()}>{(c) => ' · ' + c().asset.id}</Show>
                </strong>
                <Show
                  when={cell()}
                  fallback={
                    <span>
                      {m.selection()?.positionMessages?.get(role) ??
                        'Unavailable'}
                    </span>
                  }
                >
                  {(c) => (
                    <>
                      <span>{c().panel.label}</span>
                      <Show
                        when={series()?.readings[0]}
                        fallback={
                          <b>
                            {series()?.coverage === 'mismatch'
                              ? 'Withheld · attribution'
                              : series()?.coverage === 'unavailable'
                                ? 'Unavailable'
                                : series()?.coverage === 'archived'
                                  ? 'Archived'
                                  : 'No reading'}
                          </b>
                        }
                      >
                        {(r) => (
                          <>
                            <b>
                              {r().exact === null
                                ? 'Withheld'
                                : r().exact + ' ' + (r().unit ?? '')}
                            </b>
                            <span
                              classList={{
                                caution:
                                  r().quality !== 'good' ||
                                  r().freshness !== 'fresh',
                              }}
                            >
                              {r().quality} · {r().freshness}
                            </span>
                          </>
                        )}
                      </Show>
                    </>
                  )}
                </Show>
              </button>
            );
          }}
        </For>
      </div>
      <Show when={drill.active()}>
        {(chosen) => (
          <div class="row component">
            <button
              ref={back}
              type="button"
              onClick={() => {
                drill.pick(undefined);
                origin?.focus();
                origin?.scrollIntoView({ block: 'center' });
              }}
            >
              Back to diagram
            </button>
            <strong>
              {chosen().role} · {chosen().asset.id}
            </strong>
          </div>
        )}
      </Show>
    </section>
  );
}
