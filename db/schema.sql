-- Unitwise schema. SQLite dialect: runs unchanged on Cloudflare D1 and on local SQLite.

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT,
  org TEXT,
  role TEXT,                         -- lender | insurer | attorney | board | manager | buyer | other
  pw_hash TEXT NOT NULL,
  pw_salt TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free', -- free | pro | team
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  subscription_status TEXT,
  report_credits INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS login_attempts (
  email TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_login_attempts ON login_attempts(email, at);

CREATE TABLE IF NOT EXISTS usage (
  user_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  building_id INTEGER NOT NULL,
  PRIMARY KEY (user_id, day, building_id)
);

CREATE TABLE IF NOT EXISTS stripe_events (
  id TEXT PRIMARY KEY,
  type TEXT,
  received_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- One row per condo / co-op project (building or billing lot).
CREATE TABLE IF NOT EXISTS buildings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,              -- e.g. nyc_pluto
  source_key TEXT NOT NULL,          -- e.g. BBL
  state TEXT NOT NULL,
  county TEXT,
  city TEXT,
  address TEXT,
  zip TEXT,
  name TEXT,
  ownership_type TEXT NOT NULL,      -- condo | coop | condop
  bldg_class TEXT,
  year_built INTEGER,
  floors REAL,
  units_res INTEGER,
  units_total INTEGER,
  bldg_area INTEGER,
  com_area INTEGER,
  lot_area INTEGER,
  owner_name TEXT,
  assessed_total REAL,
  condo_no TEXT,
  lat REAL,
  lon REAL,
  source_version TEXT,
  association TEXT,                  -- association / co-op corporation of record
  manager TEXT,                      -- management company, where the source names one
  reg_status TEXT,                   -- state registry status
  recorded_date TEXT,                -- declaration recorded / incorporated
  enriched_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (source, source_key)
);
CREATE INDEX IF NOT EXISTS idx_bld_state ON buildings(state, ownership_type);
CREATE INDEX IF NOT EXISTS idx_bld_addr ON buildings(address);
CREATE INDEX IF NOT EXISTS idx_bld_zip ON buildings(zip);

CREATE TABLE IF NOT EXISTS units (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  building_id INTEGER NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  unit TEXT,
  parcel_id TEXT,
  UNIQUE (building_id, parcel_id)
);

CREATE TABLE IF NOT EXISTS records (       -- recorded documents: deeds, mortgages, co-op transfers
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  building_id INTEGER NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  doc_id TEXT NOT NULL,
  doc_type TEXT,
  doc_date TEXT,
  amount REAL,
  parcel_id TEXT,
  unit TEXT,
  source TEXT,
  UNIQUE (building_id, doc_id, parcel_id)
);

CREATE TABLE IF NOT EXISTS violations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  building_id INTEGER NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  agency TEXT,
  ref TEXT,
  category TEXT,
  status TEXT,                       -- open | closed
  issued TEXT,
  description TEXT,
  UNIQUE (building_id, agency, ref)
);

-- User-entered project data (private to the user who entered it).
CREATE TABLE IF NOT EXISTS financials (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  building_id INTEGER NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  fiscal_year INTEGER NOT NULL,
  assessment_income REAL,            -- annual budgeted assessments / maintenance
  operating_expenses REAL,
  reserve_contribution REAL,         -- annual budgeted reserve allocation
  reserve_balance REAL,
  reserve_study_year INTEGER,
  units_delinquent_60 INTEGER,
  special_assessment_total REAL,
  underlying_mortgage_balance REAL,  -- co-ops
  underlying_mortgage_maturity TEXT, -- co-ops
  largest_owner_units INTEGER,
  owner_occupied_units INTEGER,
  shared INTEGER NOT NULL DEFAULT 0,  -- 1 = contributor agreed to share these figures (anonymously) with other users
  notes TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (building_id, user_id, fiscal_year)
);

CREATE TABLE IF NOT EXISTS insurance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  building_id INTEGER NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  coverage TEXT NOT NULL,            -- property | liability | fidelity | flood | do | umbrella | boiler | wind
  carrier TEXT,
  coverage_limit REAL,
  deductible REAL,
  replacement_cost REAL,
  expires TEXT,
  shared INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS questionnaires (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  building_id INTEGER NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  answers TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'draft',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (building_id, user_id)
);

CREATE TABLE IF NOT EXISTS watchlist (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  building_id INTEGER NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  added_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, building_id)
);

-- Financials an association reported to a state regulator (public record), keyed by association name.
CREATE TABLE IF NOT EXISTS assoc_financials (
  state TEXT NOT NULL,
  association TEXT NOT NULL,
  fiscal_year_end TEXT NOT NULL,
  op_revenue REAL, op_expenses REAL, reserve_revenue REAL, reserve_expenses REAL,
  op_fund_balance REAL, reserve_fund_balance REAL,
  source TEXT,
  PRIMARY KEY (state, association, fiscal_year_end)
);
CREATE INDEX IF NOT EXISTS idx_bld_assoc ON buildings(state, association);
CREATE INDEX IF NOT EXISTS idx_bld_name ON buildings(name);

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
