# Largest Holdings playbook

One Largest Holdings panel for every broker. Kite and Tickertape already open the same screen (`TickertapeOverview.vue`, panel `holdings`) through `marketProfile`. A later broker adds a mapper. It does not add a page.

The panel stops being five analyst boxes and a buy band that ends on the median target. Each of the five largest stocks gets a Position Playbook: a call, the reason, and numbered steps. Every step names the action, the share count, the trigger, the window, and what cancels it.

The rules are deterministic. A model may later rephrase a sentence. It never chooses the call, the quantity, or the trigger. A missing input skips that rule and is listed under "Not assessed". A number is never filled in.

Share Market stays a tool. The panel does not place orders. User-facing verbs are "consider" and "review". The standing line, next to every verdict, is: "Informational only. Not investment advice. Rules and thresholds are shown and editable."

## Where the current card goes wrong

`analystRanges` and `tradeStrategies` in `client/src/utils/mcpView.js` build the card from one mean and one median. The buy zone ends at the lower of those two, so it can end on the median with no upside left. The hold band is the gap between them. Sell starts at the top of that gap. The same template is used for a bank and an IT stock. Quantity is a split of the shares already held, not a target weight. The copy calls this a recommendation.

Kite makes it worse. `accountHolding` in `client/src/utils/kiteView.js` sets `name` to `''` and drops `average_price` and `pnl` on the way into the shared account shape. The panel then prints "Name not sent". The strategy text still says "Tickertape did not send a share count" on the Kite page. `TickertapeOverview.vue` calls `fetchHoldingBrief` itself.

## Approach

Three ways to house the rules:

1. **Client pure functions, broker-neutral input.** The screen already holds the snapshot. The math can be unit-tested with Vitest and does not need a new server bean to show a playbook. This matches the file layout below.
2. **Java on the server.** Matches how idea scores are computed, and makes a durable audit log easy. It also puts a second copy of portfolio math behind a new API, and the panel cannot render until that API exists.
3. **Leave the bands in `mcpView.js` and add fields.** Fast, and it keeps the mean-versus-median bug in the only function that decides the band.

Use 1. The server keeps doing what it already does: the holding brief (sector, published targets, ratings, headlines). `HoldingBriefTexts.companyName` is already parsed and is added to that payload so a Kite row can show a name before any instrument dump exists. New fundamentals, estimates, and macro series wait until a provider is chosen. Until then those rules are skipped.

`analystRanges` and `tradeStrategies` leave the holdings panel when the playbook renders. The exports stay until their tests are pointed at the new modules, then the panel stops importing them.

## Normalized book

Every broker is mapped to one object before any rule runs. The engine imports nothing from Vue, Kite, or Tickertape.

```js
PositionBook = {
  brokerId: 'kite' | 'tickertape',
  asOf: string,                 // ISO time of the saved snapshot
  portfolioValue: number,       // sum of holding values that are numbers
  positions: Position[],        // the five largest by value, then any others the caller passes
}

Position = {
  symbol: string,
  name: string,                 // never empty; falls back to symbol
  exchange: string,
  sector: string,
  quantity: number | null,
  averagePrice: number | null,
  price: number | null,
  dayChangePct: number | null,
  value: number | null,
  pnl: number | null,
  pnlPct: number | null,
}
```

Name order: non-empty `holding.name`, then `brief.name`, then the instrument cache, then `symbol`. The words "Name not sent" are not a name.

Value order: a numeric `holding.value`, else `quantity * price`. Weight uses `portfolioValue` across the whole book, not only the top five. A holding with no value stays out of the top five, as `topHoldings` already does.

Kite mapping changes `accountHolding` so `average`, `pnl`, `exchange`, and `dayChangePct` survive. `average_price` is the average. `last_price` is the price. `pnl / (quantity * average_price)` is `pnlPct` when both parts exist. Tickertape mapping keeps `asHolding` and fills `averagePrice` only when the payload has one. A blank average is `null`, not `0`.

