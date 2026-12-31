// Synthetic, dated company data for shortlist regression tests only.
export function ratingEvidence(symbol, overrides = {}) {
  return {
    symbol, found:true, source:'DUCKDB_YAHOO_CACHE', sector:'Consumer Cyclical', industry:'Auto Parts',
    yearsRequested:10, trading_days:2520, start_date:'2016-12-26', end_date:'2026-12-24',
    last_raw_close:100, cagrPct:20, annualizedVolPct:15, maxDrawdownPct:-15, rsi14:54,
    sma50:98, sma252:90, sharpeVsRf65:1, adv20_inr:4500000000,
    marketSession:{asOf:'2026-12-31T00:00:00Z'}, provenance:{origin:'VERIFIED_MARKET'},
    fundamentals:{source:'NSE_FILINGS',sector:'Consumer Cyclical',industry:'Auto Parts',
      as_of_date:'2026-09-30',published_at:'2026-11-01',pe:15,pe_median_5y:25,pb:2,
      revenue_yoy_pct:25,ebitda_margin_pct:25,roce_pct:25,debt_to_equity:0.1,
      interest_coverage:10,working_capital_days:25,cfo_to_pat:1.2,net_income:100,roe_pct:24,
      opm_pct:24,promoter_holding_pct:60},
    ...overrides,
  };
}
