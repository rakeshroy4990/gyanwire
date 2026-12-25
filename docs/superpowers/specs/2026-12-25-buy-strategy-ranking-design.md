# Buy-strategy Overall rating

The Stock Plan Overall rating, and the Gyanwire Recommendations list that uses that rating, must include every stock-level factor that should change a buy decision. A name can no longer stay above 70 on trend and growth alone when it is expensive or its filings show buy-blocking risks.

This applies to Kite Deep Analysis at `/share-market/kite/deep-analysis` and Tickertape Deep Analysis at `/share-market/tickertape/deep-analysis`. Both routes render the same page. Recommendations stay: Overall rating strictly above 70, top 10, 10-year history.

## Why the current rating is not enough

The Overall rating today is a weighted average of ten checks: long-term growth, trend, calmness, reward versus FD, buying heat, recent sales growth, profit and margins, demand, debt and promoter stake, and optional peer rank.

That formula ignores price versus value, interest cover, cash conversion, other income, working-capital stretch, contingent liabilities, pledge, liquidity, and unrecovered drawdowns. ICICI Bank can therefore show 81 while P/B is 3.02 and the analysis lists weak interest cover, large contingent liabilities, other income of ₹1,23,056 Cr, and working-capital days rising from 55.4 to 108.

Gyanwire Recommendations then lists those expensive names because it uses the same Overall rating.

## What the ranking is for

The Overall rating answers: is this stock worth buying on its own merits at today’s price?

It does not answer how many rupees this person should buy. Cash, current holding, tax lot, risk style, and market mood still drive the buy amount and the wait-for-a-dip steps on Stock Plan. They stay out of the ranking so Recommendations remain a market-wide list.

Analyst targets stay on the Stock Plan card. They stay out of the Overall rating in this change, because Recommendations do not load broker briefs and the list rating must match the plan rating.

## One score, two surfaces

Stock Plan Overall rating and Gyanwire Recommendations use the same formula, the same merged fundamentals, and the same 1–99 clamp.

`plan.overallRating.score` equals `plan.verdict.score`. Opening a recommended stock’s plan with the same 10-year payload and scoreboard row shows the same integer.

Java `StockPlanRating` stays a port of the JavaScript helper. If the two integers differ on a fixture, the Java port is wrong.

## Checks kept from today

These checks keep their current score formulas:

| Id | Title |
| --- | --- |
| `growth` | Long-Term Growth Power |
| `trend` | Price Direction Right Now |
| `safety` | Price Calmness & Drop Risk |
| `reward` | Reward vs Safe Bank Deposit |
| `timing` | Buying Heat Today |
| `recentGrowth` | Recent Business Growth |
| `profitability` | Profit & Margins |
| `orderBook` | Order Book & Demand Visibility |
| `financialHealth` | Financial Health & Debt |
| `peerRank` | Standing vs Other Tracked Stocks |

`financialHealth` keeps today’s formula: debt-to-equity and promoter holding.

## New checks

Each new check is a Stock Plan health card with the same shape as today’s cards: id, title, score, tone, status label, headline value, plain meaning, example sentence, and `hasData`.

A check with no usable inputs has `hasData: false` and a null score. It is left out of the weighted average. It is never filled with a middle score.

Tone uses the same bands as today: score `>= 68` good, `>= 45` mixed, otherwise caution.

### Valuation (`valuation`)

Inputs, when present: `pe`, `pb`, `peg`, `ev_ebitda`, `roe_pct`, `bookValue`, `sector_pe_median`, `isFinancial`.

A company is financial when its sector matches `bank|nbfc|insurance|finance|amc|financial` ignoring case.

Financial companies:

- Primary multiple is P/B.
- If ROE and P/B are both present, justified P/B is `(roe_pct / 100 - 0.06) / (0.12 - 0.06)`, floored at 0.4.
- Score from `pb / justifiedPb`: `<= 1.00` → 88; `<= 1.30` → 70; `<= 1.80` → 48; otherwise 28.
- If ROE is missing, score from raw P/B: `<= 1.50` → 82; `<= 2.20` → 64; `<= 2.80` → 44; otherwise 26.
- P/E may still contribute as a second sub-score when present, using the non-financial P/E bands below. The valuation score is the rounded average of available sub-scores.

