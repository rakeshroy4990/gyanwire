# Deep Analysis code map

Page: `/share-market/kite/deep-analysis`  
Route name: `kite-deep-analysis` (`client/src/router/index.js` 76). Same page also serves `/share-market/mcp/deep-analysis`.

This map records the code as it exists on disk for Task 0. No application logic was changed. Identifiers named in later tasks (`userCap`, `safeLowerBound`, `reviewFloor`, `keepQuantity`, `StockInput`) are **not found** in the current code. Live names are listed where they exist.

Working tree at map time includes uncommitted edits in `StockActionPlan.vue`, `AnalystTargetsCard.vue`, `deepAnalysisPlan.js`, `deepAnalysisAnalyst.js`, and related tests. Line numbers below match those files as read for this map.

---

## Data path

```
Kite MCP → /api/integrations/kite/data → kiteAccount (client/src/utils/kiteView.js)
  → useShareMarket.model.holdings
  → summarizePortfolioHoldings / rankTopHoldings (deepAnalysisHoldings.js)

GET /api/analytics/stocks/{symbol}/10y?years=  (QuantAnalyticsController.java 154)
  → MarketAnalyticsService.analyze10YStock
  → stock10Y on the page
  → buildDeepAnalysisPlan (deepAnalysisPlan.js 1509)

POST /api/integrations/tickertape/brief  (TickertapeMcpController.java 74)
  → useHoldingBrief / usePortfolioForecast
  → analystTargetView, stockForecastView, portfolioForecast

GET /api/analytics/tax-lots  (QuantAnalyticsController.java 240)
  → TaxLotDiagnosticService.inspectUserLots
```

Page wiring: `client/src/pages/tickertape/TickertapeDeepAnalysis.vue`

| Input | Page lines | Source |
|---|---|---|
| Holdings and cash | 143–157 | Kite (this route) via `useShareMarket` |
| Plan | 174–187 | `buildDeepAnalysisPlan` |
| Analyst card view | 194–200 | `analystTargetView` |
| Stock 1Y forecast view | 202–210 | `stockForecastView` |
| Portfolio total fallback | 146–148 | holdings total, else **₹5,00,000** |
| Default symbol | 79, 131 | `'RELIANCE'` |

Components do not call APIs. The page calls composables only.

---

## Section → component → function → data source → data date

### Page chrome

| Section | Component / lines | Function | Data source | Data date shown |
|---|---|---|---|---|
| Title and subtitle | `TickertapeDeepAnalysis.vue` 478–486 | `marketProfile` | Route name | none |
| Portfolio 1Y forecast | page 488–512 | `portfolioForecast` (`deepAnalysisForecast.js` 21–48) | Holding brief median or mean, Kite qty and value | none on the header |
| Sign-in empty state | page 515–521 | `useAuth` | Auth cookie | none |
| How-to guide | `DeepAnalysisGuide.vue` 9–58, page 524 | toggle only | static copy | none |
| Top 5 holdings + search | page 527–643 | `rankTopHoldings` 54–90, `resolveDeepAnalysisSearch` | Kite holdings, `/api/analytics/symbols` | Kite `savedAt` lives in `useKiteMcp.js` 164; not printed on this bar |
| Portfolio match bar | page 610–642 | `matchPortfolioHolding` | Kite mapped rows | none |
| Workspace tabs | page 135–141, 646–659 | `onTabSelect` | local state | none |

### Tab: Stock Plan & Next Steps (default)

Plan object is `buildDeepAnalysisPlan`. UI is `StockActionPlan.vue`, mounted at page 677–696.