The holding brief is attached beside the position, not merged into it:

```js
Brief = {
  sector, target, low, high, median, consensus, analysts, ratings, stories, name, fetchedAt
}
```

`ratings` stay `{ name, value }`. Stories stay the brief's headline list. Empty strings from the brief become `null` at this boundary so the rules can use one absence check.

Reference data, price history, shareholding, estimates, news tags, and macro are optional bags on the same call. A missing bag skips every rule that reads it.

## What runs with only a snapshot

These rules need the mapped book and nothing else. They ship first, and they are the whole card until a fundamentals provider exists.

- Weight, rupee value, P&L when `pnl` is present, holding-period bucket when a lot date is present.
- Weight above `W_CAP` produces TRIM down to the cap. Share count is `round((weight - cap) * portfolioValue / price)`.
- No price or no quantity: that TRIM step is not assessed, and the call falls through.
- Quality, fair value, trend, flows, scenarios, beta, and days-to-exit are listed under "Not assessed" when their inputs are absent.
- With those absent, ADD cannot match. The fall-through call is HOLD. The step says what would have to arrive before an add is considered (fair value, quality gate, trend).
- Confidence is `low` when most pillars are absent, `medium` when the street brief is present and the methods that use it agree, `high` only when the data-completeness rule in the score section says so.

So a 12% Kite holding with a price and a quantity gets a trim playbook on day one. A holding inside the cap, with no fundamentals, gets Keep, plus an explicit list of what was not assessed. That replaces the mean/median band.

## Rules engine

Files live in `client/src/services/strategy/`. Each file exports pure functions. No file fetches, and no file imports a Vue component. `playbook.js` is the only assembler. The composable calls `buildPlaybook` and nothing else.

Shared thresholds live in `thresholds.js`. Start values:

| Key | Start |
|---|---|
| `W_CAP` | 0.10 |
| `RISK_SHARE_CAP` | 0.20 |
| `MOS_ADD` | 0.15 |
| `MOS_ADD_RED` | 0.05 |
| `SCORE_ADD` | 70 |
| `SCORE_REVIEW` | 50 |
| `SCORE_EXIT` | 40 |
| `RR_MIN` | 2 |
| `STREET_WINDOW_DAYS` | 180 |
| `METHOD_DISAGREE` | 0.35 |
| `ATR_PERIOD` | 14 |
| `STOP_ATR_MULT` | 3 |
| `TRANCHES` | `[0.4, 0.3, 0.3]` |
| `DAYS_TO_EXIT_MAX` | 3 |
| `ADV_PARTICIPATION` | 0.20 |
| `HYSTERESIS_POINTS` | 5 |
| `WEIGHT_BAND` | 0.01 |

`TARGET_VOL` is the median annualized volatility of the positions that have a one-year return series. When fewer than two positions have that series, volatility scaling is not assessed and `risk_adj` is `1`.

Presets change three fields only. Conservative: cap `0.08`, add margin `0.20`, tranches `[0.25, 0.25, 0.25, 0.25]`. Balanced: the start values. Aggressive: cap `0.12`, add margin `0.10`, tranches `[0.6, 0.4]`. A custom edit stores the resulting object. The preset name is recorded on the playbook.

### Metrics

`weight = value / portfolioValue`. Both must be finite and `portfolioValue > 0`.

`risk_share_i = w_i * (Σ w)_i / (wᵀ Σ w)`. `Σ = (1 − α) S + α * v̄ * I`, where `S` is the sample covariance of one-year daily simple returns, `v̄` is the average sample variance, `I` is the identity, and `α` starts at `0.2` (a threshold, not a user preset). The backtest slice may replace `α` with an estimated shrinkage intensity. Until then the tests pin `α = 0.2` on a two-name series and assert the risk shares to `1e-6`. A weight of 12% may show a risk share of 16%. Both are shown. `effective_bets = 1 / Σ(risk_share²)` across every position that entered `Σ`. Positions with no return series are left out of `Σ`, and the strip says so.

