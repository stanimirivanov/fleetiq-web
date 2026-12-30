-- Additional observations for the isolated dashboard update exercise.
BEGIN;
INSERT INTO ingestion.accepted_messages
    (tenant_id, message_id, device_asset_id, protocol_package_id, protocol_package_version, received_at_ms, payload)
VALUES ('north', 'message-2', 'engine-north', 'vendor.protocol', '1', 4000, 'synthetic'::bytea);
INSERT INTO ingestion.decoded_message_results
    (tenant_id, message_id, protocol_package_id, protocol_package_version, observation_count)
VALUES ('north', 'message-2', 'vendor.protocol', '1', 2);
INSERT INTO ingestion.decoded_observations
    (tenant_id, message_id, protocol_package_id, protocol_package_version, output_index, endpoint_id, signal_id,
     device_recorded_at_ms, value_kind, value_integer, source_unit, quality)
VALUES ('north', 'message-2', 'vendor.protocol', '1', 0, 'can-primary', 'v', 3000, 'integer', 751, 'volt', 'good'),
       ('north', 'message-2', 'vendor.protocol', '1', 1, 'can-primary', 't', 3100, 'integer', 84, 'degC', 'uncertain');
INSERT INTO history.asset_property_changes
    (tenant_id, message_id, protocol_package_id, protocol_package_version, output_index, binding_id,
     binding_revision, event_time_basis, event_at_ms, resolution_effective_at_ms, resolution_known_at_ms)
VALUES ('north', 'message-2', 'vendor.protocol', '1', 0, 'voltage', 1, 'device_recorded', 3000, 3000, 4100),
       ('north', 'message-2', 'vendor.protocol', '1', 1, 'temperature', 1, 'device_recorded', 3100, 3100, 4100);
COMMIT;
