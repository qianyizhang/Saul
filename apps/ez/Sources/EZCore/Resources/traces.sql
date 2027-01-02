-- Additive History v5 observations. Only status changes generate events.
CREATE TABLE IF NOT EXISTS history_attempt_event (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  collection TEXT NOT NULL, record_id TEXT NOT NULL, owner TEXT NOT NULL,
  attempt_id TEXT NOT NULL, status TEXT NOT NULL,
  recorded INTEGER NOT NULL DEFAULT (CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)),
  input_tokens INTEGER, output_tokens INTEGER, duration_ms INTEGER
);
CREATE INDEX IF NOT EXISTS attempt_recent ON history_attempt_event(collection,owner,sequence);
CREATE INDEX IF NOT EXISTS attempt_parent ON history_attempt_event(collection,owner,record_id,attempt_id);
CREATE TRIGGER IF NOT EXISTS attempt_purge AFTER DELETE ON history_entry
BEGIN
  DELETE FROM history_attempt_event WHERE collection=old.collection AND owner=old.owner
    AND record_id=old.record_id AND attempt_id=old.id;
END;
CREATE TRIGGER IF NOT EXISTS attempt_bound AFTER INSERT ON history_attempt_event
BEGIN
  DELETE FROM history_attempt_event WHERE recorded<new.recorded-604800000;
  DELETE FROM history_attempt_event WHERE collection=new.collection AND owner=new.owner
    AND sequence<=(SELECT sequence FROM history_attempt_event WHERE collection=new.collection
      AND owner=new.owner ORDER BY sequence DESC LIMIT 1 OFFSET 4096);
END;

CREATE TRIGGER IF NOT EXISTS trace_llm_run_start AFTER INSERT ON llm_run
WHEN new.status IN ('queued','pending','running','saving','completed','failed','interrupted','cancelled')
BEGIN
  INSERT INTO history_attempt_event(collection,record_id,owner,attempt_id,status,input_tokens,output_tokens,duration_ms)
  VALUES('library-browser',new.selection_id,'',new.id,new.status,
    new.input_tokens,new.output_tokens,new.latency_ms);
END;

CREATE TRIGGER IF NOT EXISTS trace_llm_run_status AFTER UPDATE OF status ON llm_run
WHEN new.status IS NOT old.status
  AND new.status IN ('queued','pending','running','saving','completed','failed','interrupted','cancelled')
BEGIN
  INSERT INTO history_attempt_event(collection,record_id,owner,attempt_id,status,input_tokens,output_tokens,duration_ms)
  VALUES('library-browser',new.selection_id,'',new.id,new.status,
    new.input_tokens,new.output_tokens,new.latency_ms);
END;

CREATE TRIGGER IF NOT EXISTS trace_browser_annotation_attempt_start AFTER INSERT ON browser_annotation_attempt
WHEN json_extract(new.body,'$.status') IN ('queued','pending','running','saving','completed','failed','interrupted','cancelled')
BEGIN
  INSERT INTO history_attempt_event(collection,record_id,owner,attempt_id,status,input_tokens,output_tokens,duration_ms)
  VALUES('annotations',new.annotation_id,new.owner,new.id,json_extract(new.body,'$.status'),
    NULL,NULL,NULL);
END;

CREATE TRIGGER IF NOT EXISTS trace_browser_annotation_attempt_status AFTER UPDATE OF body ON browser_annotation_attempt
WHEN json_extract(new.body,'$.status') IS NOT json_extract(old.body,'$.status')
  AND json_extract(new.body,'$.status') IN ('queued','pending','running','saving','completed','failed','interrupted','cancelled')
BEGIN
  INSERT INTO history_attempt_event(collection,record_id,owner,attempt_id,status,input_tokens,output_tokens,duration_ms)
  VALUES('annotations',new.annotation_id,new.owner,new.id,json_extract(new.body,'$.status'),
    NULL,NULL,NULL);
END;

CREATE TRIGGER IF NOT EXISTS trace_ez_entry_start AFTER INSERT ON ez_entry
WHEN json_extract(new.data,'$.status') IN ('queued','pending','running','saving','completed','failed','interrupted','cancelled')
BEGIN
  INSERT INTO history_attempt_event(collection,record_id,owner,attempt_id,status,input_tokens,output_tokens,duration_ms)
  VALUES('library-native',new.id,'',new.id,json_extract(new.data,'$.status'),
    json_extract(new.data,'$.metrics.inputTokens'),json_extract(new.data,'$.metrics.outputTokens'),
    CAST(json_extract(new.data,'$.durationSeconds')*1000 AS INTEGER));
END;

CREATE TRIGGER IF NOT EXISTS trace_ez_entry_status AFTER UPDATE OF data ON ez_entry
WHEN json_extract(new.data,'$.status') IS NOT json_extract(old.data,'$.status')
  AND json_extract(new.data,'$.status') IN ('queued','pending','running','saving','completed','failed','interrupted','cancelled')
BEGIN
  INSERT INTO history_attempt_event(collection,record_id,owner,attempt_id,status,input_tokens,output_tokens,duration_ms)
  VALUES('library-native',new.id,'',new.id,json_extract(new.data,'$.status'),
    json_extract(new.data,'$.metrics.inputTokens'),json_extract(new.data,'$.metrics.outputTokens'),
    CAST(json_extract(new.data,'$.durationSeconds')*1000 AS INTEGER));
END;
