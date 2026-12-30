import { expect, test } from 'vitest';
import { motorTemplate } from '../../scenarios/equipment.ts';
import { apply, type Edit, layerResult, reconcile } from './layout.ts';

const customer: Edit[] = [
  { panel: 1, field: 'label', value: 'North winding' },
  { panel: 1, field: 'width', value: 'wide' },
];
const mine: Edit[] = [{ panel: 1, field: 'width', value: 'standard' }];
test('applies explicit personal widths over shared edits, keeping the portable source unchanged', () => {
  const shared = apply(motorTemplate, customer);
  const view = apply(shared, mine);
  expect(view.panels[0]).toMatchObject({
    label: 'North winding',
    width: 'standard',
    property_id: 'motor.temperature',
  });
  expect(shared.panels[0]?.width).toBe('wide');
  expect(motorTemplate.panels[0]?.label).toBe('Winding temperature');
});
test('rejects unexpected layer scopes, edits and inconsistent base evidence', () => {
  const ok = {
    layer: 'customer',
    revision: 1,
    generation: 7,
    digest: 'a'.repeat(64),
    manifest: {
      format: 1,
      dashboard_id: 'traction',
      publisher: 'rail',
      revision: 2,
      definition: motorTemplate,
    },
    edits: customer,
  };
  expect(layerResult(ok, 'customer')).toBe(true);
  expect(layerResult(ok, 'personal')).toBe(false);
  expect(layerResult({ ...ok, layer: 'personal' }, 'personal')).toBe(false);
  for (const edits of [
    [...customer, ...customer],
    [{ panel: 3, field: 'width', value: 'wide' }],
    [{ panel: 1, field: 'kind', value: 'decimal' }],
    [{ panel: 1, field: 'width', value: 'other' }],
  ]) {
    expect(layerResult({ ...ok, edits }, 'customer')).toBe(false);
  }
  expect(layerResult({ ...ok, digest: null }, 'customer')).toBe(false);
});

const old = {
  layer: 'customer' as const,
  revision: 1,
  generation: 1,
  digest: 'a'.repeat(64),
  manifest: {
    format: 1 as const,
    dashboard_id: 'traction' as const,
    publisher: 'rail',
    revision: 1,
    definition: motorTemplate,
  },
  edits: customer,
};
const next = {
  generation: 2,
  digest: 'b'.repeat(64),
  manifest: {
    ...old.manifest,
    revision: 2,
    definition: { ...motorTemplate, panels: motorTemplate.panels.toReversed() },
  },
};
test('moves independent fields by unique property and surfaces a competing caption', () => {
  const updated = structuredClone(next);
  const panel = updated.manifest.definition.panels[1];
  if (!panel) throw Error();
  panel.label = 'Updated';
  const result = reconcile(updated, old);
  expect(result.edits).toEqual([{ panel: 2, field: 'width', value: 'wide' }]);
  expect(result.conflicts).toMatchObject([
    {
      edit: { field: 'label', value: 'North winding' },
      target: 2,
      incoming: 'Updated',
    },
  ]);
  expect(reconcile(next, old).edits.map((e) => e.panel)).toEqual([2, 2]);
});
test('withholds ambiguous, removed and incompatible bindings including changes of publisher', () => {
  for (const mode of [
    'duplicate',
    'removed',
    'publisher',
    'type',
    'unit',
    'version',
  ]) {
    const updated = structuredClone(next);
    const m = updated.manifest;
    const panels = m.definition.panels;
    const target = panels[1];
    if (!target) throw Error();
    if (mode === 'duplicate') panels.push(target);
    if (mode === 'removed') panels.pop();
    if (mode === 'publisher') m.publisher = 'other';
    if (mode === 'type') m.definition.component_type.version++;
    if (mode === 'unit') target.unit = 'degF';
    if (mode === 'version') target.version++;
    const result = reconcile(updated, old);
    expect(result.edits).toEqual([]);
    expect(result.conflicts).toHaveLength(2);
    expect(result.conflicts[0]?.target).toBeUndefined();
  }
});