| Section | Component / lines | Function | Data source | Data date |
|---|---|---|---|---|
| History / risk filters | `StockActionPlan.vue` 123–164 | year buttons 10/5/3/1; `RISK_PROFILES` | local + plan | none |
| Decision hero: verdict, badge, title | 167–221 | `plan.verdict`, `plan.action` | plan engine | `plan.asOfDate` = `stock.end_date` first 10 chars (`deepAnalysisPlan.js` 2429); UI “Updated {date}” line 206 |
| Hero source label | 204–208 | `translateDataSource` 272–285 | `stock.source` | same `end_date` |
| Sample warning | 209–212 | `plan.isSampleData` | `DUCKDB_LAKE` | none |
| Suggested buy/sell/hold amount | 235–259 | `plan.amountRange` | plan engine | none |
| Safe holding size | 261–272 | `plan.position.target*` and `hardCapInr` | risk style + portfolio base | none |
| Current holding | 275–309 | `plan.position` | Kite qty, average, price | none |
| 1-year stock forecast | `StockForecastCard.vue` 15–46; plan 315–318 | `stockForecastView` 90+ | brief + plan checks | none on the card |
| Analyst targets | `AnalystTargetsCard.vue` 32+; plan 320–323 | `analystTargetView` 118–202 | `/api/integrations/tickertape/brief` | brief has no as-of on the card |
| Rating by core area | 325–436 | `plan.ratingSections` from `groupHealthChecksIntoSections` 88–113 | 10y analytics + fundamentals + scoreboard | hero `end_date` only; filing `as_of_date` is not printed |
| Price zones map | 439–519 | `plan.priceZones` | plan + brief overlay | none on the tiles |
| Staggered ladder | 522–663 | `buildStaggeredStrategy` 1236–1503 | plan next steps + zones | none |
| Exact next steps | 666–742 | `plan.nextSteps` | plan engine | none |
| Before you place any order | 745–808 | `plan.guardrails` 2336–2390 | tax lot, size, VIX, ADV | tax uses `holdingDays` from tax lots |
| Sector performance table | 811–911 | `sectorAgg` from `loadStock10Y` 85–89 | `GET /api/analytics/aggregations/sectors` (lake `prices_daily`) | not shown on the table |
| Why this verdict drawer | 913–974 | same `healthChecks` as the rating card | same | same |

### Other tabs (same page, not the default view)

| Section | Lines | Function | Data source | Data date |
|---|---|---|---|---|
| Find Strong Stocks | 700–849 | screener + `fetchGyanwireRecommendations` | analytics APIs | scoreboard as-of requested as `''` → server `LocalDate.now()` |
| Ask AI & Market Mood | 852–1014 | RAG, memo, daily report, scoreboard | analytics APIs | daily report `requestedDate` / `generatedAt` |
| Test a Strategy | 1017–1091 | `executeBacktest`, `computeGrowthProjection` | analytics backtest | backtest window |
| Taxes & Privacy | 1094–1188 | `taxLots`, consent | `GET /api/analytics/tax-lots` | `firstObservedDate` per lot |

No dedicated returns card, company scorecard, or business-type metric table exists on the plan tab. Returns appear inside rating checks (`cagrPct`) and the sector table (`avg_total_return_pct`).

---

## Named calculations (file and line)

### Rating cap

**Live name:** overall score cap after valuation is missing or weak. Not a position-size cap.

| Item | Location |
|---|---|
| Client | `applyRatingCaps` `client/src/utils/deepAnalysisBuyChecks.js` 372–381 |
| Applied by | `scoreHealthAndOverall` `deepAnalysisPlan.js` 968–969 |
| Server twin | `StockPlanBuyChecks.applyCaps` 71–80; `StockPlanRating.score` 151–164 |

Formula: after the weighted overall score is rounded into 1–99, if the valuation check is missing, `hasData` is false, score is null, or score is below 45, cap the overall score at **70**. Otherwise leave it.

Inputs: uncapped overall score, valuation check. Constants: 70 and 45.

This is separate from the position-size comfort cap below.

### User / position size cap

**Live names:** `maxSinglePct`, `hardCapInr`, `targetMaxPct`, `targetValueMaxInr`. Identifier `userCap` is not found.

Comfort cap by risk style (`deepAnalysisPlan.js` 19–47):

| Style | `maxSinglePct` | default cash share |
|---|---|---|
| careful | 8 | 0.08 |
| balanced | 12 | 0.12 |
| growth | 16 | 0.16 |

Hard cap rupees: `hardCapInr = roundRupees(portfolioBaseInr * profile.maxSinglePct / 100)` at **1715**.

