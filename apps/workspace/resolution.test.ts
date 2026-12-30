import { expect, test } from 'vitest';
import {
  type Example,
  example,
  handover,
  motorTemplate as template,
} from '../../scenarios/equipment.ts';
import { distinct, target } from './frames.ts';
import { prepare } from './prepare.ts';
import { resolveTemplate } from './resolution.ts';
import type { Scope } from './traction-controller.ts';

const check = (
  id: Example,
  at = handover,
  scope: Scope = example(id),
  doc = template,
) =>
  resolveTemplate(
    scope,
    doc,
    { at, known: handover + 1, current: false },
    new AbortController().signal,
  );
test('one ordered group covers four and six, preserving missing optional sensors', async () => {
  for (const id of ['LOC-417', 'LOC-418', 'LOC-419'] as const) {
    const result = await check(id);
    expect(result?.status).toBe('Compatible');
    expect(result?.positions.filter((x) => x.asset).length).toBe(
      id === 'LOC-418' ? 4 : 6,
    );
    expect(result?.positions[0]?.asset?.id).toBe('M-1');
    if (id === 'LOC-419')
      expect(result?.positions[1]?.panels[1]?.message).toContain(
        'Optional sensor absent',
      );
  }
});
test('half-open replacement resolves on the millisecond and overlaps never pick a winner', async () => {
  expect((await check('LOC-420', handover - 1))?.positions[0]?.asset?.id).toBe(
    'M-1',
  );
  expect((await check('LOC-420'))?.positions[0]?.asset?.id).toBe('M-new');
  const blocked = await check('Overlap');
  expect(blocked?.status).toBe('Incompatible');
  expect(blocked?.positions[0]?.message).toContain('Ambiguous');
});
test('unit, kind, property version and required positions block eligibility', async () => {
  for (const field of [
    { unit: 'K' },
    { kind: 'decimal' as const },
    { version: 2 },
  ]) {
    const doc = {
      ...template,
      panels: template.panels.map((p) => ({ ...p, ...field })),
    };
    expect((await check('LOC-417', handover, undefined, doc))?.status).toBe(
      'Incompatible',
    );
  }
  const doc = {
    ...template,
    roles: template.roles.map((r) => ({ ...r, required: true })),
  };
  expect((await check('LOC-418', handover, undefined, doc))?.status).toBe(
    'Incompatible',
  );
});
test('incomplete or foreign evidence and denial never establish compatibility', async () => {
  const base = example('LOC-417');
  for (const change of [
    { next_after: 'more' },
    { asset_id: 'foreign' },
    { known_at_ms: 0 },
  ]) {
    const result = await check('LOC-417', handover, {
      ...base,
      read: async (path, signal) => {
        const r = await base.read(path, signal);
        return path.includes('/relationships')
          ? { code: 200, value: { ...(r?.value as object), ...change } }
          : r;
      },
    });
    expect(result?.status).toBe('Unverified');
  }
  let denied = false;
  expect(
    await check('LOC-417', handover, {
      ...base,
      read: async () => ({ code: 403, value: null }),
      denied: () => {
        denied = true;
      },
    }),
  ).toBeUndefined();
  expect(denied).toBe(true);
});

test('does not fetch readings for ambiguous bindings, or retain any report after a late denial', async () => {
  const base = example('LOC-418');
  let reads = 0;
  let denied = false;
  const point = { at: handover, known: handover, current: true };
  const scope: Scope = {
    ...base,
    telemetry: true,
    denied: () => {
      denied = true;
    },
    read: async (path, signal) => {
      if (path.endsWith('/current')) {
        reads++;
        return { code: 403, value: null };
      }
      return base.read(path, signal);
    },
  };
  const ambiguous = await resolveTemplate(
    {
      ...scope,
      read: async (path, signal) => {
        const result = await scope.read(path, signal);
        if (!path.includes('/signal-bindings')) return result;
        const page = result?.value as { bindings: Record<string, unknown>[] };
        return {
          code: 200,
          value: {
            ...page,
            bindings: [...page.bindings, { ...page.bindings[0], id: 'other' }],
          },
        };
      },
    },
    template,
    point,
    new AbortController().signal,
  );
  expect(ambiguous?.status).toBe('Incompatible');
  expect(ambiguous?.positions[0]?.panels[0]?.message).toContain('Ambiguous');
  expect(reads).toBe(0);
  expect(
    await resolveTemplate(scope, template, point, new AbortController().signal),
  ).toBeUndefined();
  expect(denied).toBe(true);
});

test('rejects stale completions and binds queries to the selected recorded cutoff', async () => {
  const base = example('LOC-420');
  const controller = new AbortController();
  const scope: Scope = {
    ...base,
    read: async (path, signal) => {
      const result = await base.read(path, signal);
      controller.abort();
      return result;
    },
  };
  const point = { at: handover, known: handover + 1, current: false };
  expect(
    await resolveTemplate(scope, template, point, controller.signal),
  ).toBeUndefined();
  const prior = await resolveTemplate(
    base,
    template,
    { ...point, known: -1 },
    new AbortController().signal,
  );
  expect(prior?.status).toBe('Incompatible');
  expect(prior?.positions[0]?.message).toContain('Required position absent');
});

test('resolves an entire frame before reading and clips a replacement to its installation', async () => {
  const model = example('LOC-420');
  let reads = 0;
  const scope = {
    ...model,
    read: async (...args: Parameters<Scope['read']>) => {
      if (args[0].endsWith('/current') || args[0].endsWith('/query')) reads++;
      return model.read(...args);
    },
  };
  const signal = new AbortController().signal;
  const point = { at: handover, known: handover + 1, current: false };
  const result = await prepare(scope, template, point, signal);
  expect(result?.cells.length).toBe(12);
  const first = result?.cells[0];
  if (!first) throw new Error('No resolved slot');
  expect(target(first)).toMatchObject({
    asset_id: 'M-new',
    binding: {
      id: 'M-new-motor.temperature',
      revision: '1',
      start_ms: String(handover),
      end_ms: null,
    },
  });
  expect(first.handover).toEqual({ previous: 'M-1', at: handover });
  expect(distinct([first, first])).toHaveLength(1);
  const earlier = await prepare(
    scope,
    template,
    { ...point, at: handover - 1 },
    signal,
  );
  expect(earlier?.cells[0]?.expected?.end).toBe(handover);
  expect(reads).toBe(0);
  const blocked = await prepare(example('Overlap'), template, point, signal);
  expect(blocked?.cells).toHaveLength(0);
  expect(blocked?.notices.join(' ')).toContain('Ambiguous');
  const partial = await prepare(example('LOC-419'), template, point, signal);
  expect(partial?.cells).toHaveLength(11);
  expect(partial?.notices.join(' ')).toContain('Optional sensor absent');
});

test('metadata recovery distinguishes temporary interruption and an incomplete snapshot', async () => {
  const model = example('LOC-420');
  const at = { at: handover, known: handover, current: true };
  for (const code of [429, 503, 0, 404]) {
    const result = await prepare(
      { ...model, read: async () => ({ code, value: null }) },
      template,
      at,
      new AbortController().signal,
    );
    expect(result?.cells.length).toBe(0);
    expect(result?.interrupted).toBe(code !== 404);
  }
});
