CREATE TABLE IF NOT EXISTS sensor_history (
 username TEXT NOT NULL,
 ts INTEGER NOT NULL,
 temperature REAL, humidity REAL, soilOne REAL,
 lightLux REAL, light REAL, co2Ppm REAL,
 PRIMARY KEY(username, ts)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS sensor_history_expiry ON sensor_history(ts);