Portfolio base: `max(50000, round(totalPortfolioInr or ownedValue*5 or 500000))` at **1682–1685**. The page passes holdings total or **500000** (page 146–148).

Rating-aware safe size (`buildDeepAnalysisPlan` 1698–1714):

- `volFactor` = 0.72 if vol > 35; 0.88 if vol > 26; else 1.05 (1699)
- Good: `targetMinPct` / `targetMaxPct` from `coreMinPct` / `coreMaxPct` × volFactor, clamped to `[2.5, maxSinglePct-2]` and `[targetMin+2, maxSinglePct]`
- Mixed: from `mixedMaxPct`, clamped so max is at most `maxSinglePct * 0.6`
- Caution: min 0; max `clamp(2.0 * volFactor, 0, 2.5)`

Profile constants: careful core 3.5/6 mixedMax 3; balanced 5/9.5 mixedMax 4.5; growth 7/13 mixedMax 6.

Trim currently sizes toward `targetValueMaxInr` (safe size for this rating), not only `hardCapInr` (1824–1854). Over-hard-cap is mentioned in copy (1833–1842) and does not change the share math.

UI: `StockActionPlan.vue` 64–66, 261–272.

### Safe lower bound

**Live name:** `safetyFloorPrice`. Identifier `safeLowerBound` is not found.

First pass: `buildPriceZones` 1163–1167, 1175, 1187.

- If SMA200 (the 1-year average from `resolveOneYearAverage`, 404–415) exists and is below price: `min(sma200 * 0.96, price * 0.88)`
- Else: `price * (1 - max(0.10, stepPct * 2.4))`
- Then clamp toward `[price * 0.72, strongBuyLow * 0.95]`, round, keep at least one tick under the strong-buy low

`stepPct = clamp((avgDailyMovePct or 1.8) * 2.2, 3.0, 7.5) / 100` at 1141.

Rewrite after buy band: `applyProfitBuyZones` 1082–1085. If the floor is not already below the buy-range low, set it one tick under that low.

UI label “Safety alert floor”: `StockActionPlan.vue` 472–475.

### Review floor / review level

**Live names:** `trimReviewPrice` (sell line) and `stretchSellPrice`. Identifiers `reviewFloor` and `reviewLevel` are not found. The plan’s later rule (1-year low, or low since listing) is **not** what this price is today.

Technical first pass: `buildPriceZones` 1156–1161, 1176–1177.

- `trimBase = max(price * (1 + max(0.08, stepPct * 2)), high52w if high52w > price * 1.05 else price * 1.12)`
- `trimReviewPrice = roundPrice(trimBase)`
- `stretchSellPrice = roundPrice(trimReviewPrice * (1 + max(0.08, stepPct * 1.5)))`

Analyst overlay: `applyAnalystSellZones` 1016–1035, helper `analystSellLine` 1005–1014.

- Sell line = `max(mean, median)` when both exist, else whichever exists (`brief.target` is the mean, `brief.median` is the median)
- Stretch = published high if high > sell line; else `sell * 1.08`
- If today’s price is already above stretch, stretch becomes `current * 1.08`

UI: “Profit-booking review” `StockActionPlan.vue` 503–517. Trim waits for this line when price is below it (`sellTriggerPrice` 1230–1234, used at 1826).

### Buy range

Helpers:

- `MIN_BUY_PROFIT_PCT = 10` at 130
- `buyCeilingForMinProfit` 149–153: floor NSE tick of `sellLine / 1.10`
- `profitBuyBand` 159–179
- `applyProfitBuyZones` 1048–1096
- NSE ticks `priceTick` 132–138: ≥5000 → 10; ≥500 → 5; ≥50 → 1; else 0.5

With a matched brief: published high = `min(mean, median)`; published low = brief low. Buy high = floor-tick of `min(publishedHigh, ceiling)`. Buy low = published low, with live-price pull-down rules in `profitBuyBand`. A matched brief with no published low leaves `buyRangeLow` null (1075–1077).

Without a brief: technical `normalBuyHigh` / `strongBuyLow` from `buildPriceZones` 1143–1155.