Non-financial companies:

- P/E, when `pe > 0`: if `sector_pe_median > 0`, score from `pe / sector_pe_median`: `<= 0.90` → 86; `<= 1.15` → 68; `<= 1.40` → 46; otherwise 28. If sector median is missing, score from raw P/E: `<= 18` → 82; `<= 28` → 64; `<= 40` → 44; otherwise 26.
- `pe <= 0` scores 18.
- PEG, when `peg > 0`: `<= 1.00` → 84; `<= 1.50` → 66; `<= 2.50` → 46; otherwise 28.
- EV/EBITDA, when `ev_ebitda > 0`: `<= 12` → 80; `<= 18` → 62; `<= 25` → 44; otherwise 28.
- P/B, when present, uses the same raw P/B bands as financials with missing ROE.
- The valuation score is the rounded average of available sub-scores.

If no valuation sub-score can be computed, `hasData` is false.

### Earnings quality (`earningsQuality`)

Sub-scores, each used only when its input exists:

- Interest coverage, when the figure exists, including financial companies: `>= 3` → 86; `>= 2` → 58; otherwise 28.
- CFO / PAT, when PAT `> 0`: `>= 0.80` → 84; `>= 0.50` → 56; otherwise 30. If PAT `<= 0`, score 22.
- Other income / profit, using other income divided by the absolute value of profit before tax when that profit is non-zero, otherwise divided by the absolute value of net profit: `<= 0.15` → 82; `<= 0.30` → 54; otherwise 28.
- Profit growth versus sales growth, when both year-on-year figures exist: if profit YoY is more than 15 percentage points below sales YoY, score 36; otherwise 78.
- Loss years in the last five annual periods, when the count is known: `0` → 86; `1` → 50; `>= 2` → 24.
- ROA, financial companies only, when `roa_pct` exists: `>= 1.0` → 84; `>= 0.7` → 56; otherwise 28.
- GNPA, financial companies only, when present: `<= 3` → 84; `<= 5` → 52; otherwise 26.
- NIM, financial companies only, when present: `>= 3` → 82; `>= 2` → 54; otherwise 28.

The check score is the rounded average of available sub-scores. If every sub-score is missing, `hasData` is false.

### Balance-sheet extras (`balanceSheet`)

Sub-scores:

- Current ratio, non-financial only: `>= 1.50` → 84; `>= 1.00` → 58; otherwise 28.
- Quick ratio, non-financial only: `>= 1.00` → 82; `>= 0.70` → 56; otherwise 30.
- Working-capital days, non-financial only, when current and prior-year days both exist. Days are `(receivables / revenue + inventory / revenue − payables / revenue) * 365`, using the matching annual revenue. If days rose by more than 20, or by more than 40 percent from the prior year, score 32; otherwise 78. If only current-year days exist, score 70 when days `<= 90`, otherwise 48.
- Contingent liabilities / net worth, when both figures exist and net worth `> 0`: `<= 0.50` → 82; `<= 1.50` → 52; otherwise 26.
- Capitalized interest: if a filing or mapped field marks capitalized interest as present, score 36. If the field is explicitly false, score 80. If unknown, skip this sub-score.

Financial companies skip current ratio, quick ratio, and working-capital days. They still score contingent liabilities and capitalized interest when those inputs exist. If every applicable sub-score is missing, `hasData` is false.

### Ownership extras (`ownership`)

- Promoter pledge percent: `<= 10` → 84; `<= 25` → 48; otherwise 18.
- Promoter holding change over one year, in percentage points: `>= -2` → 80; otherwise 40.

The check score is the rounded average of available sub-scores. If both are missing, `hasData` is false.

### Buyability (`buyability`)

Sub-scores from the same 10-year payload:

