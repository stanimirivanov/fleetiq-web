import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// fleetiq-platform c031f3745d9d40e337ff213f26289d1757c670ec contracts/http/dist/openapi.json
const bytes = readFileSync(process.argv[2]);
assert.equal(
  createHash('sha256').update(bytes).digest('hex'),
  'e2393307d279e654bb0962eeed29041eb30548ecfbac805257590dc06c3b248d',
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
    '#/components/schemas/DashboardDefinitionV3',
    '#/components/schemas/DashboardDefinitionV4',
  ],
);
for (const version of [1, 2, 3]) {
  const schema = schemas['DashboardDefinitionV' + version];
  assert.equal(schema.properties.schema_version.const, version);
  assert.equal(schema.properties.panels.maxItems, 20);
}
assert.equal(schemas.DashboardDefinitionV3.properties.roles.maxItems, 8);
assert.deepEqual(schemas.DashboardRole.required, ['id', 'version', 'required']);
assert.deepEqual(schemas.DashboardPanelV3.required, [
  'label',
  'property_id',
  'version',
  'width',
  'kind',
  'unit',
  'required',
]);
for (const [path, id] of [
  ['relationships', 'listAssetRelationships'],
  ['signal-bindings', 'listAssetSignalBindings'],
]) {
  assert.equal(
    paths['/api/v1/tenants/{tenant_id}/assets/{asset_id}/' + path].get
      .operationId,
    id,
  );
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
assert.deepEqual(schemas.TenantAction.enum.slice(-9), [
  'dashboards.read',
  'dashboards.create',
  'dashboards.edit',
  'dashboards.review',
  'dashboards.publish',
  'dashboards.distribute',
  'dashboards.install',
  'dashboards.assign',
  'dashboards.personalize',
]);

const packages = paths[dash + '/packages'].post;
assert.equal(packages.operationId, 'dashboardPackages');
for (const code of [200, 400, 401, 403, 409, 500])
  assert.ok(packages.responses[code]);
assert.deepEqual(schemas.DashboardManifest.required, [
  'format',
  'publisher',
  'dashboard_id',
  'revision',
  'definition',
]);
assert.equal(schemas.DashboardManifest.additionalProperties, false);
assert.equal(schemas.DashboardManifest.properties.format.const, 1);
assert.deepEqual(
  schemas.DashboardPackageCommand.oneOf.flatMap(
    (c) => c.properties.action.enum,
  ),
  [
    'status',
    'export',
    'review',
    'publish',
    'export_pinned',
    'approve',
    'inspect',
    'install',
    'library',
    'preview',
    'activate',
    'rollback',
    'retire',
    'resolve',
    'layout',
    'save_layout',
  ],
);
const pinned = schemas.DashboardPackageCommand.oneOf.find((c) =>
  c.properties.action.enum.includes('export_pinned'),
);
assert.deepEqual(pinned.required, ['action', 'revision', 'digest']);
assert.equal(pinned.additionalProperties, false);
assert.equal(pinned.properties.digest.pattern, '^[0-9a-f]{64}$');
assert.equal(schemas.DashboardPackageResult.oneOf.length, 7);

assert.deepEqual(schemas.DashboardPackageResult.oneOf.at(-1).required, [
  'layer',
  'revision',
  'generation',
  'digest',
  'manifest',
  'edits',
]);
assert.equal(
  schemas.DashboardPackageCommand.oneOf.at(-1).properties.edits.maxItems,
  40,
);
assert.deepEqual(schemas.DashboardLayoutEdit.oneOf[1].properties.value.enum, [
  'standard',
  'wide',
]);

const query = paths['/api/v1/tenants/{tenant_id}/telemetry/query'].post;
assert.equal(query.operationId, 'queryTelemetry');
for (const status of [200, 400, 401, 403, 429, 500])
  assert.ok(query.responses[status]);
assert.equal(schemas.TelemetryQuery.properties.targets.maxItems, 100);
assert.equal(schemas.TelemetryWindowMode.properties.columns.maximum, 64);
assert.equal(schemas.TelemetrySeries.properties.changes.maxItems, 8);
assert.deepEqual(schemas.TelemetrySeries.properties.coverage.enum, [
  'current',
  'hot',
  'partial',
  'archived',
  'unavailable',
]);
assert.deepEqual(schemas.TelemetryFrame.required, [
  'tenant_id',
  'evaluated_at_ms',
  'generation',
  'revision',
  'pending',
  'series',
]);
assert.deepEqual(schemas.DashboardDefinitionV4.required, [
  'schema_version',
  'layout',
  'views',
  'instructions',
  'alerts',
]);
assert.deepEqual(schemas.DashboardPlainView.properties.type.enum, [
  'value',
  'time_series',
  'status',
  'table',
  'timeline',
]);
assert.deepEqual(schemas.DashboardGauge.required, [
  'type',
  'min',
  'warning',
  'critical',
  'max',
]);
const queue = '/api/v1/tenants/{tenant_id}/alerts';
const lifecycle = queue + '/{rule_id}/revisions/{revision}';
assert.equal(paths[queue].get.operationId, 'listAlerts');
assert.ok(paths[lifecycle].get.responses[403]);
assert.ok(paths[lifecycle + '/acknowledgement'].put.responses[409]);
assert.deepEqual(schemas.AlertAcknowledgementRequest.required, [
  'expected_version',
]);
assert.ok(
  paths[
    '/api/v1/tenants/{tenant_id}/assets/{asset_id}/properties/{property_id}/versions/{version}/interpretations/{interpretation}'
  ].get.responses[404],
);
assert.equal(
  paths['/api/v1/tenants/{tenant_id}/assets/{asset_id}'].get.operationId,
  'getAsset',
);
assert.ok(paths[dash + '/revisions/{revision}'].get.responses[404]);
console.log('Verified pinned FleetIQ HTTP contract');
