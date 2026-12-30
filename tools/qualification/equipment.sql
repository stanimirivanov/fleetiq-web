-- Disposable qualification only. The second observation belongs to the physical
-- motor before installation on LOC-420. It must not be shown for that position.
BEGIN;
INSERT INTO ingestion.accepted_messages
    (tenant_id, message_id, device_asset_id, protocol_package_id, protocol_package_version,
     received_at_ms, payload)
VALUES ('north', 'motors', 'engine-north', 'vendor.protocol', '1', 2000, 'synthetic'::bytea);

INSERT INTO ingestion.decoded_message_results
    (tenant_id, message_id, protocol_package_id, protocol_package_version, observation_count)
VALUES ('north', 'motors', 'vendor.protocol', '1', 2);

INSERT INTO ingestion.decoded_observations
    (tenant_id, message_id, protocol_package_id, protocol_package_version, output_index,
     endpoint_id, signal_id, device_recorded_at_ms, value_kind, value_integer, source_unit, quality)
VALUES ('north', 'motors', 'vendor.protocol', '1', 0, 'can-primary',
        'M-417-1-motor.temperature', 1100, 'integer', 87, 'degC', 'good'),
       ('north', 'motors', 'vendor.protocol', '1', 1, 'can-primary',
        'M-420-new-motor.temperature', 1100, 'integer', 99, 'degC', 'good');

INSERT INTO history.asset_property_changes
    (tenant_id, message_id, protocol_package_id, protocol_package_version, output_index, binding_id,
     binding_revision, event_time_basis, event_at_ms, resolution_effective_at_ms, resolution_known_at_ms)
SELECT tenant_id, message_id, protocol_package_id, protocol_package_version, output_index, signal_id,
       1, 'device_recorded', device_recorded_at_ms, device_recorded_at_ms,
       floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint
FROM ingestion.decoded_observations
WHERE tenant_id = 'north' AND message_id = 'motors';
COMMIT;
