# Deep Analysis per-stock 1-year forecast

A signed-in person on Deep Analysis sees a 1-year forecast for the stock currently on Stock Plan. The rise percentage always shows when a forecast can be built. A fall percentage shows only when that stock is under heavy selling pressure.

This applies to Kite Deep Analysis at `/share-market/kite/deep-analysis` and Tickertape Deep Analysis at `/share-market/mcp/deep-analysis`. Both routes render the same page. The forecast applies to a top-5 holding and to any searched NSE/BSE name.

## Why this is missing today

The page header already shows a **Portfolio 1Y forecast** for the whole book. That figure is a weighted blend of published median targets. It does not give a rise or fall percentage for the stock currently open.

Stock Plan already loads published analyst targets and the same health checks that feed the Overall rating. Those two inputs are not combined into a per-stock forecast.

## What the person sees

On **Stock Plan & Next Steps**, after the verdict hero and before **Analyst targets for {SYMBOL}**, a card titled **1-year forecast for {SYMBOL}** shows:

- Always, when the rise forecast is ready: `1-year forecast: +11.2%` (one decimal, signed). If the blended target is below today’s price, the figure is negative, for example `1-year forecast: −3.4%`.
- Only when heavy selling pressure is on: `If selling continues: −8.4%`.
- One note: `Starts from published analyst 1-year targets, then adjusts slightly using this stock’s growth and ranking checks. Informational only. Not investment advice.`

Heavy selling pressure means buying heat (`rsi14`) is below 30, the same rule Stock Plan already uses for the **Heavy selling pressure** timing label. Buying heat of 30 or higher, or missing buying heat, hides the fall line.

Share-price percentages stay visible when **Hide values** is on, matching today’s share price.

The header portfolio forecast stays unchanged. The top-5 holding pills stay unchanged.

## Rise forecast

Today’s price is the same price Stock Plan already uses: `planSharePrice`.

The analyst anchor is the published median target when that number is greater than 0. If no median exists, the anchor is the published mean target when that number is greater than 0.

If today’s price is missing or not above 0, or neither median nor mean exists, the rise forecast is unavailable.

Analyst rise percent:

`(analystAnchor / price - 1) * 100`

### Growth and ranking blend

Build one blend score from the current Stock Plan:

- `growth` score, when that check has data
- `recentGrowth` score, when that check has data
- `profitability` score, when that check has data
- `overallRating.score`

Skip a missing check. The blend is the rounded average of the scores that remain. If every input is missing, the blend is 50, which means no nudge.

These checks already change when the history-window or taste filter changes. The forecast uses the checks on the plan currently shown.

### Nudge and caps

```
tiltPoints = clamp(((blend - 50) / 50) * 4, -4, 4)
rawRisePct = analystRisePct + tiltPoints
rawPrice = price * (1 + rawRisePct / 100)
forecastPrice = clamp(rawPrice, analystAnchor * 0.96, analystAnchor * 1.04)
risePct = (forecastPrice / price - 1) * 100
```

A blend of 50 leaves the analyst rise unchanged. A stronger blend can add up to 4 percentage points. A weaker blend can subtract up to 4 percentage points. After that, the forecast price stays within 4% of the analyst anchor.

Example: price ₹1,000, median ₹1,100, analyst rise +10%. A strong ranking may lift the shown rise into roughly +12% to +14%. It does not jump to +25%.

## Fall forecast

The fall line is computed only when `rsi14 < 30`.

The fall anchor is the published analyst low when that number is greater than 0. If selling pressure is on and no low was published, the rise line still shows and the card adds: `Selling pressure is on, but a fall forecast is unavailable because the analyst low target was not published.`

If the published low is already at or above today’s price, the fall figure is `0.0%`.

Otherwise:

```
analystFallPct = ((price - analystLow) / price) * 100
safetyScore = safety check score when that check has data, otherwise 50
fallTilt = clamp(((50 - safetyScore) / 50) * 4, -4, 4)
rawFallPct = max(0, analystFallPct + fallTilt)
rawFallPrice = price * (1 - rawFallPct / 100)
forecastFallPrice = clamp(rawFallPrice, analystLow * 0.96, analystLow * 1.04)
forecastFallPrice = min(forecastFallPrice, price)
fallPct = ((price - forecastFallPrice) / price) * 100
```

A calmer safety score shrinks the fall by up to 4 percentage points. A jumpier safety score widens it by up to 4 percentage points. The fall price stays within 4% of the analyst low and never sits above today’s price.

The shown fall line uses a minus sign and one decimal: `If selling continues: −8.4%`.

## Loading, errors, and stale data

- Brief still loading: `Reading the 1-year forecast for {SYMBOL}…`
- Brief request failed: show the error text. Do not invent percentages.
- No median or mean target: `A 1-year forecast is unavailable for {SYMBOL} because analyst targets were not published.`
- Today’s price missing: `A 1-year forecast is unavailable for {SYMBOL} because today’s share price is missing.`
- A brief whose symbol does not match the open stock is ignored, matching the analyst-target card.
- Switching symbols drops the stale brief the same way `useHoldingBrief` already drops outdated responses.

The rest of Stock Plan still renders when the forecast is unavailable.

## Architecture

No new API, Flyway migration, environment variable, vendor, or LLM call.

- `TickertapeDeepAnalysis.vue` already loads the plan and the holding brief for `selectedSymbol`. It builds a forecast view model from the plan, the brief, today’s price, buying heat, loading, and error. The page does not call `fetchHoldingBrief` itself.
- A pure helper in `client/src/utils/` owns the blend, nudge, caps, rise percent, fall percent, and status copy.
- A presentational card renders that view model. It does not fetch.
- `StockActionPlan.vue` receives the view model and renders the card after the verdict hero and before `AnalystTargetsCard`.

Components still go through composables, then services. The existing `useHoldingBrief` path stays the brief loader.

## Testing

- Unit tests for the helper:
  - Strong blend nudges the rise up, stays within 4 percentage points of the analyst rise, and keeps the forecast price within 4% of the analyst anchor
  - Weak blend nudges the rise down with the same caps
  - Blend 50 leaves the analyst rise unchanged, aside from the 4% price clamp
  - Missing median and mean is unavailable
  - Missing price is unavailable
  - Fall percent appears only when `rsi14 < 30`
  - Missing analyst low, with selling pressure on, keeps the rise and marks the fall unavailable
  - Published low at or above today’s price yields a 0.0% fall
  - A brief for another symbol is ignored
- A card or page-level test for the rise line, the selling-pressure fall line, the loading copy, and the unavailable copy
- Playwright: signed-in Kite Deep Analysis shows the forecast for the selected holding and for a searched symbol. The fall line appears only in a heavy-selling fixture. Mock the brief. Check desktop and a 390-wide mobile viewport. Page width still uses `--page`.

## Out of scope

- Changing the Overall rating formula
- Changing the header **Portfolio 1Y forecast**
- Changing analyst buy, hold, and sell ranges
- Showing the forecast on the top-5 holding pills
- A new analyst vendor or a model-written forecast
