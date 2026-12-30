import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// fleetiq-platform 6d5df229a9a18724a2b1fab37cff18afbc43e7aa contracts/http/dist/openapi.json
const bytes = readFileSync(process.argv[2]);
assert.equal(
  createHash('sha256').update(bytes).digest('hex'),
  'ef1eee780c70e7962f280efb46bf20dc0c27f749a7b29919c46156f76832b05e',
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

const dash = '/api/v1/tenants/{tenant_id}/dashboards/{dashboard_id}';
assert.equal(paths[dash].get.operationId, 'getLatestDashboard');
assert.ok(paths[dash + '/revisions/{revision}'].put.responses[409]);
assert.ok(
  paths[
    '/api/v1/tenants/{tenant_id}/assets/{asset_id}/properties/{property_id}/versions/{version}/current'
  ].get.responses[200],
);
assert.equal(schemas.DashboardDefinition.properties.panels.maxItems, 20);
assert.equal(schemas.CurrentPropertySnapshot.properties.items.maxItems, 1);
assert.deepEqual(schemas.TenantAction.enum.slice(-3), [
  'dashboards.read',
  'dashboards.create',
  'dashboards.edit',
]);
console.log('Verified pinned FleetIQ HTTP contract');
