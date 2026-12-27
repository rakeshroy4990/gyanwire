# DuckDB historical analysis verification

Completed the three implementation steps in order. Each backend suite passed before the next step began. Tests ran against temporary DuckDB lakes with synthetic data and mocked market providers.

| Step | Verified behavior |
|---|---|
| Benchmark storage | A cold read fetches stock and index history and saves separate Parquet datasets. A newly created service reads both from DuckDB, returns the same window and makes zero provider chart or fundamentals refresh calls. The stock endpoint uses the latest completed exchange session for the freshness check. |
| Split and dividend basis | A 2× split and a distinct dividend adjustment preserve three values. The historical raw quote is reconstructed from the split event, indicators use the split-only series and return calculations use the provider's dividend-adjusted series. The DuckDB fixture checks a ₹525.50 SMA, RSI 100 and an unchanged ₹550 latest raw quote. The compatibility path reads the existing Yahoo cache without forcing a bulk refresh. |
| Historical replay | Before publication, a March filing is unavailable. A June restatement changes the snapshot only after publication. Tests compare the earlier equity curve before and after changing a later filing vintage and removing later price bars. Historical fills use prior observed liquidity and missing future bars do not create retroactive delistings. |

The final Gradle run reported **636 passed, zero failures and zero skips**. The same run includes the benchmark restart test, the split and dividend test, and both publication-time replay tests.

## Dataset requirements

- `silver_nifty50_price_index` is a separate catalog entry for the Nifty 50 price index. The comparison requires a matching start and end session. The write-enabled service persists the result. API-only instances read the shared published dataset and cannot populate its Parquet files themselves.
- Verified investment replay requires `silver_prices_daily` and `silver_fundamentals_pit`, both catalogued as verified market data. The filing rows use symbol, period_end, published_at, revision, data_origin, roe_pct, debt_to_equity, opm_pct, revenue_yoy_pct, dividend_yield_pct and promoter_holding_pct. A filing becomes eligible from a later session when its publication timestamp precedes that session's date in IST. Missing or unverified inputs cannot inherit the present-day fundamentals snapshot.
- Verified bars can include explicit `delisted_on_date` and `cash_dividend_per_share` observations. Coverage of historical listings, split events and those fields depends on the input dataset. The tests establish the code behavior. Live dataset coverage and deployment status were outside the fixture verification.
