# Deep Analysis | From stock reports to portfolio decisions

Review of the [Kite page](http://localhost:5180/share-market/kite/deep-analysis) on 26 December 2026. This is a product and engineering plan. Examples describe what the app displayed during inspection. They are neither current quotes nor recommendations to trade.

## 1. What the first screen should answer

Open on **Portfolio actions** when holdings are connected. Keep **Research a stock** available at the top, including without a portfolio. Put discovery, market context and strategy experiments under **Research tools**. Move consent and deletion to account settings with a link here.

The central problem is that several parts of the page decide independently. A score, target, weight, ladder and instruction can all be internally consistent and still point in different directions. Have one decision per instrument, portfolio snapshot, horizon and policy version. Every screen reads it.

**Portfolio first screen**

1. Show the time of the holdings snapshot, price session, cash status, missing sources and count assessed. Separate unassessed from unchanged. For the reviewed snapshot all 42 symbols had prices, only 28 had targets by the existing definition. Those are different kinds of coverage.
2. Show changes since the last successful review. Prioritize invalid data and urgent business events, then concentration, then opportunities. An unresolved data issue in one company must not hide a valid warning in another.
3. Show one row per holding with current weight, policy limit, what changed, action, reason, next event or condition and optional rupee impact. Group unchanged holdings behind a count. Let users filter by sector, urgency, action, stale data and ownership. Include funds and unsupported instruments in exposure totals with explicit assessment status.
4. Show a single deployable budget and the effect of proposed changes on cash, sector exposure and downside. Reserve cash before proposing additions. Allow a preview without placing orders.
5. Make each row open the same plan returned by search. Save the evidence and policy version when a user records a decision. Recheck on results, corporate actions, price crossing, material filing, changed holdings or expired evidence. Allow dismiss, snooze and record reason.

**Stock first screen**

> Research incomplete · No new position suggested  
> The latest analyst reference is too old. The price trend is weak.  
> What could improve the case? Confirm the next results and recompute valuation from current business data.  
> What would weaken it? Further margin deterioration or rising debt without better cash generation.  
> Next step · See missing evidence or set a results reminder.

This is illustrative copy for an industrial company. Replace generic triggers with a dated metric, comparison period, threshold and source when available. Never invent a catalyst or date to fill the card.

## 2. Findings that change the answer

| Observed behavior | Why it matters | Required change |
|---|---|---|
| After searching RELIANCE and switching via a top holding, the settled label read “HDFCBANK · Reliance Industries Limited”. | A user can research the wrong company. The label defect was confirmed. A wrong underlying price was not established. | Select symbol, exchange, ISIN and name atomically. Clear old details immediately. Discard late results, including peers, brief, memo and tax lots. |
| HDFCBANK showed “Good · Not enough data”, 7/16 applicable and 7/17 total. Finance had 2/8 and value 0/1. | The coverage rule hides the score while its internal value can still determine the verdict. | Apply coverage and critical business checks before any company verdict. Allow a separate price-trend observation. |
| HDFCBANK showed ₹861.20 on the card and ₹859.80 in trend text. The prominent hold instruction required ₹884.55–973. The ladder offered an immediate starter. | The current quote fell in the displayed add interval, outside the stated hold interval. Holding can still be justified by policy, but the reason must be explicit. | Label quote versus last adjusted close. Derive current state once. Show a blocked add as blocked everywhere. |
| CAMS showed ₹721 and suggested buying on a pullback to ₹730–799.09. | Reaching the lower boundary from ₹721 requires a rise. | Create a below-range state. Explain whether recovery, revised valuation or new results are required. |
| RELIANCE showed +31.9% from a 12 March target marked stale, “If selling continues −0.0%”, no add zone, “Do not add now”, a tiny tracker and a later add above ₹1,338.24. | A stale target survives in another panel. An analyst low above spot cannot bound losses. The later steps bypass the block. | Demote stale references to history. Delete the selling-pressure forecast. Suppress all purchase steps when blocked. Show exactly what evidence would reopen the decision. |
| Portfolio headline +23.77% covered 77.63% by value. The other 22.37% was held flat. | The headline combines analyst targets with an implicit zero-return assumption. Coverage can include stale targets. | Replace with a covered-sleeve comparison and separate unknown weight. Show a flat-remainder scenario only when explicitly selected. |
| With personal values hidden, the tax table still showed quantities. The holding strip exposed average cost and gain percentage. | Price multiplied by quantity can reveal a position. | Use one masking policy throughout, including accessible labels, tooltips, summaries and exports. Define whether percentages are hidden separately. |
| Market breadth was 9 up and 7 down. The leaderboard included SMALLBASE. DIXON figures matched hard-coded sample data across sales, growth, ROE, leverage, margin and promoter share. | Strong evidence of sample data in discovery. The active origin of each dataset was not independently established. | Require dataset provenance before displaying real-market claims. Quarantine demo rows and derived aggregates. Do not infer that every individual stock quote is synthetic. |
| The default historical test displayed +3.6% annualized and −35.7% drawdown. The server loads current fundamental pillars once and passes them through the historical loop. | Later information can influence earlier decisions. The test also evaluates a different rule set from the stock plan. | Mark results experimental. Use publication-time data or explicitly price-only tests. Replay the actual decision policy before claiming validation. |

**Reproduction with no account data.** Called the existing JavaScript functions with price ₹100, median ₹130, mean ₹125, low ₹101, high ₹150, RSI 29, target date 12 March and evaluation date 26 December 2026. Zones marked the target stale. Stock forecast returned +30.0% and −0.0%. Two equal ₹1,000 positions with only the first covered returned ₹2,300 and +15%. Retain this as a regression fixture. The corrected result has no eligible target and no numeric forecast.

## 3. Section-by-section decisions

### Entry, portfolio and search

| Element | Decision | Value and detail |
|---|---|---|
| Kite status, Refresh, Refresh prices | Keep and clarify | The page said synced 32 hours ago while calling a price live. Distinguish broker sync, last exchange session, adjusted history, filings and targets. Show what each refresh updates, errors and last successful time in IST. Respect holidays. |
| Long introduction and three-step guide | Shorten | Remove promises of exact safe amounts. The guide promises three steps even when two or zero apply. Show one worked example on demand. |
| Portfolio 1Y forecast | Replace | Show coverage by count and weight, excluded names and reasons, date distribution and largest contributors. Label analyst comparisons as scenarios. |
| Top five | Keep as shortcuts | They total about 35.8% by displayed weights. The other 64.2% needs equal screening. Offer largest, changed, needs review and all. |
| Portfolio tab | Rebuild | Currently renders a sector table. Make the holdings queue the default, with total exposure, cash, concentration, downside and action counts that reconcile. |
| Sector performance | Move to discovery | Only one of nine visible size/sector groups had three observations. Show universe, dates, median, sample count and benchmark. Collapse sparse groups. Separate market performance from personal sector weights. |
| Symbol and company search | Keep | Show legal name, exchange, instrument type and owned status before loading. Support aliases, similarly named companies, series changes and delisted symbols. Offer retry on unavailable data. Never assume a failed holdings lookup means unowned. |
| Ownership strip | Merge into decision | Show cost, P&L, weight and sellable quantity under privacy controls. Distinguish held, pending, pledged and sellable. Cost informs taxes and reporting. It does not determine business value. |
| 1/3/5/10 years | Keep for charts | Separate historical lookback from intended holding period. Show actual start/end and incomplete years. Changing a chart must not silently change portfolio policy. |
| Careful, Balanced, Growth | Redesign | Current single-name ceilings are 8/12/16%, while Good starts at 70/64/58 and caution below 50/45/40. Keep company evidence stable. Change permitted exposure and risk budget only. Show user-editable assumptions. |

### Stock plan and every rating family

| Element | Decision | What to show or remove |
|---|---|---|
| Good/Mixed/Caution, action and market mood | Replace | One ownership-aware action, one main reason, confidence in evidence and next review. A favorable business can still be expensive or overweight. Keep market mood secondary. |
| Safe size, today’s action, holdings, rupee amounts | Merge | Show current → proposed weight, binding limit, available cash, lot count and post-action impact. Replace “safe” with “configured limit”. A ceiling creates no minimum required holding. |
| Forecast, analyst card and zones | Merge | Show median, dispersion, revisions, effective date, analyst count and comparison to spot once. Put mean and extremes in details. Consensus is context. Do not count it again as independent valuation evidence. |
| Overall and category scores | Rework | Show applicable, scored, missing and inapplicable counts consistently. Hide raw decimal weights behind methodology. Show effective normalized contributions and the checks that could change the answer. Group repeated unavailable rows. |
| Long-term growth | Keep and relabel | Separate historical share return from business growth. Show comparable annualized total return and rolling periods. Replace the hypothetical five-year example based on a longer CAGR with realized five-year history or label it hypothetical. |
| Recent sales, profit and demand | Expand | Show latest quarter year-on-year, trailing year and multiyear trend. Flag acquisitions, exceptional gains, cyclicality, dilution and order conversion. Explain whether cash flow confirms earnings. |
| Finance and banking | Essential | For banks show NII, loans vs deposits, NIM, cost/income, ROA, gross/net NPA, CET1 and CASA with units and prior periods. Do not substitute generic debt/equity. ROA labelled “From filings” cited YAHOO_LIVE_FUNDAMENTALS. Identify the provider and link the original report when verified. |
| Promoter holdings and pledge | Conditional | Show actual stake change, pledged fraction and dates. Mark professionally managed companies appropriately. Omit generic “supports a buy” from unchanged ownership alone. |
| Trend and buying heat | Secondary | Show price relative to named moving averages, slopes and relative strength. RSI is a timing observation. Remove wording that neutral heat makes purchases comfortable. Avoid counting correlated price inputs repeatedly. |
| Volatility, drawdown and liquidity | Keep | Show actual drawdown dates, recovery time or unrecovered status, current drawdown, traded value, spread and proposed order as a share of volume. Remove promises of easy execution. |
| Reward vs deposit | Demote | Show Sharpe methodology, frequency and dated reference rate. The current 6.5% assumption is not a guaranteed personal alternative. Show benchmark excess return and downside first. |
| Value | Promote | Show own historical valuation range, comparable peers and implied growth. If inputs are missing say which ones. A P/B number alone cannot establish a discount. |
| Standing | Conditional | Require comparable businesses, periods and definitions. Show peer list, exclusions and sample size. Hide the empty 0/0 card. |
| Price map | Keep one compact map | Existing add range runs from analyst low to mean ÷ 1.10. This encodes a chosen hurdle. Show its rationale, below-low, inside, above and missing states. A 52-week low is a review reference, not a guarantee. |
| Staggered plan, hold and exact next steps | Consolidate | Default to a single next step. Optional 30/35/35 staging only for eligible funded plans. Recheck evidence and remaining cash at every trigger. Remove “Never sell 100%” and duplicate advice. |
| Sell below average, profit booking | Rework | Distinguish concentration trim, valuation review and broken thesis. A loss cannot suppress a material risk warning. Show consequences of waiting for break-even. Avoid automatic profit taking solely because price increased. |
| Before order checks | Keep | Separate passed, failed, unknown and inapplicable. “No checks triggered” should never imply missing lots or unverified filings passed. For unowned names suppress personal sale-tax timing. |

### Discovery, AI, strategy tests, tax and privacy

| Element | Decision | What changes |
|---|---|---|
| Fast growth, low debt, founder presets | Keep after provenance fixes | Explain every matched rule, units, reporting period and exclusion. Show the active universe and missing-data count. Exclude incompatible financial firms from industrial debt screens. Founder stake must be visible as a criterion when active. |
| Sales, growth, ROE, debt and merger filters | Improve | Add cash conversion, valuation, liquidity, industry and reporting freshness. Distinguish organic growth from a low base. Preserve filters and sort on return. |
| Gyanwire Recommendations | Rename to candidates | The page filters overall rating above 70 and takes ten. Explain rank order and why each qualifies. Display portfolio overlap, valuation and blocks. Make the selected horizon visible when opening the ten-year plan. |
| Open Plan | Keep | All entry routes must resolve the same identity and policy. Support a side-by-side comparison of two or three candidates against the same benchmark and existing holdings. |
| Market breadth, uptrend, VIX, broad index | Conditional | Name universe, fraction observed, unchanged count, timestamp and source. Suppress broad-market language for a tiny sample. Treat 55/40 breadth and 15/22 fear thresholds as model assumptions to test. |
| Ask AI and suggested prompts | Keep as explanations | Lead with “What changed?”, “Why wait?”, “What would reverse this decision?” and “Which holding adds similar risk?”. Cite each numeric claim. Disclose deterministic fallback. A missing source must produce an unknown. |
| Written memo | Keep on demand | Use the same decision snapshot. Include thesis, countercase, scenario assumptions, next event and source links. Avoid repeating the entire screen. Expire old memos after material changes. |
| Strength leaderboard and signal history | Combine | Separate momentum rank from quality, action and allocation. Explain zero weights. Show dated changes, version and forward outcomes. Move history out of privacy. Avoid “tamper-proof” unless independently substantiated. |
| Strategy selector, starting capital and volatility | Keep in research | Explain both strategies, lookback, warm-up, rebalance dates, cash yield, trade timing and position limits. Label simulated capital. Distinguish strategy performance from the user's own realized returns. |
| Failure stress and result cards | Rebuild | Show unstressed alongside −30/−60/−100% shocks with event, date and exposure. Show actual equity curve, benchmark, turnover, drawdown duration, fees, taxes and ending cash. Distinguish simulated terminal wealth from extrapolated CAGR. |
| Tax table | Keep where relevant | Group unknown holdings into a single tradebook reconciliation task. Match lots after splits, transfers and partial sales. Show available lots, anniversary dates and scenario differences only with complete inputs. Version tax assumptions by date and instrument. Avoid unsupported ETF/REIT estimates. |
| Consent, pause and delete | Separate | Show current state, affected sources, retention, what remains and last successful change. Require explicit confirmation for deletion. Verify encryption, key ownership and retention claims against operations. |

## 4. Decision algorithm to build

### A. Make evidence consistent

Create a versioned snapshot keyed by instrument ID, exchange, as-of time, holdings revision, policy and horizon. Every fact carries value, unit, period end, publication time, retrieval time, origin, source link, adjustment basis and status. Keep live, delayed, last close, cached, sample and missing distinct. A new fetch timestamp must never renew an old analyst opinion.

1. Validate instrument and ownership. Quarantine conflicting ISINs, stale selections, invalid prices, unresolved corporate actions and duplicate lots. Use raw prices for units and normalized history for returns.
2. Reconcile holdings, cash and prices with an exchange calendar. If holdings are unavailable, allow general research and block personalized quantities. If only cash is missing, preserve risk reviews while withholding funded adds.
3. Classify the business independently of available data. Freeze the expected checks for that class. Missing checks remain in the denominator. Exclude genuinely inapplicable checks with a recorded reason.
4. Start with the existing 60% coverage rule as a minimum for testing. Also require critical evidence in each relevant family. A bank with missing asset quality and capital data cannot pass on price history. A price-only instrument can have a trend observation but no company-quality grade.
5. Apply one target policy to every surface. Initially retain at least three analysts and age at most 90 days, reject future dates and invalid values, and test sensitivity. Validate low, median, mean and high for consistency. Allow a valid median comparison without bands if required range fields are absent. Invalidate after material events pending reassessment.
6. Missing targets alone should not permanently block research. A separately validated fundamentals-based valuation can support a candidate. If neither valuation route is credible, show a watch condition and no purchase price.

Use [NSE financial results](https://betanseapi.nseindia.com/companies-listing/corporate-filings-financial-results) to verify reporting periods and dissemination times. Compare dividend-inclusive stock returns with a matching [total return index](https://niftyindices.com/resources/index-concepts/total-return-index). Verify data access rights before automating ingestion.

### B. Surface the strongest credible positive information

Each thesis item needs a fact, comparison, significance, opposing evidence, source and review date. Show up to three strengths and three risks, without filling a quota. Separate observed facts, model assumptions and analyst views.

| Business | Evidence that could strengthen the case | Evidence that would challenge it | Valuation lens |
|---|---|---|---|
| Bank or lender | Deposit growth supports lending, margins stabilize, credit costs improve | Asset quality deteriorates, funding cost rises, capital buffer falls | P/B relative to sustainable ROE and peers |
| Asset servicing | Assets and transactions rise, market share holds, operating leverage improves | Fee compression, mandate loss or client concentration | Earnings and free cash flow under alternative fee yields |
| Industrial or defence | Orders convert to revenue and cash, margins hold | Execution delays, receivables or customer concentration rise | Normalized earnings and cash conversion |
| Insurer | New business value, persistency and solvency improve | Weaker mix, lapse rates or capital strain | Embedded value and new business assumptions |
| Diversified company | Segment earnings and cash generation improve while debt falls | Capital expenditure overruns or weak segment returns | Sum of separately valued segments less net debt |
| ETF or commodity fund | Tracking and liquidity fit the intended exposure | Tracking difference, spread or exposure overlap rises | NAV premium/discount, costs and underlying exposure |

For each scenario show the actual driver, bear/base/bull assumptions, calculation and sensitivity. For an earnings model use normalized forward EPS × justified multiple, plus distributions separately for total return. Avoid double-counting dividends. Show implied growth at today's price. Provide a range only when the inputs support one. Do not treat the analyst high and low as confidence intervals or assign probabilities before calibration.

### C. Resolve actions in order

Keep **business assessment**, **price attractiveness**, **portfolio fit** and **evidence quality** distinct. A single weighted score must not override a failed prerequisite. Preserve concurrent warnings alongside one primary action.

| Condition in priority order | Already owned | New idea | What changes the decision |
|---|---|---|---|
| Identity or price unresolved | Verify data, keep known warnings visible | Verify data | Reconciled snapshot |
| Verified severe thesis failure | Review exit, including full exit where justified | Avoid pending reassessment | Reassess against original thesis and source |
| Confirmed hard concentration breach | Review trim to policy even if rating is unknown | Block incremental exposure | Weight back within limits |
| Critical business evidence missing | Review evidence, pause adds | Research incomplete | Named missing filing or metric arrives |
| Business intact, expensive or uncertain price | Hold or valuation review | Watch | Valuation or price crosses a documented condition |
| Attractive but constrained | Hold, explain constraint | Watch, explain constraint | Cash, exposure, liquidity or event constraint clears |
| Attractive, funded and within policy | Consider adding | Consider opening | Revalidate at execution price and on next event |
| Nothing material changed | Hold, next review date | Watch or pass | Named event or threshold |

A price decline alone does not establish a failed business. Document the original thesis and measurable invalidation conditions before applying exit logic. If no thesis exists, offer a review template. Recompute on a material announcement. Separate a price alert from a decision change. Require a defined persistence rule for noisy price crossings and immediate review for verified critical events.

### D. Size the portfolio once

Define total equity as marked holdings plus eligible cash, net of liabilities, with external contributions explicitly added once. Distinguish withdrawable or settled funds from margin. No personal fallback capital, minimum portfolio floor or assumed cash. Permit a labelled sandbox with user-entered amounts.

- Available cash = max(0, eligible cash − protected reserve − existing commitments). Never count expected sale proceeds as settled.
- Company room = max(0, equity × company cap − current company exposure − pending buys). Compute sector and correlated-group room analogously, aggregating duplicate listings and known fund overlap.
- For a documented adverse scenario, additional risk room in rupees = remaining permitted loss divided by the fractional scenario loss. If the scenario is required and unavailable, withhold sizing. A scenario is not a maximum possible loss.
- Proposed buy = minimum of remaining cash, company room, sector room, group room, risk room, liquidity limit and user budget. Reserve fees and round down to tradable lots. Zero lots means watch. Recompute at each fill and release cancelled reservations.
- For a confirmed breach, round excess value divided by price up to a tradable lot, bounded by sellable units. Display any unresolved excess. Distinguish a soft target from a hard cap. Recalculate after costs.
- Allocate across eligible candidates in a reproducible order using evidence quality, conservative valuation margin and marginal portfolio risk. Show why an alternative lost priority. Avoid optimizing on unvalidated expected returns.

**Worked example using fictional inputs.** Equity ₹10 lakh including cash, company limit 12%, position ₹1.12 lakh. Company room is ₹8,000. With ₹6,000 deployable cash, ₹4,000 sector room, ₹500 price, one-share lots and no other binding restrictions, the maximum before costs is eight shares. If fees must fit inside that same ₹4,000 envelope, reduce to seven when necessary. A second candidate cannot reuse the reserved amount. At ₹1.35 lakh exposure the same limit implies ₹15,000 excess, or 30 shares at ₹500. If only 20 are sellable, show ₹5,000 unresolved.

### E. Assess the entire book

Show top-one, top-five, sector and common-risk exposures. Add contribution to volatility only with sufficient aligned returns and stable covariance estimates. Show a transparent stress alternative for short histories. For each scenario, sum position weight × assumed return and list top contributors and unmodelled weight. Avoid combining overlapping shocks twice. Compare before and after proposed changes. Support “no new cash”, “invest a fixed amount” and “raise cash” as distinct user goals.

For analyst comparisons compute covered return as sum(quantity × eligible target) divided by sum(covered market value) minus one. Display weight covered separately. For unequal coverage do not compare two snapshots without explaining changes in constituents. Show change attributable to price, revised targets, changed holdings and missing sources.

## 5. Delivery sequence and release criteria

| Priority | Work and code entry points | Done when |
|---|---|---|
| P0.1 Identity and privacy | client/src/pages/tickertape/TickertapeDeepAnalysis.vue, deepAnalysisSearch.js, StockActionPlan.vue. Centralize selection and masking. | Search → holding → screener → back, including delayed responses, never mixes names or data. Hidden values remain masked across six tabs and accessible text. |
| P0.2 Data provenance | HistoricalPriceBackfillService.java, StockScreenerService.java, MarketAnalyticsService.java and dataset catalog. Propagate sample status to all consumers including AI. | Sample records cannot reach personal decisions, real-market rankings, verified claims or headline simulations. Expose source and timestamp for every displayed fact. |
| P0.3 One decision | deepAnalysisPlan.js around 1096, 1763, 1878, 1909, 2364 and 2755, deepAnalysisDecision.js, deepAnalysisStockInput.js and StockActionPlan.vue. Resolve blocks before rendering any copy. | No Good label on suppressed ratings, no blocked buy steps, no implied safe range from unknown quality. Remove ₹5 lakh fallback, ₹50,000 floor and profile cash assumptions from personal sizing. |
| P0.4 One target policy | deepAnalysisZones.js, deepAnalysisAnalyst.js, deepAnalysisStockForecast.js, deepAnalysisForecast.js and usePortfolioForecast. | Same eligibility and exclusion reasons across all views. No stale headline, negative zero, unreachable trigger or unexplained flat remainder. |
| P1 Portfolio queue | Add a batch holdings assessment service and shared snapshot store. Reuse deepAnalysisHoldings.js and existing lot logic. Load cached assessments first, then update changed instruments with bounded concurrency. | Every holding appears exactly once, failures isolated, totals reconcile, budget never overspent, search and queue agree. |
| P1 Stock research | deepAnalysisBusinessType.js, deepAnalysisMetricScore.js, deepAnalysisScoreWeights.js, deepAnalysisStanding.js and filing adapters. Start with banks, asset services, industrials, insurers and funds. | Each supported type has required fields, comparable peers, evidence dates, thesis, countercase, valuation assumptions and a next check. Unsupported types remain explicit. |
| P2 Validation | BacktestEngineService.java around 156, 422, 500 and 684. Replay the shared policy with point-in-time facts. Keep strategy experiments separate. | No future information, current-universe bias or silent sample substitution. Publish reproducible results with version and limitations. |
| P3 Explanations and follow-up | QuantRagService.java, DeepAnalysisMemoService.java, signal history and opt-in reminders. | Every number resolves to a snapshot fact. AI cannot override actions. Show changes since last review and suppress duplicate notifications. |

### Verification checklist

- Unit tests for target age 89/90/91 days, future and undated data, two versus three analysts, missing mean or median, outliers, nonpositive values, split adjustments and target low above spot.
- Test below low, exactly low, ceiling, mean, high and above high. Define inclusive boundaries once. Check rising versus falling trigger language and decimals at actual tick size.
- Test missing coverage just below and at 60%, critical data gaps even at high coverage, price-only records and inapplicable metrics. A changed risk preference cannot rewrite historical facts.
- Test owned, unowned and unknown ownership, zero cash, missing cash, portfolios below ₹50,000, multiple orders competing for one budget, pending fills, pledged units, zero sellable lots and sale below cost.
- Browser regressions for the three observed stock cases using synthetic fixtures. Include company-name search, ambiguous names, fast switching, failed loads, source outages, stale data, keyboard navigation, mobile and hidden values. Extend existing e2e/deep-analysis-*.spec.js and client utility tests.
- Replay walk-forward periods with actual publication dates, historical constituents including delistings, dividends, corporate actions, trading costs, slippage and next-session fills. Compare with buy-and-hold, no-change portfolio and matched total-return benchmark. Report turnover, drawdown, recovery time, downside, rolling excess returns and sample sizes. Show periods when the rule underperformed.
- Track contradiction rate, identity mismatches, data leakage, stale actionable targets and budget violations with a release target of zero. Also monitor unknown coverage by portfolio weight, decision reversals, alert usefulness and time to identify the next step. Do not optimize for trade count.
- Run in observation mode before enabling personalized action labels. Record all outcomes including waits, failed candidates and ignored alerts. If the policy adds no measurable benefit over simpler baselines after costs, retain the research and risk tools and withhold predictive claims.

## 6. Scope and limits

Reviewed the authenticated page, all six primary analysis tabs, guide, holding switches, search, ladder and a default historical test. Inspected client logic and relevant server paths and ran a synthetic JavaScript reproduction. No orders, account changes, data deletion or broker refresh were performed. Individual paid or generated AI answers, every preset and risk combination, backend deployment lineage, tax correctness and actual future returns were not independently verified. This audit does not rank individual holdings for trading. The proposed gates and scenario assumptions require validation before deployment.
