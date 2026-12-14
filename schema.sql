PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS fighters (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 flag TEXT NOT NULL,
 name TEXT NOT NULL,
 price INTEGER NOT NULL CHECK(price >= 1),
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS purchases (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 user_id INTEGER NOT NULL,
 username TEXT,
 first_name TEXT NOT NULL DEFAULT '',
 fighter_id INTEGER NOT NULL,
 fighter_flag TEXT NOT NULL,
 fighter_name TEXT NOT NULL,
 amount INTEGER NOT NULL CHECK(amount >= 1),
 currency TEXT NOT NULL CHECK(currency='XTR'),
 charge_id TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(user_id,fighter_id)
);
CREATE TABLE IF NOT EXISTS user_states (
 user_id INTEGER PRIMARY KEY,
 state TEXT NOT NULL,
 data TEXT NOT NULL DEFAULT '{}',
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_purchases_user ON purchases(user_id,id DESC);
CREATE INDEX IF NOT EXISTS idx_purchases_fighter ON purchases(fighter_id);
CREATE INDEX IF NOT EXISTS idx_fighters_active ON fighters(active,id);