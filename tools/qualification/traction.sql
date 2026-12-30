-- Only for the disposable qualification database. The locomotive has an
-- on-board CAN endpoint. Seed history, leaving current values to the server.
BEGIN;
INSERT INTO metadata.communication_devices (tenant_id, device_asset_id)
VALUES ('north', 'engine-north');
INSERT INTO metadata.device_endpoints
    (tenant_id, device_asset_id, endpoint_id, endpoint_kind_id, display_name, endpoint_ordinal)
VALUES ('north', 'engine-north', 'can-primary', 'can', 'CAN', 1);
INSERT INTO metadata.signal_bindings (tenant_id, binding_id, latest_revision)
VALUES ('north', 'voltage', 1), ('north', 'temperature', 1);
INSERT INTO metadata.signal_binding_revisions
    (tenant_id, binding_id, revision, recorded_at_ms, source_device_asset_id, source_endpoint_id,
     source_signal_id, target_asset_id, target_property_id, target_property_version, effective_start_ms)
VALUES ('north', 'voltage', 1, 100, 'engine-north', 'can-primary', 'v', 'engine-north', 'electrical.voltage', 1, 0),
       ('north', 'temperature', 1, 100, 'engine-north', 'can-primary', 't', 'engine-north', 'motor.temperature', 1, 0);
INSERT INTO ingestion.accepted_messages
    (tenant_id, message_id, device_asset_id, protocol_package_id, protocol_package_version, received_at_ms, payload)
VALUES ('north', 'message-1', 'engine-north', 'vendor.protocol', '1', 2000, 'synthetic'::bytea);
INSERT INTO ingestion.decoded_message_results
    (tenant_id, message_id, protocol_package_id, protocol_package_version, observation_count)
VALUES ('north', 'message-1', 'vendor.protocol', '1', 2);
INSERT INTO ingestion.decoded_observations
    (tenant_id, message_id, protocol_package_id, protocol_package_version, output_index, endpoint_id, signal_id,
     device_recorded_at_ms, value_kind, value_integer, source_unit, quality)
VALUES ('north', 'message-1', 'vendor.protocol', '1', 0, 'can-primary', 'v', 1000, 'integer', 750, 'volt', 'good'),
       ('north', 'message-1', 'vendor.protocol', '1', 1, 'can-primary', 't', 1100, 'integer', 83, 'degC', 'uncertain');
INSERT INTO history.asset_property_changes
    (tenant_id, message_id, protocol_package_id, protocol_package_version, output_index, binding_id,
     binding_revision, event_time_basis, event_at_ms, resolution_effective_at_ms, resolution_known_at_ms)
VALUES ('north', 'message-1', 'vendor.protocol', '1', 0, 'voltage', 1, 'device_recorded', 1000, 1000, 2100),
       ('north', 'message-1', 'vendor.protocol', '1', 1, 'temperature', 1, 'device_recorded', 1100, 1100, 2100);
COMMIT;
