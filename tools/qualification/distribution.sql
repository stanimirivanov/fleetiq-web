-- Customer endpoint only. No observation or installation is copied.
BEGIN;
INSERT INTO metadata.communication_devices (tenant_id, device_asset_id)
VALUES ('south', 'engine-south');
INSERT INTO metadata.device_endpoints
    (tenant_id, device_asset_id, endpoint_id, endpoint_kind_id, display_name, endpoint_ordinal)
VALUES ('south', 'engine-south', 'can-primary', 'can', 'CAN', 1);
COMMIT;