If action is buy/add/wait-dip and price is above `buyRangeHigh`, the plan rewrites toward wait-for-range (2248–2262).

Analyst card uses the same `profitBuyBand` (`deepAnalysisAnalyst.js` 49–88). Tests expect the printed buy range strings to match.

UI: `StockActionPlan.vue` 478–491. Static copy: “at least 10% profit to the sell line”.

### Score weights

`OVERALL_RATING_WEIGHTS` `deepAnalysisBuyChecks.js` 3–18:

| Check id | Weight |
|---|---|
| valuation | 0.18 |
| growth, trend, earningsQuality | 0.14 |
| safety, recentGrowth, profitability, financialHealth, balanceSheet | 0.10 |
| reward, timing, peerRank | 0.08 |
| orderBook, ownership, buyability | 0.06 |

Unknown id default **0.15** (`scoreHealthAndOverall` 963; `groupHealthChecksIntoSections` 98).

Overall score: skip `hasData === false` or null score; `round(weightedSum / weightTotal)` clamped 1–99; then rating cap (`deepAnalysisPlan.js` 958–969).

Area scores: same weighted mean inside each `RATING_SECTION_DEFS` group (73–79, 88–113). UI shows `N/100` (`StockActionPlan.vue` 325–436). Section bands 68 / 45 are duplicated in the Vue file (`sectionBand` 113–117) and in `toneFor` / `toneForSectionScore`.

Weights are not shown in the UI.

---

## Other engines the later tasks will replace or constrain

### Current price

- Plan: broker holding price if > 0, else history close (`deepAnalysisPlan.js` 1540)
- If broker vs history close differ by more than 10%, SMAs and 52-week high/low are scaled (1543–1565)
- Rating prefers history close unless that split scale is needed (1568–1575)
- Analyst card and stock forecast use `planSharePrice` (`deepAnalysisAnalyst.js` 107–112)
- Match bar uses `activeHolding.price` from holdings
- Portfolio forecast uses holdings value / quantity

### Kite quantity

`kiteQuantity` `kiteView.js` 150–160: settled `quantity` + `t1_quantity` + pledged `collateral_quantity` + `mtf.quantity`. Comment: “Kite web quantity: settled + T+1 + pledged + MTF.”

`accountHolding` 22–38 maps that combined quantity. The plan never sees settled, T1, pledged, or MTF as separate fields. Sellable quantity is not distinguished from held quantity.

Average price: `average_price` (`holdingRows` 131–148), then `holdingAveragePrice` (`deepAnalysisHoldings.js` 39–48).

### Sell counts (three surfaces)

1. Hero: `amountRange.min/maxShares` at `amountRange.sharePrice` (`StockActionPlan.vue` 249–256)
2. Next steps: `sharesRange` at each step’s trigger (`deepAnalysisPlan.js` 1206–1210)
3. Ladder: restages next-step shares, then re-splits 15/20/15 or caution 40/35 (`buildStaggeredStrategy` 1258–1366)

Caution sell: 40–75% of owned value (1739–1741). Trim: band from owned value down to `[targetValueMin, targetValueMax]` (`trimBandAmounts` 1222+), split 50/50 (1832). First trigger `sellTriggerPrice`; second half counted at stretch (1853, 1874). Hold optional trim: projected excess at the sell line (1980–1987).

Keep: `coreShares = totalShares - bookedShares` (1373). Core floor 50% or caution 25% (1260).

Share helper does not use lot size.

### Buy budgets (three splits)

- Next steps / hero: 40/35/25 or overheated 25/40/35 (1902)
- Buy ladder: always 30/35/35 of deploy budget (1437); UI label “Buy Ladder (30/35/35%)” (`StockActionPlan.vue` 563)
- Hold dip-add: separate rupee slice (1971–1979)

### Action text

Action badge, title, and subtitle are built inside `buildDeepAnalysisPlan` from verdict, size, RSI, and average price (example caution 1744–1758; trim 1835–1843; add 1904–1918). Hero prints `plan.action.badge` (`StockActionPlan.vue` 174–176). Analyst card rank (`Buying` / `Hold` / `Selling`) is computed separately in `rankFromPrice` (`deepAnalysisAnalyst.js` 49–62) and can disagree with the plan badge.