- Average daily traded value in ₹ crore (`adv20_inr / 1e7`): `>= 5` → 84; `>= 1` → 62; otherwise 36. Skip when `adv20_inr` is missing or `<= 0`.
- Distance from the 1-year high: if price is within 3 percent of the high and RSI is `>= 62`, score 44; otherwise 76. Skip when high or price is missing.
- Unrecovered drawdown: `drawdownRecovered === true` → 80; `false` → 42; missing → skip.
- Dividend yield percent: `>= 1.5` → 78; `> 0` → 64; `0` → 52. Skip when missing.

The check score is the rounded average of available sub-scores. If every sub-score is missing, `hasData` is false.

## Weights and caps

Weights are relative, matching today’s averaging:

| Id | Weight |
| --- | --- |
| `growth` | 0.14 |
| `trend` | 0.14 |
| `safety` | 0.10 |
| `reward` | 0.08 |
| `timing` | 0.08 |
| `recentGrowth` | 0.10 |
| `profitability` | 0.10 |
| `orderBook` | 0.06 |
| `financialHealth` | 0.10 |
| `peerRank` | 0.08 |
| `valuation` | 0.18 |
| `earningsQuality` | 0.14 |
| `balanceSheet` | 0.10 |
| `ownership` | 0.06 |
| `buyability` | 0.06 |

The weighted average still skips checks with `hasData === false` or a null score. Trend remains always scored. Peer rank remains included only when a scoreboard row exists. The result is clamped to 1–99.

After that average:

1. If `valuation.hasData` is false, the Overall rating is `min(score, 70)`.
2. If valuation scored below 45, the Overall rating is `min(score, 70)`. A rich P/B or P/E is enough to keep the name out of Recommendations, even when trend and growth are strong.

A price-only name with no filings therefore cannot enter Gyanwire Recommendations, because valuation cannot be scored.

## Data

No new market-data vendor. Yahoo and Tickertape are already used.

### Merge order

`analyze10YStock` attaches one `fundamentals` object. Recommendations call that same method, so the list and the plan see the same fields.

Build that object as follows:

1. Start with the lake fundamentals row when one exists.
2. Overlay Yahoo live or one-day cached fundamentals, even when a lake row exists. Yahoo wins for any key it supplies, including valuation and statement-derived keys. Lake values remain for keys Yahoo does not supply. Recommendations may therefore call Yahoo for lake-covered names; the one-day cache keeps repeat loads cheaper.
3. If `pe` or `pb` is still missing, fill those two fields, plus `bookValue` and `sector_pe_median` when present, from the existing Tickertape public fundamentals reader. Do not require a Tickertape MCP session.

Lake-only rows today omit P/E and P/B. Overlay is required; otherwise every lake-covered name would hit the valuation cap.

### Yahoo mapping

Keep the current quoteSummary modules and add `incomeStatementHistory`, `balanceSheetHistory`, and `cashflowStatementHistory`.

Map these extra keys onto the fundamentals object when the raw fields exist:

- `pe` from `trailingPE`, else `forwardPE`, reading `summaryDetail`, `defaultKeyStatistics`, and `financialData`
- `pb` from `priceToBook`, reading `defaultKeyStatistics` and `summaryDetail`
- `bookValue`
- `peg` from `pegRatio`
- `ev_ebitda` from `enterpriseToEbitda`
- `eps_ttm` from `trailingEps`
- `roa_pct` from `returnOnAssets`
- `current_ratio` from `currentRatio`
- `quick_ratio` from `quickRatio`
- `operating_cashflow` and `free_cashflow`
- `earnings_yoy_pct` from `earningsGrowth`
- `profit_margin_pct` from `profitMargins`
- `interest_coverage` = EBIT / interest expense from the latest annual income statement, when interest expense is non-zero
- `cfo_to_pat` = operating cash flow / net income, when net income is non-zero
- `other_income` and `profit_before_tax` / `net_income` from the latest annual income statement
- `working_capital_days` and `working_capital_days_prior` from the latest two annual balance sheets and matching revenue
- `loss_years_5y` from available annual net-income history, counting years with net income `< 0`
- `contingent_liabilities` and `net_worth` only when those numeric fields are present
- `capitalized_interest_flag` only when a numeric or boolean field is present
- `promoter_pledge_pct` and `promoter_holding_change_1y` only when present