`ATR14%` is the 14-day average true range divided by price. `σ_annual` is the standard deviation of daily returns times `sqrt(252)`. `beta` is versus Nifty 50 on one-year weekly returns. `maxDD_3y` is the worst peak-to-trough on daily closes over three years, or over the history that exists when it is shorter, and the window length is shown. `days_to_exit = quantity / (0.2 * avg_daily_volume_20d)`. `drawdown_from_52w_high` and `price_vs_200dma` need those series. `relStrength_6m = stock return − Nifty return` over six months.

### Fair value

Three methods. Each returns `{ low, base, high, reliability }` or `null` when its inputs are missing. `null` drops out of the blend. Its name is added to "Not assessed".

1. **Street.** Targets dated inside `STREET_WINDOW_DAYS`. Weight of a target is `max(0, 1 − ageDays / STREET_WINDOW_DAYS)`. Use the weighted median and the weighted P25–P75 band. Drop points outside `1.5 × IQR` of the unweighted sample, then recompute. `dispersion = (P75 − P25) / median`. Reliability is `clamp(1 − dispersion, 0.2, 1)` when at least five targets remain, otherwise `null`. A single target, or the mean alone, is not a street result. The current brief has one low, one mean, and one median, not a list of dated targets. Until a dated target list exists, this method returns `null`. The brief's low, mean, and median are shown in the street section as published figures. They are not the fair-value band.

2. **Multiples.** Non-financials: forward EPS times a 70/30 blend of the stock's own five-year median forward P/E and the sector median forward P/E. The range comes from the stock's own P/E P25–P75. Banks and NBFCs: `justified P/B = (ROE − g) / (CoE − g)` on forward book, with the range from ROE ± 1.5 percentage points and cost of equity ± 0.5 percentage points, checked against the stock's own five-year P/B percentile. Sector comes from the brief. The financial formula is used when the sector matches bank or NBFC. Otherwise the earnings formula is used. No sector and no statement type: this method returns `null`.

3. **Expectations.** Non-financials: the growth rate implied by the price in a simple residual-earnings / reverse-DCF setup, minus a realistic five-year growth rate taken from history and estimates. Banks: residual income, or a dividend discount with `g = ROE × (1 − payout)`. The gap is a signal. It does not invent a price by itself; the method still returns a low, base, and high from the realistic-growth case and the two neighbouring growth rates used in the test fixtures.

Blend: `base = Σ (reliability × base) / Σ reliability`. Default reliabilities before the data adjusts them are `0.3` street, `0.4` multiples, `0.3` expectations. `low` and `high` expand the base by the combined uncertainty, and that uncertainty includes the spread between the methods that returned a number. If those bases differ by more than `METHOD_DISAGREE` (35%), valuation confidence is low and that fact is on the playbook. `margin_of_safety = (base − price) / price`.

### Quality gate

A failed gate caps the call at REVIEW. Cheap and deteriorating does not become ADD. The gate runs only when every input of that gate is present. A missing input skips that gate line and does not count as a pass or a fail.

| Pack | Fail when |
|---|---|
| Banks / NBFC | GNPA rises for three straight quarters; credit cost outside the stock's own five-year min–max; NIM moves more than 15 bp quarter on quarter; CASA down more than 200 bp year on year; CAR below 12%; ROA under 1% |
| IT / services | Constant-currency revenue growth below 0; EBIT margin outside the stock's own five-year P25–P75; attrition up more than 3 percentage points year on year; deal TCV below the prior two-quarter average |
| FMCG / consumer | Volume growth not above 0; gross margin more than 100 bp from the trailing four-quarter average; working-capital days more than 10 days from that same average |
| Other | ROCE below the cost of capital; net debt/EBITDA above 3; interest cover under 3×; operating cash flow / PAT under 0.8; promoter pledge above 10% |

