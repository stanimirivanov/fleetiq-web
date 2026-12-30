import { type Reading, sample, workload } from '../../scenarios/fleet.ts';

type Tile = { id: number; title: string };
export const initial = () =>
  workload.map(({ name }, id) => ({ title: name, id }));
export function restore(json: string): Tile[] {
  const v: unknown = JSON.parse(json);
  if (
    !Array.isArray(v) ||
    v.length !== workload.length ||
    new Set(v.map((p) => p?.id)).size !== workload.length ||
    v.some(
      (p) =>
        !Number.isInteger(p?.id) ||
        !workload[p.id] ||
        typeof p.title !== 'string' ||
        p.title.length > 48,
    )
  )
    throw Error('Invalid layout');
  return v.map(({ id, title }) => ({ id, title }));
}
export function move(tiles: Tile[], source: number, target: number) {
  const result = tiles.slice();
  const from = result.findIndex((t) => t.id === source),
    to = result.findIndex((t) => t.id === target);
  const tile = result[from];
  if (tile && to >= 0) {
    result.splice(from, 1);
    result.splice(to, 0, tile);
  }
  return result;
}
export function trace(vehicle: string, end: number, span: number) {
  const panels = workload.map(() => ({
    xs: [] as number[],
    ys: [] as (number | null)[],
    rows: [] as Reading[][],
  }));
  for (let t = end - span + 1; t <= end; t++) {
    const frame = sample(vehicle, t);
    if (frame.kind === 'denied') return [];
    let offset = 0;
    panels.forEach((p, i) => {
      if (vehicle === 'LOC-418' && (i === 4 || i === 5)) return;
      const row = frame.signals.slice(offset, offset + 5);
      offset += 5;
      const last = row[0]?.values.at(-1);
      p.xs.push(t);
      p.ys.push(last ? Number(last.exact) : null);
      p.rows.push(row);
    });
  }
  return panels;
}
export type Trace = ReturnType<typeof trace>[number];
export function model(vehicle = 'LOC-417', end = 59, span = 60) {
  return { vehicle, end, span, time: end, panels: trace(vehicle, end, span) };
}
export type Replay = ReturnType<typeof model>;
export function active(layout: Tile[], replay: Replay) {
  return layout.filter(({ id }) => replay.panels[id]?.xs.length);
}
export function at(replay: Replay, id: number) {
  return (
    replay.panels[id]?.rows[replay.time - replay.end + replay.span - 1] ?? []
  );
}
export function panel(id: number) {
  return workload[id]?.name ?? '';
}
export function step(replay: Replay) {
  return model(
    replay.vehicle,
    replay.end === 3599 ? 59 : replay.end + 1,
    replay.span,
  );
}
