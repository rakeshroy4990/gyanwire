# Gyanwire Recommendations on Find Strong Stocks

A signed-in person on Deep Analysis can open **Find Strong Stocks**, tap **Gyanwire Recommendations**, and see the top 10 companies whose Stock Plan Overall rating is more than 70.

This applies to Kite Deep Analysis at `/share-market/kite/deep-analysis` and Tickertape Deep Analysis at `/share-market/tickertape/deep-analysis`. Both routes render the same page.

## Why this is missing today

Find Strong Stocks currently offers three one-click presets. Those presets filter reported sales growth, profit, and debt. They do not use the Overall rating shown under **Stock Plan & Next Steps**.

That Overall rating is computed in `buildDeepAnalysisPlan` from 10-year price history, company filings, and, when the scoreboard is loaded, the peer-rank check. The page loads one stock at a time. Nothing ranks the market by that same score.

The Ask AI tab already shows **Top Ranked Stocks Right Now**. That list uses the multi-factor `compositeScore`, which is a different number from the Stock Plan Overall rating.

## Screen

On Find Strong Stocks, the preset row gains a fourth button labeled **Gyanwire Recommendations**. The three existing presets stay unchanged.

Tapping **Gyanwire Recommendations**:

- Loads the recommendations list.
- Replaces the results table with that list.
- Leaves the sales, profit, and debt form on the page.

The results table columns are:

| Column | Content |
| --- | --- |
| Company | Symbol |
| Sector | Sector when known, otherwise `—` |
| Overall rating | Integer score out of 100, the same Overall rating as Stock Plan |
| Next Step | **Open Plan** |

**Open Plan** selects that symbol and switches to **Stock Plan & Next Steps**, the same as the current screener table.

Copy above the table states that these are companies with a Gyanwire Overall rating above 70, highest first, and that the person should still open the full Stock Plan before buying.

If fewer than 10 companies have a rating above 70, the table shows only those companies. If none do, the section says that no company currently has a Gyanwire Overall rating above 70.

Tapping an existing preset, or submitting **Find Stocks**, returns to the current fundamental screener and its current results table.

The first load of recommendations may take longer than a fundamental preset, because each company is scored. The button and the rest of the tab stay disabled while that load is in progress, using the existing Deep Analysis loading state.

## Rating rules

The score is the Stock Plan Overall rating: `plan.overallRating.score`, which equals `plan.verdict.score`.

For every recommended company the scorer uses:

- 10 years of price history, matching the default Stock Plan window
- The latest history close as today’s price (no personal holding, no live broker price)
- Company filings when `analyze10YStock` attaches them
- The peer-rank check when the multi-factor scoreboard has a row for that symbol

The page already loads the scoreboard on sign-in, so a person who opens a recommended stock’s plan normally sees the peer-rank check. Recommendations include that same check so the list rating matches the plan rating.

A company is eligible only when `buildDeepAnalysisPlan` would produce a plan for that 10-year payload: `found` is true, and the source is not unadjusted `DUCKDB_LAKE` without a broker price.

Keep a company only when its Overall rating is **strictly greater than 70**. Sort by rating descending. If two ratings are equal, sort by symbol A to Z. Return at most 10 rows.

The rating uses the same health-check scores, weights, skipped-check rules, and 1–99 clamp as `buildDeepAnalysisPlan`:

- Weights: growth 0.22, trend 0.22, safety 0.16, reward 0.12, timing 0.12, recentGrowth 0.14, profitability 0.14, orderBook 0.10, financialHealth 0.14, peerRank 0.12
- A check with `hasData === false` or a null score is excluded from the weighted average
- Trend is always scored
- Peer rank is included only when a scoreboard row exists

Risk style, budget, cash, tax lots, and owned quantity do not change the Overall rating, so recommendations ignore them.

## Universe

Scan every company we can rate from price history already on hand, plus filings when they exist.

The universe is the unique uppercase symbols from:

1. Distinct symbols in the active price-lake parquet and the active Yahoo price-cache parquet
2. Distinct symbols in the current fundamentals parquet, with no sales, ROE, or debt floor

Collect those symbols with a query bound of `DuckDbQueryGuard.MAX_API_ROWS` (5000). Do not reuse the 1000-row cap on `listAvailableSymbols()`, which exists for search suggestions.

Do not walk the full NSE catalog and do not start a Yahoo fetch for a name that has no local price history. For each universe symbol, call `analyze10YStock(symbol, 10)` on the existing cache-first path. Skip a symbol when history is missing or the plan would be null.

A company with price history and no filings is still rated, using the same price-only checks Stock Plan uses today.

## Data flow

Add one signed-in GET endpoint:

`GET /api/analytics/recommendations`

Auth matches the other `/api/analytics/**` routes: unsigned requests get 401 `AUTH_UNAUTHORIZED`.

The handler returns:

```json
{
  "minRatingExclusive": 70,
  "limit": 10,
  "years": 10,
  "count": 2,
  "results": [
    {
      "symbol": "EXAMPLE",
      "companyName": "Example Ltd",
      "sector": "Information Technology",
      "overallRating": 78
    }
  ]
}
```

`count` is the number of rows returned, at most 10. `results` is already filtered, sorted, and capped.

Client path, matching the rest of Deep Analysis:

- Page calls a composable method
- Composable calls `analytics.service.js`
- Service calls `GET /api/analytics/recommendations`
- Components do not call the API directly

The new server scorer is a `@Service` with exactly one constructor. `QuantAnalyticsController` receives it through its existing single constructor. Add or update a Spring context smoke test that loads the new bean and the controller.

No Flyway migration, no new environment variable, no LLM call, and no new market-data vendor.

## Rating implementation

The Overall rating formula lives in `client/src/utils/deepAnalysisPlan.js` today. The recommendations endpoint needs the same integer on the server.

Port that scoring path to Java, covering one-year average resolution, health-check scores, weights, skipped checks, and the 1–99 clamp. Extract a pure JavaScript helper for the Overall rating so Stock Plan and the Java tests share one set of fixture payloads.

Java tests feed the same 10-year payloads the JavaScript helper scores, and assert the integer ratings match. Include:

- A strong name whose rating is above 70
- A weak name whose rating is 70 or below
- A price-only name with filings missing
- A name with a scoreboard peer-rank row
- A `DUCKDB_LAKE` payload that must be skipped

If the Java score and the JavaScript score differ for a fixture, the Java port is wrong.

## Error handling

- Unsigned: 401, same as other analytics routes. The page already asks the person to sign in.
- Lake or scoring failure: the existing Deep Analysis error banner. The recommendations table does not invent rows.
- A single symbol that cannot be analyzed is skipped. The rest of the list still returns.
- Empty eligible set: HTTP 200 with `count: 0` and `results: []`.

## Testing

- Java unit tests for filter (`> 70`), sort, top-10 cap, skip rules, and Java/JavaScript rating match on fixtures
- Spring MVC or controller test: unsigned 401; signed request returns the recommendations shape
- Spring context smoke test for the new service and the updated controller constructor
- Client composable test: recommendations load through the service and reset with the rest of Deep Analysis state
- Playwright: Find Strong Stocks shows **Gyanwire Recommendations**; tapping it shows at most 10 rows with Overall rating above 70; **Open Plan** opens Stock Plan for that symbol; an existing preset still runs the fundamental screener

## Out of scope

- Changing the Stock Plan Overall rating formula
- Changing the three existing fundamental presets
- Showing more than 10 recommendations
- Personalizing the list by holdings, budget, or risk style
- Replacing **Top Ranked Stocks Right Now** on the Ask AI tab
