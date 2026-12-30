import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// fleetiq-platform 08c4464fb3c497f1837b59163f70b330cc797c75 contracts/http/dist/openapi.json
const bytes = readFileSync(process.argv[2]);
assert.equal(
  createHash('sha256').update(bytes).digest('hex'),
  '4162a4cd9ef5c07eedcfbbbcad57d4cec0096dcf8ff311c5e90521f6d6f5e7a9',
  'Review platform changes before repinning',
);
const { paths, components } = JSON.parse(bytes);
const schemas = components.schemas;
const auth = '/api/v1/auth/';
assert.deepEqual(schemas.OperatorSession.required, [
  'actor_id',
  'expires_at_ms',
]);
assert.equal(schemas.OperatorSession.properties.expires_at_ms.format, 'int64');
assert.ok(paths[auth + 'login'].get.responses[303]);
assert.ok(paths[auth + 'session'].get.responses[200]);
assert.ok(paths[auth + 'logout'].post.responses[204]);

assert.deepEqual(schemas.OperatorTenantPage.required, [
  'tenants',
  'next_after',
]);
assert.deepEqual(schemas.AssetSummary.required, [
  'id',
  'tenant_id',
  'name',
  'asset_type',
]);
assert.ok(schemas.TenantAction.enum.includes('metadata.read'));
assert.ok(paths['/api/v1/me/tenants'].get.responses[200]);
assert.ok(paths['/api/v1/tenants/{tenant_id}/assets'].get.responses[403]);

for (const endpoint of ['asset-types/{type_id}', 'properties/{property_id}']) {
  assert.ok(
    paths['/api/v1/tenants/{tenant_id}/' + endpoint + '/versions/{version}'].get
      .responses[200],
  );
}
assert.ok(
  schemas.AssetTypeDefinition.required.includes('supported_properties'),
);
assert.deepEqual(schemas.PropertyReference.required, ['id', 'version']);
assert.ok(schemas.PropertyDefinition.required.includes('canonical_unit'));
const dash = '/api/v1/tenants/{tenant_id}/dashboards/{dashboard_id}';
assert.equal(paths[dash].get.operationId, 'getLatestDashboard');
assert.ok(paths[dash + '/revisions/{revision}'].put.responses[409]);
assert.ok(
  paths[
    '/api/v1/tenants/{tenant_id}/assets/{asset_id}/properties/{property_id}/versions/{version}/current'
  ].get.responses[200],
);
assert.deepEqual(
  schemas.DashboardDefinition.oneOf.map((item) => item.$ref),
  [
    '#/components/schemas/DashboardDefinitionV1',
    '#/components/schemas/DashboardDefinitionV2',
  ],
);
for (const version of [1, 2]) {
  const schema = schemas['DashboardDefinitionV' + version];
  assert.equal(schema.properties.schema_version.const, version);
  assert.equal(schema.properties.panels.maxItems, 20);
}
assert.deepEqual(schemas.DashboardPanelV2.required, [
  'label',
  'property_id',
  'version',
  'width',
]);
assert.deepEqual(schemas.DashboardPanelV2.properties.width.enum, [
  'standard',
  'wide',
]);
assert.equal(schemas.CurrentPropertySnapshot.properties.items.maxItems, 1);
assert.deepEqual(schemas.TenantAction.enum.slice(-3), [
  'dashboards.read',
  'dashboards.create',
  'dashboards.edit',
]);
console.log('Verified pinned FleetIQ HTTP contract');
