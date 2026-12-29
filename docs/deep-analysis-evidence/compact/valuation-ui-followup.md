# Deep Analysis compact financial/valuation UI — 29 Dec 2026

## Presentation contract
- Default section: one verdict, one compact reason, one next step. On narrow screens keep it to two lines where content permits.
- Expanded finance: at most four key metric tiles; prioritize the actual score inputs, show a compact score bar if applicable. Additional metrics under Evidence & sources.
- Expanded valuation: one zero-based comparison chart with selected issuer highlighted, comparable peers and median marker. Show numeric multiples and the relative difference, not a fabricated fair value. Other useful ratios in a small grid; omit duplicate plotted ratio and generic P/E when explicit trailing P/E exists.
- One disclosure for grouped provenance, dates, additional metrics/peers and links. Full calculation notes are separately collapsed. Don't repeat identical source paragraphs under every number.
- Preserve keyboard-accessible controls, responsive layout, original source links and score semantics. No numeric score manufactured for missing data.

## Live verification (V69 running)
18-stock targeted before/after audit: all matched; financial-health score 12/18 (unchanged); valuation scores 4/18 (previously 0/18); peer-standing rows 16/18. LATTEYS, AIAENG, CHEMCON and NMDC displayed comparable valuation scores. This is not a fresh 100-stock audit or independent validation of provider taxonomy. On NMDC, the chart showed 1.56x against 0.88x median and the three source-classified peers. Verified finance metric tiles and the Evidence & sources toggle. At 709px viewport, document width 709px and panel width/scroll width 661px (no horizontal overflow).

## Additional research work
- Hold a coherent provider taxonomy pair separately from exchange classification, preventing accidental mismatches.
- Add limited liquidity-only health fallback when compatible leverage metrics are unavailable; never use industrial leverage for financial firms.
- Collect actual monthly provider trailing P/E and P/B snapshots by ISIN and issuer. Reuse existing web_response_cache (no V70 migration). Never reconstruct historical P/E from current EPS/price history. Require six distinct prior months over at least five months for a provisional own-history comparison; no claim of a full five-year median.
- Do not fabricate reporting dates when Yahoo does not provide a fiscal period.

## Validation
- Frontend: 1,084 passed across 126 files. Production build passed. git diff --check passed.
- Java: 705 passed, 10 skipped, using local JUnit harness. New Java changes require a restart for live verification. Direct DB connection from execution environment remains unavailable (SQLState 08001). User reported V69 applied; UI independently confirmed new peer outputs, not the database query plan.
- Original 100-stock post-V69 audit and historical data accrual remain pending.

## Next implementation pass — 29 December 2026, 14:46 IST

- Task 08/09: annual financial resilience now uses the existing bounded Yahoo annual-series request: total debt / shareholders' equity and operating income / interest expense. Both operands must be from the same latest fiscal year and currency; zero debt is valid, zero or negative denominators are not. No additional provider request per refresh. Existing cache snapshots refresh on their normal TTL, not a bulk invalidation.
- The compact financial verdict can use an annual profitability/resilience pair as a fallback when the primary measures do not match. The annual pair must have matching periods and sources; industrial leverage rules remain excluded for banks, NBFCs and unknown models. Existing complete ratings and trade decisions are unchanged. Annual observations have explicit labels and grouped evidence.
- Task 06: own-history comparison is retained even when the original valuation section has a complete rating; the same check is never displayed twice.
- Task 11: 1,086 client tests passed (126 files), 707 Java tests passed (10 skipped), production build passed, git diff --check passed. New tests cover exact fiscal/currency matching, invalid denominators, zero debt, sector guard, annual fallback, preserved existing valuation rating, and bounded monotonic monthly-storage SQL. Java ran via the local JUnit harness.
- Signed-in browser verification: NMDC NSE resolved and showed provisional P/B peer premium, 1.56x against 0.88x across three peers. The grouped Evidence & sources disclosure worked. No monthly history field appeared on that live view. Restored HDFCBANK BSE with privacy masking. This does not demonstrate activation of the latest server code.
- Read-only database probe retried: SQLState 08001. No database migration beyond V69 is required by these changes; no shared backfill was attempted.

### Remaining release gates, in order
1. Restart the backend once with the current source. Verify history collection and annual ratios against actual provider responses once the normal cached snapshot expires/refreshes. Do not force a bulk provider refresh.
2. Repeat the original 100 listing/venue audit on that active build. Report coverage vs the same fixed sample, separate observed evidence from eligible scores, and note cache/date conditions. Audit adjusted-history quality, dated analyst coverage and timing separately.
3. Run the isolated Playwright suite in an environment that permits browser startup, and confirm the read-only DB inventory, V69 query plan and staging imports. Keep classic layout fallback until release checks pass.
4. Accumulate six distinct prior real monthly observations over at least five months before enabling historical-relative valuation for each issuer and metric. Provider gaps and noncomparable data must remain explicitly unscored. Do not fabricate missing financials.
