import type { Template } from '../apps/workspace/traction-contract.ts';
import type { Scope } from '../apps/workspace/traction-controller.ts';

const vehicle = { id: 'locomotive', version: 1 };
const motor = { id: 'motor', version: 1 };
const temperature = { id: 'motor.temperature', version: 1 };
const voltage = { id: 'electrical.voltage', version: 1 };
export const handover = Date.UTC(2026, 0, 15, 12);
export const motorTemplate: Template = {
  schema_version: 3,
  title: 'Traction motors',
  root_type: vehicle,
  component_type: motor,
  roles: Array.from({ length: 6 }, (_, i) => ({
    id: 'motor.' + (i + 1),
    version: 1,
    required: i < 4,
  })),
  panels: [
    {
      property_id: temperature.id,
      version: 1,
      label: 'Winding temperature',
      kind: 'integer',
      unit: 'degC',
      required: true,
      width: 'standard',
    },
    {
      property_id: voltage.id,
      version: 1,
      label: 'Supply voltage',
      kind: 'integer',
      unit: 'volt',
      required: false,
      width: 'standard',
    },
  ],
};
export const examples = [
  'LOC-417',
  'LOC-418',
  'LOC-419',
  'LOC-420',
  'Overlap',
] as const;
export type Example = (typeof examples)[number];
// Fixed metadata independent of the draft under test. No customer reads.
export function example(id: Example): Scope {
  const tenant_id = 'synthetic';
  const asset = { id, tenant_id, name: id, asset_type: vehicle };
  const ok = (value: unknown) => ({ code: 200, value });
  const missing = { code: 404, value: null };
  const read: Scope['read'] = async (path) => {
    const [base, query] = path.split('?');
    const params = new URLSearchParams(query);
    const effective_at_ms = Number(params.get('effective_at_ms'));
    const known_at_ms = Number(params.get('known_at_ms'));
    const page = { effective_at_ms, known_at_ms, next_after: null };
    const receipt = { tenant_id, revision: '1', recorded_at_ms: 0 };
    const open = { start_ms: 0, end_ms: null };
    const prefix = 'tenants/synthetic/';
    if (!base?.startsWith(prefix)) return missing;
    const route = base.slice(prefix.length);
    if (route === 'asset-types/motor/versions/1')
      return ok({
        ...motor,
        name: 'Motor',
        supported_properties: [temperature, voltage],
      });
    for (const property of [temperature, voltage]) {
      if (route === 'properties/' + property.id + '/versions/1')
        return ok({
          ...property,
          name: property.id,
          value_kind: 'integer',
          canonical_unit: property === temperature ? 'degC' : 'volt',
        });
    }
    if (route === 'assets/' + id + '/relationships') {
      const relationships = Array.from(
        { length: id === 'LOC-418' ? 4 : 6 },
        (_, i) => {
          const replacement = id === 'LOC-420' && i === 0;
          const after = replacement && effective_at_ms >= handover;
          return {
            ...receipt,
            id: 'edge-' + i,
            relationship_type: { id: 'motor.' + (i + 1), version: 1 },
            source_asset_id: id,
            target_asset_id: after ? 'M-new' : 'M-' + (i + 1),
            effective_interval: {
              start_ms: after ? handover : 0,
              end_ms: replacement && !after ? handover : null,
            },
          };
        },
      );
      if (id === 'Overlap' && relationships[0])
        relationships.push({
          ...relationships[0],
          id: 'overlap',
          target_asset_id: 'M-other',
        });
      return ok({
        ...page,
        asset_id: id,
        relationships:
          effective_at_ms < 0 || known_at_ms < 0 ? [] : relationships.reverse(),
      });
    }
    const component = route.match(
      /^assets\/(M-(?:[1-6]|new))(\/signal-bindings)?$/,
    );
    if (!component) return missing;
    const asset_id = component[1];
    if (!component[2])
      return ok({
        id: asset_id,
        name: asset_id,
        asset_type: motor,
        tenant_id,
        external_identifiers: [],
      });
    const sensors =
      id === 'LOC-419' && asset_id === 'M-2'
        ? [temperature]
        : [temperature, voltage];
    return ok({
      ...page,
      asset_id,
      bindings: sensors.map((property) => ({
        ...receipt,
        id: asset_id + '-' + property.id,
        effective_interval: open,
        source: {
          device_asset_id: id,
          endpoint_id: 'can',
          signal_id: asset_id + '-' + property.id,
        },
        target: { asset_id, property },
      })),
    });
  };
  return {
    asset,
    telemetry: false,
    read,
    denied() {
      throw Error('Unexpected synthetic access denial');
    },
  };
}
