import type { Cell } from './frames.ts';
import { type Definition, segment, version } from './traction-contract.ts';

export type Focus = [number, string | null, string];
export type Investigation = {
  tenant: string;
  asset: string;
  revision: number;
  generation?: number | undefined;
  start: number;
  end: number;
  known: number;
  cursor: number | null;
  focus: Focus | null;
};
export function panelRef(d: Definition, c: Cell): Focus {
  return [d.panels.findIndex((p) => p === c.panel), c.role ?? null, c.asset.id];
}
export function matchesPanel(f: Focus | null, d: Definition, c: Cell) {
  return !!f && panelRef(d, c).every((v, i) => v === f[i]);
}
const prefix = '#investigation=';
export function fragment(v: Investigation) {
  return (
    prefix +
    encodeURIComponent(
      JSON.stringify([
        v.generation === undefined ? 1 : 2,
        v.tenant,
        v.asset,
        v.revision,
        v.start,
        v.end,
        v.known,
        v.cursor,
        v.focus,
        ...(v.generation === undefined ? [] : [v.generation]),
      ]),
    )
  );
}
function instant(t: unknown): t is number {
  return (
    typeof t === 'number' &&
    Number.isSafeInteger(t) &&
    t >= -62135596800000 &&
    t <= 253402300799999
  );
}
function panel(f: unknown): f is Focus {
  return (
    Array.isArray(f) &&
    f.length === 3 &&
    Number.isInteger(f[0]) &&
    f[0] >= 0 &&
    f[0] < 20 &&
    (f[1] === null || segment(f[1])) &&
    segment(f[2])
  );
}
export function parse(hash: string): Investigation | undefined {
  if (hash.length > 8192 || !hash.startsWith(prefix)) return;
  try {
    const raw: unknown = JSON.parse(
      decodeURIComponent(hash.slice(prefix.length)),
    );
    if (!Array.isArray(raw)) return;
    const [format, tenant, asset, revision, start, end, known, cursor, focus] =
      raw;
    if (
      !(
        (format === 1 && raw.length === 9) ||
        (format === 2 && raw.length === 10 && version(raw[9]))
      ) ||
      !segment(tenant) ||
      !segment(asset) ||
      !version(revision) ||
      !instant(start) ||
      !instant(end) ||
      end <= start ||
      end - start > 604800000 ||
      !instant(known) ||
      known <= 0 ||
      !(
        cursor === null ||
        (instant(cursor) && cursor >= start && cursor < end)
      ) ||
      !(focus === null || panel(focus))
    )
      return;
    const result = {
      ...(format === 2 ? { generation: raw[9] } : {}),
      tenant,
      asset,
      revision,
      start,
      end,
      known,
      cursor,
      focus,
    };
    if (fragment(result) === hash) return result;
  } catch {
    return;
  }
}