The start floors live next to the thresholds and are editable. Sector match uses the brief sector. No sector: the gate is not assessed.

### Trend, flows, news, scenarios, regime

`trend_state` is one of `uptrend`, `pullback-in-uptrend`, `range`, `downtrend`, from price versus the 50- and 200-day averages, 12-minus-1-month momentum, relative strength versus Nifty and the sector, and ATR-scaled distance from the 52-week high. Trend chooses tranche spacing. It does not set the thesis. `downtrend` blocks ADD.

Flows are the quarter-on-quarter change in promoter, FII, and DII, plus pledge and recent bulk or block deals. The score is signed and lightly weighted. A pledge jump, or FII and DII both selling across the last two quarters, raises a flag on the playbook.

Each headline is tagged `event_type`, `materiality` (0–1), `polarity` (−1 to 1), and `source_tier` (1.0 exchange filing or major outlet, 0.6 mid, 0.3 aggregator or blog). Near-duplicate titles collapse to one when their normalized tokens overlap by 0.8 or more. `news_signal` is the sum of materiality × polarity × tier × `0.5 ^ (ageDays / 14)`. A price-only headline ("gains 3% but profit booking caps rally") gets materiality 0 unless the same headline names results, guidance, a regulatory action, an M&A, a management change, or a rating action. The existing story `kind` on the brief is a hint, not the tag. Tagging is a pure function of the headline text plus a source-tier table. Untagged stories still render in the feed. They do not enter the signal.

Scenarios produce bull, base, and bear prices twelve months out from an earnings range times a multiple range. Starting probabilities are 25/50/25, shifted by the quality result, estimate revisions, and the regime. Outputs are expected return, downside to the bear case, and reward-to-risk. No earnings range: scenarios are not assessed, and ADD's reward-to-risk test cannot pass.

Regime is green, amber, or red from Nifty versus its 200-day average, the India VIX percentile, the 10-year G-sec trend, and 20-day FII flow. Any missing series: regime is not assessed, and the red-regime penalties are not applied. Red raises the add margin by `MOS_ADD_RED`, cuts add tranches in half, and tightens trim triggers.

### Score, size, call

Health score is 0–100. Pillars that were not assessed are omitted and the remaining weights are renormalized. The playbook shows each pillar's points so the score can be read. A score is not shown when every pillar was omitted.

| Pillar | Weight |
|---|---|
| Valuation (margin of safety, expectations gap) | 25 |
| Quality (gate, direction of the pack ratios) | 25 |
| Growth and revisions | 15 |
| Trend and relative strength | 15 |
| Flows and ownership | 10 |
| News and events | 10 |

Target weight:

```
base       = 1 / N_core
risk_adj   = clamp(σ_target / σ_i, 0.6, 1.4)    // 1 when vol is not assessed
conviction = 1                                   // when score is absent
           = 0.5                                 // when the gate failed
           = clamp(0.5 + 0.75 × score / 100, 0.5, 1.25)
conviction *= 0.85                               // when street dispersion is above 0.25
w*         = clamp(base × risk_adj × conviction, 0, w_cap)
```

`N_core` is the count of positions with a value. `w_cap` is `W_CAP`. The settings drawer can mark a symbol as an index heavyweight. A marked name uses `min(0.12, W_CAP + 0.02)` when its idiosyncratic volatility is at or under the book median. Conservative `0.08` becomes `0.10`, balanced `0.10` becomes `0.12`, and aggressive `0.12` stays `0.12`. When volatility is missing the mark is stored, the cap stays `W_CAP`, and the playbook says the heavyweight cap was not applied. Risk share is also capped at `RISK_SHARE_CAP`. Liquidity caps the trade so `days_to_exit` stays at or under `DAYS_TO_EXIT_MAX`. When volume is missing, the liquidity cap is not assessed and ADD does not pass its liquidity test. Fractional Kelly (`0.25 × (p·b − q) / b`) is an upper bound only, and only when scenario probabilities exist. `w*` is then `min(w*, kelly bound)` when that bound exists.

