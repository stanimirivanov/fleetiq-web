import { expect, test } from 'vitest';
import { motorTemplate } from '../../scenarios/equipment.ts';
import { apply, type Edit, layerResult } from './layout.ts';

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
