import { batch, createSignal, onCleanup, onMount } from 'solid-js';
import {
  type Cell,
  columns,
  decode,
  distinct,
  key,
  type Mode,
  target,
  windowMode,
} from './frames.ts';
import {
  type Focus,
  type Investigation,
  matchesPanel,
} from './investigation.ts';
import { prepare, type Selection } from './prepare.ts';
import type { Definition } from './traction-contract.ts';
import type { Scope } from './traction-controller.ts';

export type Range = { start: number; end: number };
export function createMonitor(
  scope: Scope,
  definition: Definition,
  width: () => number,
  initial?: Investigation,
) {
  const [focus, highlight] = createSignal<Focus | null>(initial?.focus ?? null);
  const [cursor, pointAt] = createSignal<number | undefined>(
    initial?.cursor ?? undefined,
  );
  const [range, setRange] = createSignal<Range | undefined>(
    initial ? { start: initial.start, end: initial.end } : undefined,
  );
  const [frame, setFrame] = createSignal<ReturnType<typeof decode>>();
  const [status, setStatus] = createSignal('Connecting');
  const [restart, setRestart] = createSignal(false);
  const [selection, setSelection] = createSignal<Selection>();
  let recorded = initial?.known ?? 0;
  let sharedCutoff = !!initial;
  let indexes = new Map<string, number>();
  function clear() {
    batch(() => {
      setFrame(undefined);
      setSelection(undefined);
    });
  }
  let active: AbortController | undefined;
  let timer: number | undefined;
  let failures = 0;
  let generation: string | undefined;
  let disposed = false;
  const stop = () => {
    active?.abort();
    window.clearTimeout(timer);
  };
  function retry(message: string) {
    const seconds = Math.min(30, 2 ** Math.min(5, ++failures));
    clear();
    setStatus(message + ' · retry in ' + seconds + ' s');
    timer = window.setTimeout(refresh, 1000 * seconds);
  }
  async function refresh() {
    if (disposed) return;
    stop();
    if (document.hidden) {
      clear();
      setStatus('Suspended');
      return;
    }
    active = new AbortController();
    const signal = active.signal;
    const fixed = range();
    const now = Date.now();
    const point = fixed
      ? { at: fixed.end - 1, known: recorded, current: false }
      : { at: now, known: now, current: true };
    const plan = await prepare(scope, definition, point, signal);
    if (signal.aborted) return;
    if (!plan) {
      clear();
      return;
    }
    if (
      focus() &&
      !plan.cells.some((c) => matchesPanel(focus(), definition, c))
    ) {
      clear();
      setStatus('Focused panel unavailable for this selection');
      return;
    }
    const targets = distinct(plan.cells);
    if (!targets.length) {
      if (plan.interrupted) return retry('Metadata unavailable');
      batch(() => {
        setFrame(undefined);
        setSelection(plan);
        setStatus(plan.status ?? 'No eligible signals');
      });
      return;
    }
    const mode: Mode = fixed
      ? windowMode(
          fixed.start,
          fixed.end,
          columns(width(), fixed.end - fixed.start, targets.length),
        )
      : { type: 'live' };
    const body = JSON.stringify({ mode, targets: targets.map(target) });
    const response = await scope.read(
      'tenants/' +
        encodeURIComponent(scope.asset.tenant_id) +
        '/telemetry/query',
      signal,
      body,
    );
    if (signal.aborted || !response) return;
    if (response.code === 403 || response.code === 401) {
      stop();
      clear();
      setStatus('Access denied');
      scope.denied();
      return;
    }
    if (response.code !== 200) {
      if (response.code === 429) return retry('Capacity limited');
      if (response.code === 0 || response.code >= 500)
        return retry('Connection interrupted');
      clear();
      setStatus('Read unavailable');
      return;
    }
    try {
      const next = decode(response.value, targets, mode);
      if (generation !== undefined && next.generation !== generation)
        setRestart(true);
      generation = next.generation;
      failures = 0;
      batch(() => {
        indexes = new Map(targets.map((c, i) => [key(c), i]));
        setSelection(plan);
        setStatus(fixed ? 'Paused' : 'Live');
        setFrame(next);
      });
      if (!fixed) timer = window.setTimeout(refresh, 1000);
    } catch {
      clear();
      setStatus('Incompatible telemetry response');
    }
  }
  function select(next?: Range) {
    stop();
    failures = 0;
    // Only a reopened investigation pins knowledge across changes of window.
    if (!next) sharedCutoff = false;
    if (!sharedCutoff) recorded = Date.now();
    batch(() => {
      clear();
      pointAt(undefined);
      if (!next) highlight(null);
      setRange(next);
      setStatus('Connecting');
    });
    void refresh();
  }
  function pause() {
    const end = (frame()?.clock ?? Date.now()) + 1;
    select({ start: end - 900000, end });
  }
  function zoom() {
    const r = range();
    if (r) {
      const pin = cursor();
      const width = Math.ceil((r.end - r.start) / 2);
      const start =
        pin === undefined
          ? r.end - width
          : Math.max(
              r.start,
              Math.min(pin - Math.floor(width / 2), r.end - width),
            );
      select({ start, end: start + width });
      pointAt(pin);
    }
  }
  onMount(() => {
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    void refresh();
  });
  onCleanup(() => {
    disposed = true;
    stop();
    document.removeEventListener('visibilitychange', refresh);
    window.removeEventListener('online', refresh);
  });
  return {
    focus,
    highlight,
    known: () => recorded,
    cursor,
    pointAt,
    status,
    selection,
    range,
    frame,
    select,
    pause,
    zoom,
    restart,
    refresh,
    series: (cell: Cell) => frame()?.series[indexes.get(key(cell)) ?? -1],
  };
}