`shares_to_trade = round((w* − weight) × portfolioValue / price)`.

The first matching rule wins:

1. `weight > W_CAP`, or `risk_share > RISK_SHARE_CAP` when risk share exists → TRIM to the binding cap.
2. Quality gate failed, or a thesis-break trigger already true → REVIEW. EXIT when that is true and the close is under the trailing stop and the score is under `SCORE_EXIT`.
3. Price above `FV_high` → TRIM toward `w*`.
4. ADD only when all of these hold: gate passed, score at or above `SCORE_ADD`, margin of safety at or above `MOS_ADD` (plus `MOS_ADD_RED` in a red regime), weight below `w* − WEIGHT_BAND`, reward-to-risk at or above `RR_MIN`, trend is not `downtrend`, days-to-exit is within the cap. Low confidence downgrades ADD to HOLD.
5. Otherwise HOLD, with the next price, date, or data trigger written on the step.

Hysteresis: once a call is stored for that broker and symbol, a new score must move at least `HYSTERESIS_POINTS` before the call changes. The first run has no stored call. A TRIM from rule 1 is not delayed by hysteresis. A cap breach is a risk rule, not a score opinion.

### Ladders

ADD splits the share count by `TRANCHES` (default 40/30/30). Tranche 1 is now when the trend allows it. Tranche 2 is the lower of `price − 1 × ATR` and the nearest support. Tranche 3 is `price − 2 × ATR`, or a date at least 14 days out. A missing ATR uses the date trigger and says the price trigger was not assessed. Later tranches are cancelled when a break trigger fires.

TRIM sells the excess over the cap. The steps scale out at `price + 0.5 × ATR`, at `FV_base`, and at `FV_high`, or on a date when those prices do not exist. The first step can be now, sized so weight moves part of the way to the cap (the 12% to 11% example). The rest waits for strength or for the review date.

The protective level is the highest close of 22 sessions minus `STOP_ATR_MULT × ATR14`. A close through it while the score is under `SCORE_REVIEW` moves the call to REVIEW. It is not an order.

### Playbook

```js
Playbook = {
  symbol, brokerId, asOf,
  call: 'ADD' | 'HOLD' | 'TRIM' | 'REVIEW' | 'EXIT',
  confidence: 'high' | 'medium' | 'low',
  summary: string,              // template, names the winning rule and the figures it used
  steps: [{
    n,
    action: 'BUY' | 'SELL' | 'WAIT' | 'CHECK',
    qty,                        // integer shares, or null when quantity cannot be computed
    approxValue,                // qty * price, or null
    trigger: { type: 'now' | 'price<=' | 'price>=' | 'date' | 'event', value },
    window,                     // plain sentence, e.g. "within 14 days"
    why,
    cancelIf,
    taxNote                     // sells only; null when lots are missing
  }],
  reviewOn,                     // ISO date
  breakTriggers: string[],
  notAssessed: string[],
  pillars: { valuation, quality, growth, trend, flows, news }, // null when omitted
  thresholds,                   // the object used, so the run can be repeated
}
```

A step with `qty: null` is a CHECK or WAIT step. It is never a BUY or SELL. The summary is a template filled with the winning rule's inputs. No model call on this path.

Labels on screen:

| Call | Label |
|---|---|
| ADD | Consider adding |
| HOLD | Keep |
| TRIM | Consider trimming |
| REVIEW | Review |
| EXIT | Consider exiting |

BUY and SELL render as "Consider buying" and "Consider selling".

### Tax

Delivery equity uses STCG under 12 months and LTCG at 12 months and beyond, plus the annual LTCG exemption. The numbers live in `client/src/services/strategy/taxRates.js` as a dated record: rate, exemption in rupees, effective date, and the Income Tax Department URL they were copied from. The functions take that record as an argument. Tests pin the record. They do not encode "whatever the statute is today". Updating the record is a separate change when the official page changes.

