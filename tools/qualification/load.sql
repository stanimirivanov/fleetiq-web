-- Local disposable qualification only.
BEGIN;
-- Fifty independent motors, two populated signals each. Use existing type and device.
CREATE TEMP TABLE load_targets ON COMMIT DROP AS
SELECT n, 'Q-' || (n / 2) AS motor, 'Q-signal-' || n AS signal,
       CASE WHEN n % 2 = 0 THEN 'motor.temperature' ELSE 'electrical.voltage' END AS property,
       CASE WHEN n % 2 = 0 THEN 'degC' ELSE 'volt' END AS unit
FROM generate_series(0,99) AS n;
INSERT INTO metadata.assets (tenant_id,asset_id,type_id,type_version,display_name)
SELECT DISTINCT 'north',motor,'motor',1,motor FROM load_targets;
INSERT INTO metadata.signal_bindings (tenant_id,binding_id,latest_revision)
SELECT 'north',signal,1 FROM load_targets;
INSERT INTO metadata.signal_binding_revisions
    (tenant_id,binding_id,revision,recorded_at_ms,source_device_asset_id,source_endpoint_id,
     source_signal_id,target_asset_id,target_property_id,target_property_version,effective_start_ms)
SELECT 'north',signal,1,100,'engine-north','can-primary',signal,motor,property,1,0 FROM load_targets;

INSERT INTO ingestion.accepted_messages
    (tenant_id, message_id, device_asset_id, protocol_package_id, protocol_package_version,
     received_at_ms, payload)
VALUES ('north', 'load', 'engine-north', 'vendor.protocol', '1', 3000, 'synthetic'::bytea);
INSERT INTO ingestion.decoded_message_results
    (tenant_id, message_id, protocol_package_id, protocol_package_version, observation_count)
VALUES ('north', 'load', 'vendor.protocol', '1', 100);
INSERT INTO ingestion.decoded_observations
    (tenant_id, message_id, protocol_package_id, protocol_package_version, output_index,
     endpoint_id, signal_id, device_recorded_at_ms, value_kind, value_integer, source_unit, quality)
SELECT 'north', 'load', 'vendor.protocol', '1', n, 'can-primary', signal,
       1500 + n, 'integer', 100 + n, unit, 'good'
FROM load_targets;

INSERT INTO history.asset_property_changes
    (tenant_id, message_id, protocol_package_id, protocol_package_version, output_index, binding_id,
     binding_revision, event_time_basis, event_at_ms, resolution_effective_at_ms, resolution_known_at_ms)
SELECT tenant_id, message_id, protocol_package_id, protocol_package_version, output_index, signal_id,
       1, 'device_recorded', device_recorded_at_ms, device_recorded_at_ms,
       floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint
FROM ingestion.decoded_observations
WHERE tenant_id = 'north' AND message_id = 'load';
COMMIT;