Yahoo often omits contingent liabilities, capitalized interest, pledge, and one-year promoter change for Indian stocks. Those sub-scores are skipped when absent. The ranking does not invent them and does not parse prose cons from an analysis article.

`isFinancial` is derived from sector on the merged object.

### Tickertape

The existing Tickertape fundamentals reader already returns `pe`, `pb`, `bookValue`, and industry P/E. Use it only as the fallback in the merge order above. `interest_coverage` on that reader stays unused in this change.

## Screen

Stock Plan health cards gain the five new checks when they have data, and still show a missing-data card when a new check has `hasData: false`, matching recent growth and profitability today.

The Overall rating number, label, and bar use the new score. Verdict rules stay: good when score `>= 64` and price is above the 1-year average and CAGR `>= 8`; caution when score `< 45` or the downtrend-and-weak-growth rule fires; otherwise mixed.

Gyanwire Recommendations keeps its button, table, copy, Open Plan behaviour, and `> 70` / top-10 rules. The integers in that table are the new Overall rating.

Find Strong Stocks copy does not need a new control. The existing sentence that these companies have a Gyanwire Overall rating above 70 remains true.

## Architecture

Keep scoring in `client/src/utils/deepAnalysisPlan.js` and `StockPlanRating.java`. Extract the new check builders next to the current health checks so Stock Plan and `overallRatingFromStock` cannot drift.

Yahoo mapping stays in `YahooChartService`. Fundamentals merge stays on the `analyze10YStock` path in `MarketAnalyticsService`.

If a Spring bean constructor changes, keep exactly one constructor and update the Spring context smoke test in the same change.

No Flyway migration, no new environment variable, and no LLM call. Expanding the lake parquet schema is out of scope; Yahoo overlay supplies the new keys at read time.

## Error handling

- Yahoo or Tickertape fundamentals failure: keep whatever merged fields exist. Missing checks are skipped. If valuation cannot be scored, the cap at 70 applies.
- A single recommendations symbol that cannot be analyzed is still skipped. The rest of the list still returns.
- Unsigned recommendations stay 401.
- Statement modules that return empty histories skip the derived checks. They do not fail the stock payload.

## Testing

JavaScript and Java fixtures, scored by both helpers, must include:

- A strong, fairly valued non-financial whose rating stays above 70
- An ICICI-like financial with P/B 3.02, ROE that makes justified P/B well below 3, and weak earnings-quality or balance-sheet extras, whose rating is 70 or below
- A trend-strong name with missing valuation, whose rating is capped at 70
- A name whose valuation score is below 45, whose rating is capped at 70
- A name that is both expensive and low earnings quality, whose rating is capped at 70
- A price-only name with filings missing, ineligible for recommendations because of the valuation cap
- A financial versus non-financial pair proving working-capital days, current ratio, and quick ratio apply only to non-financials, while interest coverage scores for either when the figure exists
- Existing fixtures updated to the new weights, still matching Java to JavaScript

Also:

- Yahoo mapping tests for the new keys, including derived interest coverage and working-capital days
- Fundamentals merge test: a lake row without P/B receives Yahoo P/B
- Recommendations still filter `> 70`, sort, and cap at 10, using the new score
- Spring context smoke test if a bean constructor changes
- Client tests: Stock Plan renders the new check cards; `overallRatingFromStock` matches `buildDeepAnalysisPlan`
- Playwright on Kite and Tickertape Deep Analysis: Stock Plan shows the new checks for a loaded stock; Gyanwire Recommendations still shows at most 10 rows above 70; Open Plan rating matches the table

Live check after implementation: ICICI Bank’s Overall rating is 70 or below when P/B and the available cons can be scored. A quality compounder with fair valuation can still appear in Recommendations.

## Out of scope

- Personalizing the ranking by holdings, cash, tax, or risk style
- Putting market mood into the Overall rating
- Replacing Top Ranked Stocks Right Now
- Changing the three fundamental presets
- Showing more than 10 recommendations
- Adding a new data vendor
- Parsing Tickertape or news prose into numeric cons
- Requiring a Tickertape or Kite session to compute the ranking