Sales are FIFO across lots from the tradebook. No lot dates: every sell step's `taxNote` is "Tax impact not estimated." When a lot will cross 12 months within 90 days, the lens says "Next lot turns long-term in N days." Deep losers can be listed as tax-loss-harvest candidates. The line says a tax professional should be asked about wash-sale practice. The lens does not tell the person to sell.

### Cross-holding sequence

After the five playbooks exist, if two or more are TRIM or ADD, one extra block sequences them. Sells are listed before buys. The rupee proceeds of the trim steps are the funding note on the add steps. Tax notes stay on the sells. This block does not change any playbook's call.

## Screen

The holdings panel of the shared overview is the only surface. Funds, concentration, sectors, and "sectors you can add" stay as they are. The page shell keeps `width: var(--page)`. No new max-width on the leaderboard, the card, or the deep dive.

The panel is, from top to bottom:

1. **Leaderboard.** The five names. Columns: name, weight, risk share, P&L percent, health score, call, confidence, next catalyst. A missing cell is "—" and the row's "Not assessed" list says why. Risk share and score stay "—" until their series exist.
2. **Concentration strip.** Top five as a share of the whole book. Sector overlap when sectors exist. A 5×5 correlation heat when every name in the five has a one-year return series. Otherwise the heat is replaced by "Correlation not assessed."
3. **Stock rail.** Five chips. On a narrow viewport they stick. Activating a chip expands that card and moves focus to its verdict.
4. **Deep dive.** One card per name, collapsed to header and verdict. Expanding opens the sections in this order, and a section with nothing assessed shows its "Not assessed" line instead of an empty chart: header, verdict, playbook, valuation, quality, growth, trend, flows, street, risk, scenarios, tax, headlines, upcoming, thesis.
5. **Cross-holding block** when the sequence rule matches.
6. The disclaimer, visible without expanding a card.

Header fields: name, symbol, sector, last price, day change, quantity, average, value, weight, P&L in rupees and percent, holding-period bucket, 52-week position. Absent fields are omitted, not zeroed.

The street section shows one stacked bar of the published counts, plus min, P25, median, P75, and max when a target distribution exists. Dispersion and the count of targets older than the street window are shown. Five separate stance boxes are not shown. A one-sided published tape (no sell ratings) is labelled as a sell-side skew, not as extra confidence.

Headlines are the brief stories, de-duplicated, with source, kind, and a one-line thesis note when the tagger produced one. The note says what the tag does to the thesis. It does not say to buy or sell.

Thesis tracker: a text field "Why I own this", stored in IndexedDB under `brokerId + symbol`, plus the break triggers from the playbook shown as checks. The user can edit the reason. The user cannot edit the break triggers except by editing thresholds.

Components under `client/src/components/holdings/` render props. They do not import a service. `useHoldingsStrategy` loads the snapshot from `useShareMarket`, asks `tickertape.service` for the brief, reads thresholds and the thesis from IndexedDB, calls `buildPlaybook`, and returns the view model. `TickertapeOverview.vue` stops calling `fetchHoldingBrief`.

Rupee privacy still wraps money through `useRupeePrivacy`. Weights, percents, and share counts stay visible.

Settings are a drawer on this panel: the three presets and the editable thresholds. The drawer shows the values the last playbook used.

## Reference data and history

`client/src/services/referenceData.service.js` is the only reader for fundamentals, estimates, instrument names, and cached history. It is IndexedDB-first, same pattern as `industries.service.js`. A new store bumps `DB_VERSION` in `indexedDb.js` and creates the store in `onupgradeneeded` without deleting the existing stores.

Instrument names: the cache key is `exchange:symbol`. Kite's current tool allowlist is holdings, positions, margins, and mutual funds. There is no instrument dump until a read-only tool is added to that allowlist. Until then the cache is empty and names come from the holding or the brief.

