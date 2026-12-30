import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// fleetiq-platform b25780e4876ac1e74351a65d2fc0253ea994bd1d contracts/http/dist/openapi.json
const bytes = readFileSync(process.argv[2]);
assert.equal(
  createHash('sha256').update(bytes).digest('hex'),
  '33d3944ed75d69178ada29317253ff84968f8d69d73eeb1e06ff0804f378b7b9',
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
console.log('Verified pinned FleetIQ HTTP contract');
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
