CREATE TABLE pin_attempts (
  bucket TEXT PRIMARY KEY NOT NULL,
  expires_at INTEGER NOT NULL,
  failures INTEGER NOT NULL CHECK (failures >= 0)
);
