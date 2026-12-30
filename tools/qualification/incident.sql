-- Disposable tenant only. Seed a lifecycle independent of the delayed reading.
-- Exercise real reads and acknowledgement, without starting delivery workers.
BEGIN;
INSERT INTO metadata.property_definitions
    (tenant_id,property_id,version,display_name,value_kind,canonical_unit)
VALUES ('north','mean.temperature',1,'Mean winding temperature','decimal','degC');
INSERT INTO metadata.asset_type_definitions
    (tenant_id,type_id,version,display_name,property_count)
VALUES ('north','calculated',1,'Calculated',1);
INSERT INTO metadata.asset_type_properties
    (tenant_id,type_id,type_version,property_id,property_version,property_ordinal)
VALUES ('north','calculated',1,'mean.temperature',1,1);
INSERT INTO metadata.assets (tenant_id,asset_id,type_id,type_version,display_name)
VALUES ('north','winding-summary','calculated',1,'Winding summary');
INSERT INTO analytics.calculator_definitions
VALUES ('north','mean','1','window-mean-v1','motor.temperature',1,'mean.temperature',1);
SELECT analytics.create_alert_rule_revision('north','winding',1,'installer',
    '{"kind":"numeric-threshold-v1","calculator":"mean","version":"1",
      "scope":"M-417-1","target":"winding-summary","output_property":"mean.temperature",
      "output_version":1,"output_index":0,"comparison":"gt","threshold":"80",
      "threshold_unit":"degC","hold_ms":0,"resolution":"resolve_on_false","resolve_after_ms":0}');
SELECT analytics.change_alert_rule_activation('north','winding',0,1,'installer');
WITH sample AS (
    SELECT '{"scope":"M-417-1","calculator":"mean","version":"1","configuration":"synthetic",
      "start":1100,"end":1101,"finalize":1101,"known":3100,"inputs":[]}'::jsonb AS key
)
INSERT INTO analytics.evaluations
    (tenant_id,evaluation_id,replay_key,key_digest,evaluated_at_ms,outcome,outputs,minimum_samples)
SELECT 'north','winding-check',key,sha256(convert_to(key::text,'UTF8')),3100,'complete',
    '[{"asset":"winding-summary","property":"mean.temperature","version":1,"kind":"decimal","value":"87","unit":"degC"}]',1
FROM sample;
INSERT INTO analytics.alert_evaluation_receipts
    (tenant_id,rule_id,revision,evaluation_id,activation_generation,disposition)
VALUES ('north','winding',1,'winding-check',1,'applied');
INSERT INTO analytics.alert_transitions
    (tenant_id,rule_id,revision,version,evaluation_id,phase,event_at_ms)
VALUES ('north','winding',1,1,'winding-check','firing',1101);
UPDATE analytics.alert_lifecycles
SET activation_generation=1,version=1,phase='firing',last_event_at_ms=1101
WHERE tenant_id='north' AND rule_id='winding' AND revision=1;
COMMIT;