Price history, shareholding, estimates, and macro are not in either broker snapshot. No provider is selected in this design. The service returns `null` for those bags, and the engine skips the matching rules. Choosing a provider is a later spec. That spec names the source, the cache time, and the fields. It does not guess a figure in the client.

News tagging uses the headlines already on the brief. Source tier is a table in `news.js`, seeded with the outlets the brief already searches, and edited in the same file. An unknown source is tier `0.3`.

## Audit log

Each `buildPlaybook` result is stored in IndexedDB: broker, symbol, generated time, call, score, threshold object, and the list of input names that were present or missing. The values of holdings are included because the person already has them on this device. Tokens are not. This log is what hysteresis reads. A server copy of the log is a later spec; this design does not add an endpoint.

## Tests

Vitest, next to the modules, same style as `client/src/utils/__tests__/mcpView.spec.js`.

- Metrics: weight, a known two-asset covariance and risk share, days-to-exit, and a null when price or quantity is missing.
- Street: a 180-day window drops an older target, an outlier beyond 1.5 IQR is dropped, and a lone mean returns null.
- Valuation: methods that disagree by more than 35% mark low confidence; a missing method is left out of the blend.
- Quality: a failing bank gate caps the call at REVIEW; a missing GNPA skips that line.
- Decision, one test per rule, arranged so the earlier rule wins when two could match. Low confidence turns ADD into HOLD. A cap breach ignores hysteresis. A four-point score move does not change a stored call; a five-point move does.
- Playbook snapshots for TRIM, HOLD, REVIEW, and ADD, including a TRIM step with a share count and a HOLD step that is WAIT or CHECK rather than a fake order.
- Tax: FIFO on two lots using the fixture rate record; no lots produces "Tax impact not estimated."
- Kite mapping: `average_price`, `pnl`, and a non-empty name path. The string "Name not sent" does not appear.
- The overview component test, or a source assertion if the suite has no Vue mount, shows the holdings panel does not call `fetchHoldingBrief` and does not render "Start buying".

## Build order

1. Thresholds, the position mapper (Kite fields preserved, name fallback), metrics that need only the snapshot, and the decision rules that can fire from weight and from missing data. Playbook for TRIM and HOLD. Tests.
2. Valuation, quality packs, trend, flows, news signal, scenarios, regime, score, sizing, ladders. Each returns null and a "Not assessed" entry when its bag is absent. Decision tests gain one case per new rule.
3. The holdings panel against fixture playbooks: leaderboard, strip, rail, collapsed card, steps, disclaimer. Then connect `useHoldingsStrategy` to the live snapshot and the brief. Skeletons while the brief loads. The last snapshot stays on screen if the brief fails.
4. Settings drawer and the IndexedDB log, including hysteresis.
5. Tax lens once `taxRates.js` has a dated official source. Cross-holding sequence.
6. A provider spec for history and fundamentals, then the sections that depend on it. The connected person's own panel shows the playbook as soon as steps 1–3 are in. A backtest on five or more years of large- and mid-cap history, against buy-and-hold and equal-weight, including costs and taxes, is required before the same rules are shown for a symbol the person does not hold, or described in the product as a rating. Calibration of pillar weights waits on that out-of-sample result. Until then the weights above stay put.

## Out of scope

Mutual funds. Order placement, GTT, or any write tool on the broker. A second page width. A model that picks the call. Embedding search. A new LLM provider. Guessing a fundamental, a target, or a tax rate. Publishing the playbook as advice, or using the words "start buying" and "start selling".

## Compliance note for launch

Personalised buy and sell instructions can fall under SEBI research-analyst or investment-adviser rules. Before this panel is offered as a public recommendation, a SEBI-registered person or a lawyer reviews the wording. This design keeps the output as a plan from the user's own editable thresholds, with the disclaimer above, the threshold values visible, and confidence visible. That review is a launch check, not a code task in steps 1–4.
