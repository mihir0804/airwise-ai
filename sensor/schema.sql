CREATE TABLE IF NOT EXISTS sensor_latest (
  device_id TEXT PRIMARY KEY,
  recorded_at TEXT NOT NULL,
  payload TEXT NOT NULL
);
