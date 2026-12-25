# Deep Analysis analyst buy, hold, and sell ranges

A signed-in person on Deep Analysis can see published analyst targets for the selected stock, the buying range, the hold range, the selling range, and a rank of **Buying**, **Hold**, or **Selling** from where today’s share price sits in those ranges.

This applies to Kite Deep Analysis at `/share-market/kite/deep-analysis` and Tickertape Deep Analysis at `/share-market/tickertape/deep-analysis`. Both routes render the same page.

## Why this is missing today

The Stock Plan tab already shows a Price Zones Map. Those zones come from price history, the 2.5-month average, the 1-year average, and buying heat. They are not analyst targets.

Published analyst figures already exist on the holding analyst page (`/share-market/kite/holdings/:symbol` and the Tickertape equivalent): consensus, mean target, high, low, median, and analyst count. Deep Analysis does not load that brief.

`analystRanges` in `client/src/utils/mcpView.js` already turns published low, mean, and median into buying, hold, and selling strings. Nothing on Deep Analysis calls it.

## Data

When the selected symbol changes, the page loads the published brief through the existing holding-brief path:

- Composable: `useHoldingBrief`
- Service: `POST /api/integrations/tickertape/brief` with `{ symbols: [SYMBOL] }`
- Server: `HoldingBriefService.lookup` — signed-in session required; Tickertape connect is not required

Fields used from the matching brief row:

| Field | Meaning |
| --- | --- |
| `target` | Mean analyst target |
| `low` | Lowest published target |
| `high` | Highest published target |
| `median` | Median published target |
| `consensus` | Published consensus label, shown only when present |
| `analysts` | Analyst count, shown only when present |

Today’s share price is the same price the stock plan already uses: live broker price when the holding has one, otherwise the latest history close (`plan.position.currentPrice` / `plan.priceZones.currentPrice`).

No new vendor, endpoint, Flyway migration, or LLM call is added.

## Range rules

Reuse `analystRanges({ target, low, median })`. The high target is displayed in the analyst figures. It is not a buy, hold, or sell boundary.

Let `mean` be the mean target and `median` the median target.

- If both mean and median exist and they differ:
  - Buying runs from the published low up to the lower of mean and median. If no low was published: **At or under** that lower figure.
  - Hold is the band between the lower and the higher of mean and median.
  - Selling starts at the higher of mean and median: **₹X and above**.
- If only one of mean or median exists, or they are equal:
  - Buying is **At or under** that figure, or from the published low up to it when a lower low exists.
  - Hold is omitted.
  - Selling is **Above** that figure.

If `analystRanges` returns null, the section shows that analyst ranges are unavailable. It does not invent numbers from the Price Zones Map.

## Rank rules

The rank uses today’s share price against the same numeric boundaries as the ranges. The high target is ignored.

Let `lower` be the lower of mean and median (or the one that exists). Let `upper` be the higher of mean and median when both exist and they differ; otherwise `upper` is absent.

- Price missing or not above 0: no rank. Ranges still show when they can be built.
- `price <= lower`: **Buying**. A price below the published low is still Buying.
- `upper` present and `lower < price <= upper`: **Hold**.
- `upper` present and `price > upper`: **Selling**.
- `upper` absent and `price > lower`: **Selling**.

The rank label on the section is **Buying**, **Hold**, or **Selling**.

## Section on the Stock Plan tab

Place a new card on the Stock Plan tab after the verdict hero and before the Price Zones Map. The Price Zones Map stays unchanged.

The card heading is **Analyst targets for {SYMBOL}**.

When ranges exist, the card shows:

1. Rank pill: Buying, Hold, or Selling, plus today’s share price.
2. Buying range, Hold range (only when the hold band exists), and Selling range.
3. Analyst figures: Low, Mean, Median, High. Omit a figure that was not published. Show consensus and analyst count when present.
4. One line that these ranges come from published analyst targets, and that this is not investment advice.

While the brief is loading, the card says it is reading published analyst targets for that symbol.

If the brief request fails, the card shows the error text and does not invent ranges.

If the brief loads and no mean, low, or median was published, the card says analyst targets were not published for that symbol.

The card is expanded by default, matching the verdict hero. Analyst targets and ranges are share prices, so Hide values does not mask them, matching today’s share price on the plan.

Search, top-5 holdings, and both Kite and Tickertape Deep Analysis all use this same card for the selected symbol.

## Architecture

- `TickertapeDeepAnalysis.vue` loads the brief when `selectedSymbol` changes, through `useHoldingBrief`. The page does not call `fetchHoldingBrief` itself.
- A pure helper builds the view model: ranges, rank, and which figures to show. Rank and range math live in that helper (a thin wrapper around `analystRanges`), not in the Vue template.
- A presentational component renders the card. It receives the view model. It does not fetch.
- `StockActionPlan.vue` receives that view model and renders the card after the verdict hero and before the Price Zones Map. The Price Zones Map stays inside `StockActionPlan.vue`.

Components still go through composables, then services.

## Error handling

- Signed-out visitors never see the card; Deep Analysis already asks them to sign in.
- Brief 401: treat as a failed load; do not invent ranges.
- Brief timeout or provider miss: show unavailable copy. The rest of the stock plan still renders.
- Switching symbols cancels the stale brief the same way `useHoldingBrief` already drops outdated responses.

## Testing

- Unit tests for the rank helper: Buying at and below `lower`, Hold inside the band, Selling above `upper`, Selling above `lower` when there is no hold band, Buying when price is below the published low, no rank when price is missing, unavailable when no targets exist.
- Existing `analystRanges` tests stay green.
- A Vue or page-level test that the Stock Plan tab renders the card heading, the three range labels when data is present, and the unavailable copy when targets are missing.
- Playwright: signed-in Kite Deep Analysis shows **Analyst targets** for the selected symbol after the plan loads. Mock the brief. Do not require a live Tickertape session.

## Out of scope

- Changing Price Zones Map math or copy.
- Changing holding-page analyst notes, house calls, or rating-mix bars.
- Adding median to `/api/stocks/{symbol}/insight`.
- Technical-indicator Buy / Hold / Sell gauges.
- New analyst vendors or scraping beyond the brief already used by the holding page.
