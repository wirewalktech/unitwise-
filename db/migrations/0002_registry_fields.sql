ALTER TABLE buildings ADD COLUMN association TEXT;
ALTER TABLE buildings ADD COLUMN manager TEXT;
ALTER TABLE buildings ADD COLUMN reg_status TEXT;
ALTER TABLE buildings ADD COLUMN recorded_date TEXT;
CREATE TABLE IF NOT EXISTS assoc_financials (
  state TEXT NOT NULL, association TEXT NOT NULL, fiscal_year_end TEXT NOT NULL,
  op_revenue REAL, op_expenses REAL, reserve_revenue REAL, reserve_expenses REAL,
  op_fund_balance REAL, reserve_fund_balance REAL, source TEXT,
  PRIMARY KEY (state, association, fiscal_year_end)
);
CREATE INDEX IF NOT EXISTS idx_bld_assoc ON buildings(state, association);
CREATE INDEX IF NOT EXISTS idx_bld_name ON buildings(name);
