ALTER TABLE users ADD COLUMN report_credits INTEGER NOT NULL DEFAULT 0;
ALTER TABLE financials ADD COLUMN shared INTEGER NOT NULL DEFAULT 0;
ALTER TABLE insurance ADD COLUMN shared INTEGER NOT NULL DEFAULT 0;

-- Lender packets a user has unlocked (one-time purchase or included in a paid plan).
CREATE TABLE IF NOT EXISTS reports (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  building_id INTEGER NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, building_id)
);

-- Alerts on watched buildings, written by the daily check and by the data loaders.
CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  building_id INTEGER NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,                -- violation | registry | record
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  read_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_alerts_user ON alerts(user_id, read_at);
