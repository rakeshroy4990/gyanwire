# Deep Analysis filters for history window and investor taste

A signed-in person on Deep Analysis sets two filters, then reads a Stock Plan built with those choices. History window and taste are filters. They are not page sections.

This applies to Kite Deep Analysis at `/share-market/kite/deep-analysis` and Tickertape Deep Analysis at `/share-market/mcp/deep-analysis`. Both routes render the same page.

## Why this is confusing today

**Why We Gave This Verdict (Every Number Explained Simply)** mixes a year dropdown with the health-check cards. **These rupee amounts use your money** mixes budget, cash, and taste. Taste currently changes only rupee size and the single-company cap. The verdict and health scores stay the same for every taste.

## Filter bar

On **Stock Plan & Next Steps**, after a stock plan is shown, a filter bar sits above the plan with two groups.

**Judge this stock using**

Buttons: `10 years`, `5 years`, `3 years`, `1 year`. Default: `10 years`.

Changing the window reloads that stock’s history and rebuilds the plan. Longer history still includes more crashes, so growth and worst-fall scores can change. Today’s price direction, 1-year average, and buying heat stay on recent prices.

**How much of one company feels safe?**

Buttons: `Careful & Steady`, `Balanced`, `Growth-Focused`. Default: `Balanced`.

Under the selected taste, show one line:

- Careful & Steady: `Keep any one company under 8% of your stock budget.`
- Balanced: `Keep any one company under 12% of your stock budget.`
- Growth-Focused: `Keep any one company under 16% of your stock budget.`

Changing taste rebuilds the plan immediately from the history already loaded.

**Refresh prices** stays as a small secondary action on the filter bar. It reloads market prices for the selected year window.

## Removed sections

Remove these Stock Plan sections entirely:

- **These rupee amounts use your money**
- **Why We Gave This Verdict (Every Number Explained Simply)**

Do not show budget or cash inputs anywhere on Deep Analysis. Do not show **Change my amounts**. Do not show a helper that names the budget or cash in use.

## Verdict details

The verdict pill on the Stock Plan hero, for example `Good · 72/100`, gains an **i** button labeled `Why this verdict`.

Opening it shows a drawer titled **Why this verdict** with:

- The overall rating, score bar, and plain-English summary
- Every health-check card: title, score, status, headline number, meaning, and example sentence
- Unscored checks still marked as excluded from the overall rating

The drawer explains the verdict for the years and taste currently selected. Closing it returns to the plan.

## Taste scoring

Raw facts stay the same for every taste: growth rate, price trend, published filings, and today’s price.

Taste changes how strictly those facts are judged.

### Safety score

Balanced keeps today’s scoring: start at 92, subtract for yearly swing above 16% (`× 1.45`) and worst fall beyond 20% (`× 0.85`), then clamp 15–95.

- Careful & Steady: swing threshold 12% (`× 1.8`), worst-fall threshold 15% (`× 1.1`)
- Growth-Focused: swing threshold 22% (`× 1.1`), worst-fall threshold 28% (`× 0.6`)

Safety tone still uses 65 / 42.

### Verdict cutoffs

A stock below both its 2.5-month and 1-year averages, with growth under 7% a year, stays **Be Careful** for every taste.

Balanced keeps today’s cutoffs: **Good** when overall score is at least 64, price is above the 1-year average, and growth is at least 8% a year. **Be Careful** when overall score is below 45, or the weak-trend rule above.

- Careful & Steady: **Good** needs overall score at least 70, the same trend and growth, and a safety score of at least 50. **Be Careful** starts below 50, or the weak-trend rule.
- Growth-Focused: **Good** can start at 58 if trend and growth still hold. **Be Careful** starts below 40, or the weak-trend rule.

If safety cannot be scored, Careful skips the safety-score gate and still uses the score-70 cutoff.

### Position size

Keep the current caps: Careful 8%, Balanced 12%, Growth-Focused 16% of the stock budget. Buy, hold, and trim amounts follow that cap.

Switching taste updates the verdict pill, the **i** drawer, rupee ranges, next steps, and guardrails together.

## Hidden money amounts

Stock budget is the connected portfolio total. If no portfolio is connected, size from ₹5,00,000.

Ready cash on Kite is equity available cash. If cash is unpublished, including Tickertape when it has no cash figure, size cash from the selected taste as a share of the stock budget: Careful 8%, Balanced 12%, Growth-Focused 16%.

If Kite reports cash of ₹0, the buy plan uses ₹0.

Buy, hold, and sell rupee ranges stay on the plan. Hide-values still masks personal rupee figures.

## Recommendations

Gyanwire Recommendations on this page use the selected taste when scoring Overall rating. They still use 10 years of history. Opening a recommended plan still switches the Stock Plan window to 10 years, and keeps the selected taste.

`GET /api/analytics/recommendations` accepts optional `riskStyle` of `careful`, `balanced`, or `growth`. Missing or unknown values use `balanced`. Java `StockPlanRating` uses the same safety scoring as the client.

## Out of scope

- No new LLM call
- No budget or cash editor
- No change to Find Strong Stocks fundamental presets
- No change to the sell-below-average toggle

## Verification

- Both old sections are gone
- Filter bar shows year and taste buttons
- **i** drawer shows health checks
- Year change reloads history
- Taste change can change safety score and verdict
- No budget or cash fields
- Kite cash, when present, sizes buy amounts
- Recommendations request includes the selected taste
- Kite and Tickertape Deep Analysis match
- Page width still uses `--page`
- Desktop and a narrow mobile width
