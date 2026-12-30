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
import type { Scope } from './traction-controller.ts';

export type Range = { start: number; end: number };
export function createMonitor(
  scope: Scope,
  cells: Cell[],
  width: () => number,
) {
  const [range, setRange] = createSignal<Range>();
  const [frame, setFrame] = createSignal<ReturnType<typeof decode>>();
  const [status, setStatus] = createSignal('Connecting');
  const [restart, setRestart] = createSignal(false);
  const targets = distinct(cells);
  const indexes = new Map(targets.map((c, i) => [key(c), i]));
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
    setFrame(undefined);
    setStatus(message + ' · retry in ' + seconds + ' s');
    timer = window.setTimeout(refresh, 1000 * seconds);
  }
  async function refresh() {
    if (disposed) return;
    stop();
    if (document.hidden) {
      setFrame(undefined);
      setStatus('Suspended');
      return;
    }
    active = new AbortController();
    const signal = active.signal;
    const fixed = range();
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
      setFrame(undefined);
      setStatus('Access denied');
      scope.denied();
      return;
    }
    if (response.code !== 200) {
      if (response.code === 429) return retry('Capacity limited');
      if (response.code === 0 || response.code >= 500)
        return retry('Connection interrupted');
      setFrame(undefined);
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
        setStatus(fixed ? 'Paused' : 'Live');
        setFrame(next);
      });
      if (!fixed) timer = window.setTimeout(refresh, 1000);
    } catch {
      setFrame(undefined);
      setStatus('Incompatible telemetry response');
    }
  }
  function select(next?: Range) {
    stop();
    failures = 0;
    batch(() => {
      setFrame(undefined);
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
    if (r)
      select({
        start: r.start + Math.floor((r.end - r.start) / 2),
        end: r.end,
      });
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
    status,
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