Timelines such as “Over next 1–2 months” are hardcoded in next steps (1873, 1958, 2236 and nearby).

### Forecast adjustment

`stockForecastView` / `riseForecast` (`deepAnalysisStockForecast.js` 66–73): analyst rise % plus a tilt of ±4 points from a blend of growth, recent growth, profitability, and overall rating; forecast price clamped to 96–104% of the analyst anchor. Portfolio header forecast uses median/mean with **no** tilt (`deepAnalysisForecast.js` 10–15).

### Returns and Sharpe

`GET /api/analytics/stocks/{symbol}/10y?years=` → `MarketAnalyticsService.analyze10YStock` 86–128. Lookback clamped 1–15 (88). Yahoo fetch is always 3650 days (228).

Parquet path: window `lookbackYears * 365` days (151); CAGR `(last_tr / first_tr) ^ (1 / (trading_days/252)) - 1` (188–189); vol `STDDEV_SAMP(ln returns) * sqrt(252)`; Sharpe `(cagr - 0.065) / vol` (191). Missing first/last total-return close yields CAGR **0.0**, not null (189).

Live Yahoo path: `computeFromRawBars` 375–518. If the year window has fewer than 20 bars, it falls back to **all** fetched bars (390).

SMA50/200/252 and RSI14 on the parquet path are recomputed on up to **15 years** of `raw_close` (`applyFullHistoryAveragesAndRsi` 630–651), independent of the 1/3/5/10 toggle. CAGR, vol, and drawdown still follow the selected window.

Client recent returns: `deriveRecentStats` 417–485 (1m / 3m / 1y session counts). History label: `resolveHistoryWindow` 228–262.

Sharpe on the rating card is labeled “extra-return score” and compared with a 6.5% deposit (`deepAnalysisPlan.js` 590–605). The risk-free rate and period are not printed as a Sharpe label.

No Nifty 50 or sector-index comparison of the same window is on the plan tab.

### Tax and holding period

`TaxLotDiagnosticService.inspectUserLots` 31–65 uses the **earliest captured broker snapshot** per symbol, not a Zerodha tradebook. `holdingDays = today_UTC - capturedDate`. LTCG if `heldDays > 365`.

Client copy: `translateTaxBucket` 344–367. Taxes tab 1094–1130 restates 20% / 12.5% / ₹1.25 lakh. Deep analysis does not compute tax rupees, cess, or surcharge. `client/src/utils/taxRates.js` is not imported by the plan.

### Company metrics and business type

No `getBusinessType()`. Closest switches:

- `isFinancialSector` regex `bank|nbfc|insurance|finance|amc|financial` (`deepAnalysisBuyChecks.js` 56–58)
- `isBank` 60–62
- `skipBalanceSheetLiquidity` 64–66
- Yahoo `sector` / `industry` (`YahooChartService.java` 272–277)

Plan sector display: `stock.sector` unless `'NSE/BSE'`, else `'Indian Stocks'` (2424). Yahoo cache writes sector as `NSE/BSE` in some rows.

Order-book check (`deepAnalysisPlan.js` 811–856) is a proxy from sales growth, operating margin, and TTM sales. It is shown whenever those inputs exist, including for banks. Headline is not a published backlog.

Profitability uses ROE and operating margin (763–808). Financial health uses debt/equity and promoter stake (859–913). If debt is missing and promoter stake is present, debt score is **60** (861–863).

Valuation: financials use P/B with ROE plus P/E; others use P/E, PEG, EV/EBITDA, P/B (`buildValuationCheck` 119–145). Loss-making P/E (`pe <= 0`) scores **18** (`peScore` 76–78), it is not omitted.

Recent growth prints `revenue_yoy_pct` with merger note if `inorganic_ma_flag` (722–747). The period of that YoY figure is not attached to the check.

