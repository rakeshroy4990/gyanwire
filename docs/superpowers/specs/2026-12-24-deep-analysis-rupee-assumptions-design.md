# Deep Analysis rupee assumptions and history window

A signed-in person on Deep Analysis can see, without opening a hidden panel, which money assumptions sized the rupee ranges. They can change those assumptions and immediately see that the plan updated. They can change how many years of price history judge the stock in the verdict section, where that history is actually used.

This applies to Kite Deep Analysis at `/share-market/kite/deep-analysis` and Tickertape Deep Analysis at `/share-market/mcp/deep-analysis`. Both routes render the same page.

## Why this is confusing today

The Stock Plan already shows buy, hold, and sell rupee ranges. Those ranges use a ₹5,00,000 stock budget, ₹50,000 cash, and Balanced comfort unless a connected portfolio supplies the budget.

The section titled **Customize your rupee amounts** starts collapsed. The closed header does not show the numbers in use. Opening it reveals four inputs and no Apply button. Values already update the plan on each change, so the missing button makes the panel look unfinished.

**History checked** sits in that same panel. Changing it reloads 1, 3, 5, or 10 years of prices and rescoring growth, yearly swing, worst fall, and reward versus a bank deposit. It is not a rupee-sizing control.

## Closed section

The rupee section stays collapsed by default.

Closed title: **These rupee amounts use your money**

Closed helper, using the live plan numbers:

- Amounts visible: `Sized to ₹5,00,000 stock budget, ₹50,000 cash, Balanced. Change these if they are not your numbers.`
- Amounts hidden: `Sized to your hidden stock budget, hidden cash, Balanced. Change these if they are not your numbers.`
- Connected portfolio and budget still coming from that account: append `Budget is from your connected account.`

The action label is **Change my amounts** when closed and **Hide** when open. **Show** is no longer the closed label.

## Open section

Open helper: `The buy, hold, and sell ranges above are shares of these numbers. Change a field and the plan updates immediately.`

Fields, in this order:

1. **How much money is in your stock portfolio?**  
   Helper: `Used to decide a safe rupee size for this one company.`  
   Keep the number input, `min="50000"`, `step="25000"`.  
   If the connected account supplied the budget, keep the hint `from connected account`.

2. **How much cash can you invest right now?**  
   Helper: `A buy plan will not suggest more than this.`  
   Keep the number input, `min="0"`, `step="5000"`.

3. **How much of one company feels safe?**  
   Keep the three style buttons: Careful & Steady, Balanced, Growth-Focused.  
   Under the selected style, show one line:
   - Careful & Steady: `Keep any one company under 8% of your stock budget.`
   - Balanced: `Keep any one company under 12% of your stock budget.`
   - Growth-Focused: `Keep any one company under 16% of your stock budget.`

When budget, cash, or comfort style changes, show a status line: `Plan updated.` The line stays until the next change or until the section is closed.

**Refresh prices** stays in this section as a small secondary action. It reloads market prices. It does not apply the money fields.

There is no Apply or Update plan button. Live updates stay.

## History window

Move **History checked** out of the rupee section.

Place it in the verdict section header area, visible even when the verdict body is collapsed:

Label: **Judge this stock using**  
Control: Last 1 year / Last 3 years / Last 5 years / Last 10 years  
Helper: `Longer history includes more crashes, so growth and worst-fall scores can change.`

Changing the window still calls the existing years reload. Today’s price direction, 1-year average, and buying heat stay on recent prices.

## Privacy and defaults

Hide-values still masks rupee figures in the closed helper and in the plan. Comfort style and the history window stay visible.

Empty budget still falls back to the connected portfolio total, or ₹5,00,000 when no portfolio is connected. Empty cash still becomes ₹0.

## Out of scope

- No new API, database change, or LLM call
- No change to how rupee ranges, verdicts, or price zones are calculated
- No Apply button
- No always-open assumption bar
- No edit controls on the three money boxes

## Verification

- Closed rupee section shows the live budget, cash, and comfort style
- Opening it shows the three money fields with helpers, and no history dropdown
- Changing budget, cash, or style updates the rupee ranges above and shows `Plan updated.`
- History dropdown lives with the verdict section and still reloads the selected year window
- Hide-values masks the closed rupee helper
- Desktop and a narrow mobile width both keep the page width token `--page`
