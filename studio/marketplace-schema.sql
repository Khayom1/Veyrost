-- Apply only to a dedicated Studio Marketplace D1 database.
CREATE TABLE IF NOT EXISTS studio_marketplace_events (
 delivery_id TEXT PRIMARY KEY,
 action TEXT NOT NULL CHECK(action IN ('purchased','cancelled','changed','pending_change','pending_change_cancelled')),
 account_id TEXT NOT NULL,
 plan_id TEXT NOT NULL,
 received_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS studio_marketplace_received ON studio_marketplace_events(received_at);
