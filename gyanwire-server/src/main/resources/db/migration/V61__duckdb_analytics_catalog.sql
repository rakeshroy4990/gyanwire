-- V61: DuckDB Analytical Lakehouse Catalog, Security Master, Feature Registry,
-- Effective-Dated Indian Cost/Tax Schedules, DPDP MCP Capture, Backtest Trials & Signed Signal Ledger.

CREATE TABLE IF NOT EXISTS lake_datasets (
    dataset_key TEXT PRIMARY KEY,
    layer TEXT NOT NULL DEFAULT 'silver',
    active_version BIGINT NOT NULL DEFAULT 0,
    active_uri TEXT NOT NULL,
    row_count BIGINT NOT NULL DEFAULT 0,
    bytes_size BIGINT NOT NULL DEFAULT 0,
    sha256 TEXT NOT NULL DEFAULT '',
    schema_version TEXT NOT NULL DEFAULT 'v1',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS lake_ingestion_runs (
    id UUID PRIMARY KEY,
    job_name TEXT NOT NULL,
    dataset_key TEXT NOT NULL,
    status TEXT NOT NULL,
    source_hash TEXT,
    rows_in BIGINT NOT NULL DEFAULT 0,
    rows_out BIGINT NOT NULL DEFAULT 0,
    rows_rejected BIGINT NOT NULL DEFAULT 0,
    error_message TEXT,
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_lake_ingestion_runs_dataset
    ON lake_ingestion_runs (dataset_key, started_at DESC);

CREATE TABLE IF NOT EXISTS securities (
    security_id BIGSERIAL PRIMARY KEY,
    isin TEXT NOT NULL UNIQUE,
    company_name TEXT NOT NULL,
    accounting_template TEXT NOT NULL DEFAULT 'NON_FIN_INDAS',
    is_financial BOOLEAN NOT NULL DEFAULT false,
    is_psu BOOLEAN NOT NULL DEFAULT false,
    is_holdco BOOLEAN NOT NULL DEFAULT false,
    listed_date DATE,
    delisted_date DATE,
    delisting_type TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS symbol_history (
    id BIGSERIAL PRIMARY KEY,
    security_id BIGINT NOT NULL REFERENCES securities (security_id) ON DELETE CASCADE,
    exchange TEXT NOT NULL,
    symbol TEXT NOT NULL,
    series TEXT NOT NULL DEFAULT 'EQ',
    effective_from DATE NOT NULL,
    effective_to DATE,
    UNIQUE (exchange, symbol, effective_from)
);

CREATE INDEX IF NOT EXISTS idx_symbol_history_lookup
    ON symbol_history (symbol, exchange, effective_from DESC);

CREATE TABLE IF NOT EXISTS trading_calendar (
    trade_date DATE PRIMARY KEY,
    exchange TEXT NOT NULL DEFAULT 'NSE',
    is_trading_day BOOLEAN NOT NULL DEFAULT true,
    session_type TEXT NOT NULL DEFAULT 'REGULAR',
    description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS sector_classification_pit (
    id BIGSERIAL PRIMARY KEY,
    security_id BIGINT NOT NULL REFERENCES securities (security_id) ON DELETE CASCADE,
    macro_sector TEXT NOT NULL,
    sector TEXT NOT NULL,
    industry TEXT NOT NULL,
    basic_industry TEXT NOT NULL,
    effective_from DATE NOT NULL,
    effective_to DATE
);

CREATE INDEX IF NOT EXISTS idx_sector_pit_security
    ON sector_classification_pit (security_id, effective_from DESC);

CREATE TABLE IF NOT EXISTS feature_catalog (
    feature_id TEXT PRIMARY KEY,
    pillar TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    update_cadence TEXT NOT NULL,
    core_tier TEXT NOT NULL DEFAULT 'CORE',
    standardization_scope TEXT NOT NULL,
    sector_applicability TEXT NOT NULL DEFAULT 'ALL',
    source TEXT NOT NULL DEFAULT 'lake',
    pit_lag_days INT NOT NULL DEFAULT 0,
    unit TEXT NOT NULL DEFAULT 'RATIO',
    active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS user_analytics_consent (
    user_id UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    analytics_consent BOOLEAN NOT NULL DEFAULT false,
    llm_holdings_consent BOOLEAN NOT NULL DEFAULT false,
    consent_version TEXT NOT NULL DEFAULT 'dpdp-v1',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_encryption_keys (
    user_key_hash TEXT PRIMARY KEY,
    kms_provider TEXT NOT NULL,
    wrapped_dek TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mcp_capture_events (
    id BIGSERIAL PRIMARY KEY,
    user_key_hash TEXT NOT NULL,
    pepper_version INT NOT NULL DEFAULT 1,
    broker TEXT NOT NULL,
    tool_name TEXT NOT NULL,
    symbol TEXT NOT NULL DEFAULT '',
    encrypted_payload TEXT NOT NULL,
    payload_iv TEXT NOT NULL,
    payload_sha256 TEXT NOT NULL,
    captured_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    compacted BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS idx_mcp_capture_events_user
    ON mcp_capture_events (user_key_hash, captured_at DESC);

CREATE TABLE IF NOT EXISTS mcp_holdings_ops (
    id BIGSERIAL PRIMARY KEY,
    user_key_hash TEXT NOT NULL,
    pepper_version INT NOT NULL DEFAULT 1,
    broker TEXT NOT NULL,
    symbol TEXT NOT NULL,
    isin TEXT,
    quantity DOUBLE PRECISION NOT NULL DEFAULT 0,
    average_price DOUBLE PRECISION NOT NULL DEFAULT 0,
    last_price DOUBLE PRECISION NOT NULL DEFAULT 0,
    pnl DOUBLE PRECISION NOT NULL DEFAULT 0,
    captured_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mcp_holdings_ops_user
    ON mcp_holdings_ops (user_key_hash, captured_at DESC);

CREATE TABLE IF NOT EXISTS cost_rate_schedule (
    id BIGSERIAL PRIMARY KEY,
    effective_from DATE NOT NULL,
    effective_to DATE,
    exchange TEXT NOT NULL DEFAULT 'NSE',
    segment TEXT NOT NULL DEFAULT 'EQUITY_DELIVERY',
    brokerage_rate DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    brokerage_flat_cap_inr DOUBLE PRECISION NOT NULL DEFAULT 20.0,
    stt_buy_rate DOUBLE PRECISION NOT NULL DEFAULT 0.001,
    stt_sell_rate DOUBLE PRECISION NOT NULL DEFAULT 0.001,
    exchange_txn_rate DOUBLE PRECISION NOT NULL DEFAULT 0.0000297,
    sebi_fee_rate DOUBLE PRECISION NOT NULL DEFAULT 0.000001,
    stamp_duty_buy_rate DOUBLE PRECISION NOT NULL DEFAULT 0.00015,
    dp_charge_per_sell_scrip_inr DOUBLE PRECISION NOT NULL DEFAULT 15.93,
    gst_rate DOUBLE PRECISION NOT NULL DEFAULT 0.18,
    circular_ref TEXT NOT NULL DEFAULT 'VERIFY_BEFORE_PROD'
);

CREATE TABLE IF NOT EXISTS tax_rule_schedule (
    id BIGSERIAL PRIMARY KEY,
    effective_from DATE NOT NULL,
    effective_to DATE,
    stcg_rate DOUBLE PRECISION NOT NULL,
    ltcg_rate DOUBLE PRECISION NOT NULL,
    ltcg_annual_exemption_inr DOUBLE PRECISION NOT NULL,
    ltcg_holding_days INT NOT NULL DEFAULT 365,
    cess_rate DOUBLE PRECISION NOT NULL DEFAULT 0.04,
    grandfathering_cutoff_date DATE,
    loss_carry_forward_years INT NOT NULL DEFAULT 8,
    dividend_tds_rate DOUBLE PRECISION NOT NULL DEFAULT 0.10,
    circular_ref TEXT NOT NULL DEFAULT 'VERIFY_BEFORE_PROD'
);

CREATE TABLE IF NOT EXISTS data_quality_issues (
    id BIGSERIAL PRIMARY KEY,
    dataset_key TEXT NOT NULL,
    issue_type TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'WARN',
    symbol TEXT,
    event_date DATE,
    details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'OPEN',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_dq_issues_dataset
    ON data_quality_issues (dataset_key, created_at DESC);

CREATE TABLE IF NOT EXISTS factor_ic_daily (
    trade_date DATE NOT NULL,
    feature_id TEXT NOT NULL,
    horizon_days INT NOT NULL,
    raw_rank_ic DOUBLE PRECISION NOT NULL,
    neutralized_rank_ic DOUBLE PRECISION NOT NULL,
    decile_spread DOUBLE PRECISION,
    sample_size INT NOT NULL,
    PRIMARY KEY (trade_date, feature_id, horizon_days)
);

CREATE TABLE IF NOT EXISTS quant_strategy_configs (
    id UUID PRIMARY KEY,
    user_id UUID REFERENCES users (id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    config_hash TEXT NOT NULL,
    config_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS quant_backtest_runs (
    id UUID PRIMARY KEY,
    user_id UUID REFERENCES users (id) ON DELETE SET NULL,
    strategy_config_id UUID REFERENCES quant_strategy_configs (id) ON DELETE SET NULL,
    trial_group_id UUID,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    status TEXT NOT NULL,
    manifest_versions_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    summary_metrics_json JSONB,
    equity_parquet_uri TEXT,
    trades_parquet_uri TEXT,
    vcpu_seconds DOUBLE PRECISION NOT NULL DEFAULT 0,
    gib_seconds DOUBLE PRECISION NOT NULL DEFAULT 0,
    estimated_cost_inr NUMERIC(12, 4) NOT NULL DEFAULT 0,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS backtest_trials (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID REFERENCES users (id) ON DELETE SET NULL,
    strategy_name TEXT NOT NULL,
    parameter_hash TEXT NOT NULL,
    sweep_size INT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_backtest_trials_user
    ON backtest_trials (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS lockbox_evaluations (
    id UUID PRIMARY KEY,
    token_sha256 TEXT NOT NULL UNIQUE,
    strategy_config_hash TEXT NOT NULL,
    pre_registered_criteria_json JSONB NOT NULL,
    result_json JSONB,
    passed BOOLEAN,
    evaluated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS signal_ledger (
    id BIGSERIAL PRIMARY KEY,
    ledger_mode TEXT NOT NULL CHECK (ledger_mode IN ('LIVE', 'BACKTEST_REPLAY')),
    signal_date DATE NOT NULL,
    symbol TEXT NOT NULL,
    regime TEXT NOT NULL,
    composite_score DOUBLE PRECISION NOT NULL,
    hysteresis_state TEXT NOT NULL,
    target_weight DOUBLE PRECISION NOT NULL,
    model_version TEXT NOT NULL,
    prev_hash TEXT NOT NULL,
    row_hash TEXT NOT NULL UNIQUE,
    signature_b64 TEXT NOT NULL,
    signer_key_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION gyanwire_signal_ledger_immutable()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'signal_ledger is append-only; UPDATE and DELETE are forbidden';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_signal_ledger_immutable ON signal_ledger;
CREATE TRIGGER trg_signal_ledger_immutable
    BEFORE UPDATE OR DELETE ON signal_ledger
    FOR EACH ROW EXECUTE FUNCTION gyanwire_signal_ledger_immutable();

CREATE TABLE IF NOT EXISTS quant_daily_reports (
    id UUID PRIMARY KEY,
    user_key_hash TEXT,
    report_date DATE NOT NULL,
    regime_label TEXT NOT NULL,
    exposure_pct DOUBLE PRECISION NOT NULL,
    summary_json JSONB NOT NULL,
    parquet_uri TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quant_daily_reports_date
    ON quant_daily_reports (report_date DESC);

-- Seed effective-dated Indian equity delivery cost & tax schedules.
INSERT INTO cost_rate_schedule (
    effective_from, effective_to, exchange, segment,
    brokerage_rate, brokerage_flat_cap_inr, stt_buy_rate, stt_sell_rate,
    exchange_txn_rate, sebi_fee_rate, stamp_duty_buy_rate, dp_charge_per_sell_scrip_inr,
    gst_rate, circular_ref
) VALUES (
    '2015-01-01', '2024-09-30', 'NSE', 'EQUITY_DELIVERY',
    0.0, 20.0, 0.001, 0.001,
    0.0000325, 0.000001, 0.00015, 15.93,
    0.18, 'NSE_PRE_OCT2024_VERIFY'
), (
    '2024-10-01', NULL, 'NSE', 'EQUITY_DELIVERY',
    0.0, 20.0, 0.001, 0.001,
    0.0000297, 0.000001, 0.00015, 15.93,
    0.18, 'NSE_TRUE_TO_LABEL_OCT2024_VERIFY'
) ON CONFLICT DO NOTHING;

INSERT INTO tax_rule_schedule (
    effective_from, effective_to, stcg_rate, ltcg_rate,
    ltcg_annual_exemption_inr, ltcg_holding_days, cess_rate,
    grandfathering_cutoff_date, loss_carry_forward_years, dividend_tds_rate, circular_ref
) VALUES (
    '2015-01-01', '2018-03-31', 0.15, 0.0,
    0.0, 365, 0.03,
    NULL, 8, 0.0, 'PRE_FA2018'
), (
    '2018-04-01', '2024-07-22', 0.15, 0.10,
    100000.0, 365, 0.04,
    '2018-01-31', 8, 0.10, 'FA2018_SECTION_112A'
), (
    '2024-07-23', NULL, 0.20, 0.125,
    125000.0, 365, 0.04,
    '2018-01-31', 8, 0.10, 'FA2024_BUDGET_23JUL2024'
) ON CONFLICT DO NOTHING;

-- Seed CORE & OPTIONAL feature_catalog definitions.
INSERT INTO feature_catalog (feature_id, pillar, description, update_cadence, core_tier, standardization_scope, sector_applicability, source, pit_lag_days, unit) VALUES
('roe_ttm', 'QUALITY', 'Return on equity (TTM PAT / avg net worth)', 'HALF_YEARLY_BS_CF', 'CORE', 'WITHIN_PEER', 'ALL', 'fundamentals_snapshot_pit', 60, 'PCT'),
('roce_ttm', 'QUALITY', 'Return on capital employed', 'HALF_YEARLY_BS_CF', 'CORE', 'WITHIN_PEER', 'NON_FINANCIAL', 'fundamentals_snapshot_pit', 60, 'PCT'),
('cfo_to_pat_3y', 'QUALITY', '3Y cumulative CFO / PAT earnings quality', 'HALF_YEARLY_BS_CF', 'CORE', 'WITHIN_PEER', 'NON_FINANCIAL', 'fundamentals_snapshot_pit', 60, 'RATIO'),
('debt_to_equity', 'QUALITY', 'Total debt / net worth (inverted)', 'HALF_YEARLY_BS_CF', 'CORE', 'WITHIN_PEER', 'NON_FINANCIAL', 'fundamentals_snapshot_pit', 60, 'RATIO'),
('promoter_pledge_pct', 'QUALITY', 'Promoter pledged shares % (inverted, hard veto >25%)', 'QUARTERLY_SHAREHOLDING', 'CORE', 'WITHIN_PEER', 'ALL', 'shareholding_pit', 21, 'PCT'),
('rev_growth_yoy_pct', 'GROWTH', 'Revenue from operations YoY growth %', 'QUARTERLY_PNL', 'CORE', 'CROSS_INDUSTRY', 'ALL', 'fundamentals_snapshot_pit', 45, 'PCT'),
('rev_cagr_3y_pct', 'GROWTH', '3Y revenue from operations CAGR %', 'QUARTERLY_PNL', 'CORE', 'CROSS_INDUSTRY', 'ALL', 'fundamentals_snapshot_pit', 45, 'PCT'),
('sue_seasonal_rw', 'GROWTH', 'Consensus-free seasonal random-walk SUE over 8 quarters', 'QUARTERLY_PNL', 'CORE', 'WITHIN_PEER', 'ALL', 'fundamentals_snapshot_pit', 45, 'RATIO'),
('earnings_yield', 'VALUATION', 'TTM EPS / raw_close', 'DAILY', 'CORE', 'WITHIN_PEER', 'ALL', 'prices_x_fundamentals', 0, 'RATIO'),
('ev_to_ebitda', 'VALUATION', 'Enterprise value / TTM EBITDA (non-financials, inverted)', 'DAILY', 'CORE', 'WITHIN_PEER', 'NON_FINANCIAL', 'prices_x_fundamentals', 0, 'RATIO'),
('mom_12_1', 'MOMENTUM', '12-minus-1 month total-return momentum', 'DAILY', 'CORE', 'CROSS_MARKET', 'ALL', 'prices_daily', 0, 'PCT'),
('frog_in_pan_id', 'MOMENTUM', 'Signed Da-Gurun-Warachka information discreteness', 'DAILY', 'CORE', 'CROSS_MARKET', 'ALL', 'prices_daily', 0, 'RATIO'),
('industry_mom_6m', 'MOMENTUM', '6M industry-level momentum (standardized cross-industry)', 'DAILY', 'CORE', 'CROSS_INDUSTRY', 'ALL', 'prices_daily', 0, 'PCT'),
('sector_rs_3m', 'MOMENTUM', '3M sector relative strength vs NIFTY 500 TRI', 'DAILY', 'CORE', 'CROSS_MARKET', 'ALL', 'sector_indices_daily', 0, 'PCT'),
('delivery_surge_5d_60d', 'VOLUME', 'NSE 5d vs 60d average delivery % surge', 'DAILY', 'CORE', 'WITHIN_PEER', 'ALL', 'prices_daily', 0, 'RATIO'),
('corwin_schultz_spread', 'VOLUME', 'EOD OHLC high-low effective spread proxy (inverted)', 'DAILY', 'CORE', 'WITHIN_PEER', 'ALL', 'prices_daily', 0, 'PCT'),
('realized_vol_60d', 'VOLATILITY', 'Annualized 60-day realized volatility (inverted)', 'DAILY', 'CORE', 'CROSS_MARKET', 'ALL', 'prices_daily', 0, 'PCT'),
('log_pit_mcap', 'VOLATILITY', 'Log PIT market cap for size neutrality & small-cap cap', 'DAILY', 'CORE', 'CROSS_MARKET', 'ALL', 'prices_daily', 0, 'RATIO'),
('fo_oi_buildup', 'VOLUME', 'F&O open interest buildup signal (F&O universe only)', 'DAILY', 'OPTIONAL', 'WITHIN_PEER', 'FO_ELIGIBLE', 'nse_fo_optional', 0, 'RATIO'),
('auditor_resignation_flag', 'QUALITY', 'Auditor resignation / qualified opinion event flag', 'EVENT', 'OPTIONAL', 'CROSS_MARKET', 'ALL', 'corporate_governance_optional', 1, 'RATIO')
ON CONFLICT (feature_id) DO NOTHING;

-- RLS lockdown on all new tables per Gyanwire Flyway convention.
SELECT gyanwire_lock('lake_datasets');
SELECT gyanwire_lock('lake_ingestion_runs');
SELECT gyanwire_lock('securities');
SELECT gyanwire_lock('symbol_history');
SELECT gyanwire_lock('trading_calendar');
SELECT gyanwire_lock('sector_classification_pit');
SELECT gyanwire_lock('feature_catalog');
SELECT gyanwire_lock('user_analytics_consent');
SELECT gyanwire_lock('user_encryption_keys');
SELECT gyanwire_lock('mcp_capture_events');
SELECT gyanwire_lock('mcp_holdings_ops');
SELECT gyanwire_lock('cost_rate_schedule');
SELECT gyanwire_lock('tax_rule_schedule');
SELECT gyanwire_lock('data_quality_issues');
SELECT gyanwire_lock('factor_ic_daily');
SELECT gyanwire_lock('quant_strategy_configs');
SELECT gyanwire_lock('quant_backtest_runs');
SELECT gyanwire_lock('backtest_trials');
SELECT gyanwire_lock('lockbox_evaluations');
SELECT gyanwire_lock('signal_ledger');
SELECT gyanwire_lock('quant_daily_reports');
