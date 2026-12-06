/** All assessment magic numbers live here. Every value is a default to review. */
export const ASSESS_THRESHOLDS = {
  quality: {
    pass: 70, // DEFAULT — user to review
    watch: 50, // DEFAULT — user to review
    roe_min: 15, // DEFAULT — user to review
    roce_min: 15, // DEFAULT — user to review
    de_max: 1.0, // DEFAULT — user to review
    icr_min: 3, // DEFAULT — user to review
    cfo_pat_min: 0.8, // DEFAULT — user to review
    pledge_max: 10, // DEFAULT — user to review
    pledge_fail: 25, // DEFAULT — user to review
    sales_cagr_min: 8, // DEFAULT — user to review
    profit_cagr_min: 10, // DEFAULT — user to review
    bank: {
      roe_min: 13, // DEFAULT — user to review
      roa_min: 1.0, // DEFAULT — user to review
      gnpa_max: 3.0, // DEFAULT — user to review
      nim_min: 3.0, // DEFAULT — user to review
    },
  },
  valuation: {
    cheap_below_low: 1.0, // DEFAULT — user to review
    expensive_above_high: 1.0, // DEFAULT — user to review
    band: 0.15, // DEFAULT — user to review
    cost_of_equity: 0.12, // DEFAULT — user to review
    growth: 0.06, // DEFAULT — user to review
    pe_cap: 60, // DEFAULT — user to review
    weight_own_history: 0.5, // DEFAULT — user to review
    weight_sector: 0.5, // DEFAULT — user to review
  },
  trend: {
    sma_fast: 50, // DEFAULT — user to review
    sma_slow: 200, // DEFAULT — user to review
    rsi_len: 14, // DEFAULT — user to review
    rsi_hot: 65, // DEFAULT — user to review
    rsi_cold: 40, // DEFAULT — user to review
    near_high_pct: 3, // DEFAULT — user to review
    vol_high_atr_pct: 3.0, // DEFAULT — user to review
    rs_months: 6, // DEFAULT — user to review
  },
  freshness: {
    price_days: 3, // DEFAULT — user to review
    fundamentals_days: 120, // DEFAULT — user to review
  },
};
