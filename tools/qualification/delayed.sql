-- Local disposable qualification only.
BEGIN;
-- Arrive after the original 1100 ms event. All belong earlier in event time.
INSERT INTO ingestion.accepted_messages
    (tenant_id, message_id, device_asset_id, protocol_package_id, protocol_package_version,
     received_at_ms, payload)
VALUES ('north', 'delayed', 'engine-north', 'vendor.protocol', '1', 3100, 'synthetic'::bytea);
INSERT INTO ingestion.decoded_message_results
    (tenant_id, message_id, protocol_package_id, protocol_package_version, observation_count)
VALUES ('north', 'delayed', 'vendor.protocol', '1', 176);
INSERT INTO ingestion.decoded_observations
    (tenant_id, message_id, protocol_package_id, protocol_package_version, output_index,
     endpoint_id, signal_id, device_recorded_at_ms, value_kind, value_integer, source_unit, quality)
SELECT 'north', 'delayed', 'vendor.protocol', '1', n, 'can-primary',
       'M-417-1-motor.temperature', CASE WHEN n = 175 THEN 1090 ELSE 900 + n END,
       'integer', CASE WHEN n = 175 THEN 92 ELSE 65 + n % 15 END, 'degC',
       CASE WHEN n = 175 THEN 'uncertain' ELSE 'good' END
FROM generate_series(0,175) AS n;

INSERT INTO history.asset_property_changes
    (tenant_id, message_id, protocol_package_id, protocol_package_version, output_index, binding_id,
     binding_revision, event_time_basis, event_at_ms, resolution_effective_at_ms, resolution_known_at_ms)
SELECT tenant_id, message_id, protocol_package_id, protocol_package_version, output_index, signal_id,
       1, 'device_recorded', device_recorded_at_ms, device_recorded_at_ms,
       floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint
FROM ingestion.decoded_observations
WHERE tenant_id = 'north' AND message_id = 'delayed';
COMMIT;
