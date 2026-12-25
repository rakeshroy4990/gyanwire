# Deep Analysis Analyst Ranges Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show published analyst buy, hold, and sell ranges on Deep Analysis, with a Buying / Hold / Selling rank from today’s share price.

**Architecture:** Load the existing holding brief for the selected symbol. A pure helper wraps `analystRanges` and ranks the plan price. `StockActionPlan` renders a presentational card after the verdict hero. No new API, vendor, or migration.

**Tech Stack:** Vue 3, Vitest, Playwright, existing `POST /api/integrations/tickertape/brief`.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-12-24-deep-analysis-analyst-ranges-design.md`
- Components never call APIs directly; go through composables -> services.
- Reuse `analystRanges({ target, low, median })`. High is displayed, not a boundary.
- Rank labels: Buying, Hold, Selling.
- Do not invent ranges from the Price Zones Map.
- Hide values does not mask analyst share prices.
- No new endpoint, Flyway migration, LLM call, or vendor.
- Do not commit unless the user asks.

---

### Task 1: Rank helper

**Files:**
- Create: `client/src/utils/deepAnalysisAnalyst.js`
- Test: `client/src/utils/__tests__/deepAnalysisAnalyst.spec.js`

**Interfaces:**
- Consumes: `analystRanges` from `client/src/utils/mcpView.js`, `formatPricePlain` from `client/src/utils/deepAnalysisPlan.js`
- Produces: `analystTargetView({ symbol, brief, price, loading, error })`

- [ ] Write failing Vitest cases for Buying / Hold / Selling / missing price / missing targets
- [ ] Run `npm run test:client -- client/src/utils/__tests__/deepAnalysisAnalyst.spec.js` and confirm fail
- [ ] Implement `analystTargetView`
- [ ] Re-run the same test file and confirm pass

### Task 2: Card and Stock Plan wiring

**Files:**
- Create: `client/src/components/deep-analysis/AnalystTargetsCard.vue`
- Modify: `client/src/components/deep-analysis/StockActionPlan.vue`
- Modify: `client/src/pages/tickertape/TickertapeDeepAnalysis.vue`
- Test: `client/src/components/deep-analysis/__tests__/analystTargetsCard.spec.js`

- [ ] Write a failing source test that the plan renders Analyst targets, Buying range, Selling range, and unavailable copy
- [ ] Add the card, pass the view model from the page through `useHoldingBrief`
- [ ] Re-run helper tests, card source test, and `mcpView` analystRanges tests

### Task 3: Playwright

**Files:**
- Create: `e2e/deep-analysis-analyst-targets.spec.js`

- [ ] Mock signed-in Kite Deep Analysis, a found stock 10y payload, and a brief with low/mean/median/high
- [ ] Assert **Analyst targets for RELIANCE**, Buying/Hold/Selling rank, and the three ranges
- [ ] Run `npx playwright test e2e/deep-analysis-analyst-targets.spec.js e2e/deep-analysis-guide.spec.js`
