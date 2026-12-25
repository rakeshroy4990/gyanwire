# Deep Analysis sell steps respect average buy price

A signed-in person who owns a weak stock sees sell steps that wait for a bounce back to their average buy price. They can turn on one toggle if they are willing to sell below that average. The default plan never asks them to sell at a loss.

This applies to Kite Deep Analysis at `/share-market/kite/deep-analysis` and Tickertape Deep Analysis at `/share-market/tickertape/deep-analysis`. Both routes render the same page.

## Why this is confusing today

Deep Analysis already shows **Avg buy** and profit or loss on the holding. The sell steps ignore that average.

If LICI last closed at ₹401.50 and the person’s average is ₹402, a weak-stock plan still says **Sell first slice** at **Near ₹401.50 or higher**. That sale is below cost. The same steps appear even if the person is sitting on a large profit, because the engine never reads the average when it chooses sell triggers.

## When wait mode applies

Wait mode is on only when all of these are true:

- The person owns the stock
- The verdict is weak / caution
- Average buy price is a number greater than 0
- Live price is below that average
- **I am willing to sell below my average** is off

Wait mode is off, and the plan stays as it is today, when any of these is true:

- The stock is not owned
- The verdict is good or mixed
- Average buy price is missing
- Live price is equal to or above the average
- The toggle is on

Overweight trims stay unchanged. This change covers only the owned weak-stock sell path.

## Default wait plan

The stock can still be marked weak. The action no longer tells the person to sell this week at today’s price.

Action copy:

- `code`: `sell` so **Find stronger stocks** still appears
- Badge: `Wait for your average`
- Title: `Wait to sell {SYMBOL} until the price is back at your average`
- Subtitle: `Today’s price ({live}) is below your average buy price ({average}). Selling now would lock in a loss. Wait for a bounce to {average} before selling the first slice.`

Step 1:

- Label: `Wait, then sell first slice`
- Timing: `When price is back at your average`
- Trigger: `At or above {average}`
- Trigger price: the average buy price
- Why: `Selling below your average would lock in a loss. Wait until the price is back to what you paid.`
- Skip rule stays the current 1-year-average pause rule

Step 2:

- Keep **Sell second slice on bounce**
- Bounce price is the higher of the current bounce (`live × 1.05`, rounded) and the average
- Why stays about using a rebound, and names the average when the bounce was raised to it
- Safety-floor skip rule stays: if price falls below the safety floor, review exiting the rest

Step 3 stays **Move freed cash to a stronger stock**.

Rupee slice sizes stay the same share of the holding. Share counts use each step’s trigger price, so a wait-for-average sale is counted at the average, not at today’s lower price.

For the LICI case that prompted this change — about 760 shares, average ₹402, live price ₹401.50 — Step 1 reads **At or above ₹402**. Step 2 stays **If price bounces toward ₹422**.

## Toggle

Show this control next to **Your Exact Next Steps** only while wait mode would apply with the toggle off:

Label: **I am willing to sell below my average**

Helper: `Off means sell steps wait until the price is back at your average buy price.`

The toggle starts off. Turning it on rebuilds the current sell-now plan, including **Near {live} or higher**. Turning it off returns to the wait plan.

The toggle lives in page memory only. Opening another stock turns it off. Leaving the page forgets it. There is no API, database row, or saved preference.

Hide-values still masks rupee amounts. The average price in the trigger text stays visible, matching the current **Avg buy** line.

## Engine and data flow

`buildDeepAnalysisPlan` accepts `allowSellBelowAverage`, default `false`.

`TickertapeDeepAnalysis` holds the toggle and passes it into the plan builder with the holding, live price, and the rest of the current inputs.

`StockActionPlan` renders the toggle only when the plan says wait mode is available. It emits the change. It does not compute sell prices itself.

No new endpoint. No change to holdings fetch, average-price mapping, verdict scoring, or price-zone math except where a sell trigger must be raised to the average.

## Testing

Unit tests in `client/src/utils/__tests__/deepAnalysisPlan.spec.js`:

- Owned weak stock, average ₹402, price ₹401.50, toggle off: first trigger is at least ₹402, and the subtitle or Step 1 text names the average
- Same inputs, toggle on: first trigger is near ₹401.50
- Owned weak stock, price already at or above average: today’s sell-now plan, wait mode off
- Owned weak stock, missing average: today’s sell-now plan
- Unowned weak stock: still Avoid, wait mode off
- Existing owned WEAKCO case with average ₹300 and price ₹220 follows wait mode by default; sell-now assertions run with the toggle on

Playwright covers the shared Deep Analysis page:

- Mock an owned weak holding whose live price is below the average
- Default Step 1 trigger is at or above the average
- The toggle is visible
- Turning the toggle on shows the sell-now trigger near the live price

## Out of scope

- No change to overweight trim steps
- No change to buy, add, hold, or avoid plans
- No persisted toggle
- No new API, database change, or LLM call
- No automatic loss-cut when price breaks the safety floor beyond the existing review sentence

## Verification

- LICI-style holding with average ₹402 and price ₹401.50 does not show **Near ₹401.50 or higher** while the toggle is off
- Turning the toggle on restores that sell-now trigger
- Switching to another stock turns the toggle off
- Desktop and a narrow mobile width both keep the page width token `--page`