Fundamentals merge: lake parquet → Yahoo overlay → Tickertape (`MarketAnalyticsService.findFundamentals` 521–564). Lake select includes `as_of_date` (574). Yahoo `as_of_date` is `mostRecentQuarter` or today UTC (279–280). Tickertape info `asOf` is fetch day UTC (`FundamentalsService.java` 264). Plan hero does not print filing period or filing date.

Stale rules in later tasks (company data period end over 200 days; analyst targets over 90 days) are **not** implemented. Yahoo parquet “fresh” is `end_date` not before today−3 days (`YAHOO_PARQUET_FRESH_DAYS` 45, `isFreshEndDate` 587–596). Brief cache: 6 hours (`HoldingBriefService.java` 39).

Missing price or quantity does not block all action advice. Lake source without a broker price returns no plan (1526–1528).

Adjusted prices: parquet CAGR uses `tr_adj_close`; Yahoo live CAGR uses bar `close`. Average price is Kite `average_price` with no bonus/split adjustment.

### Trend check when averages are missing

If trend data is missing, `trendScore` is set to **50** (`deepAnalysisPlan.js` 537–541). The trend check object (656–666) does not set `hasData: false`, so the overall weighted mean can include that 50.

---

## Data sources and date fields

| Source | How it reaches this page | Date fields available |
|---|---|---|
| Kite MCP | `/api/integrations/kite/data` → `kiteAccount` | snapshot `savedAt` (`useKiteMcp.js` 164); mapped holding rows have no as-of |
| Yahoo chart | 10y fetch, 3650 days | bar `date`; output `start_date`, `end_date` |
| Yahoo quoteSummary | fundamentals overlay | `as_of_date` (most recent quarter, else today UTC) |
| Parquet Yahoo cache | DuckDB | `trade_date`, `end_date`; treated fresh if `end_date` ≥ today−3 |
| Parquet lake prices | fallback + sector aggregation | `trade_date`, `end_date` |
| Parquet fundamentals | merge base | `as_of_date` selected, not shown on the plan |
| Tickertape HTTP | PE/PB fallback, statements, pledge | fetch-day `asOf` |
| Holding brief | Tickertape info + Moneycontrol + stockanalysis + news | no target as-of on the card; stories `publishedAt` |
| Tax lots | earliest MCP capture | `firstObservedDate`, `holdingDays` |
| Scoreboard / daily report | plan context | scoreboard `asOfDate`; daily `requestedDate` |

Analytics endpoints used by the page: `/api/analytics/config`, `/symbols`, `/symbols/resolve`, `/stocks/{symbol}/10y`, `/aggregations/sectors`, `/screener`, `/recommendations`, `/reports/daily`, `/signals/scoreboard`, `/backtest/run`, `/rag/query`, `/deep-memo`, `/ledger`, `/tax-lots`, `/privacy/consent`, `/privacy/erase`.

---

## What later tasks should treat as current behaviour

These are observations from the map, not a sweep.

1. Sell counts can differ: hero, next steps, and ladder use different prices and re-splits.
2. Shares sold + kept is not asserted against Kite quantity. Ladder `coreShares` is remaining after booked shares (1373).
3. Buy / add copy can appear from size-room logic; an over-comfort-cap warning is separate from the action badge.
4. Price can differ: plan broker price, history close, match-bar last, forecast value/qty.
5. Buy range can be null (`buyRangeLow/High` 1067–1072). Reversed published low vs high is repaired in `profitBuyBand` (168–172), not left empty.
6. Trim can wait for a sell line while price is already at or above that line (`sellTriggerPrice` uses today’s price when current ≥ trim review).
7. Order book, operating margin, and debt/equity are scored for every sector that has the inputs.
8. Many printed numbers have no period: sales YoY, ROE, margin, analyst figures, Sharpe.
9. Missing valuation caps the headline at 70 rather than blocking the score. Missing debt can still score 60. Missing trend can score 50.
10. CAGR uses whatever bars fall in the requested window; a short window of fewer than 20 Yahoo bars expands to all fetched history (390). SMA/RSI on the parquet path always use up to 15 years.

Task 1 is the holdings sweep. This file is the code baseline only.
