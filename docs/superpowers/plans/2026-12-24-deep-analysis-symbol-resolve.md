# Deep Analysis Symbol Resolve Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deep Analysis search turns a company name or near-miss ticker such as `CUMMINSINDIA` into the NSE symbol and company name, then builds that stock plan.

**Architecture:** Load the NSE EQ master into existing `securities` / `symbol_history` tables. Score the query with compact and core name matching, then Postgres full-text. Fall back to the existing Tickertape search. The Vue page calls a new resolve endpoint through the analytics composable.

**Tech Stack:** Java 17, Spring Boot, Flyway, Postgres, Vue 3, Vitest, JUnit.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-12-24-deep-analysis-symbol-resolve-design.md`
- No embeddings, no new LLM provider, no Yahoo search vendor
- New `@Component` / `@Service` / controller constructor: one constructor, Spring context smoke test
- New API: validation + Spring test
- New DB change: Flyway `V65`
- Components never call APIs; composable → `analytics.service.js`
- Secrets stay in `.env`; new variables go in `.env.example`
- Page width stays `var(--page)`

---

### Task 1: Matcher

**Files:**
- Create: `gyanwire-server/src/main/java/com/gyanwire/analytics/market/NseNameNormalizer.java`
- Create: `gyanwire-server/src/main/java/com/gyanwire/analytics/market/NseSymbolMatcher.java`
- Test: `gyanwire-server/src/test/java/com/gyanwire/analytics/market/NseSymbolMatcherTest.java`

**Interfaces:**
- Produces: `NseSymbolMatcher.resolve(String query, List<NseSymbolMatcher.CatalogRow> rows)` returning matches with symbol, companyName, score, reason, and unique flag

- [ ] Write failing matcher tests for every worked spec result, including `COALINDIA` staying `COALINDIA` and `Tata Motors` not unique
- [ ] Run `./gradlew test --tests com.gyanwire.analytics.market.NseSymbolMatcherTest` and confirm fail
- [ ] Implement normalizer + matcher
- [ ] Re-run matcher tests and confirm pass

### Task 2: Catalog schema, loader, Tickertape fallback, resolve service

**Files:**
- Create: `gyanwire-server/src/main/resources/db/migration/V65__nse_symbol_search.sql`
- Create: `gyanwire-server/src/main/java/com/gyanwire/analytics/market/NseEquityCatalogStore.java`
- Create: `gyanwire-server/src/main/java/com/gyanwire/analytics/market/NseEquityCatalogLoader.java`
- Create: `gyanwire-server/src/main/java/com/gyanwire/analytics/market/TickertapeSymbolSearch.java`
- Create: `gyanwire-server/src/main/java/com/gyanwire/analytics/market/SymbolResolveService.java`
- Test: `gyanwire-server/src/test/java/com/gyanwire/analytics/market/NseEquityCatalogLoaderTest.java`
- Test: `gyanwire-server/src/test/java/com/gyanwire/analytics/market/SymbolResolveServiceTest.java`
- Modify: `gyanwire-server/src/main/resources/application.properties`
- Modify: `.env.example`

**Interfaces:**
- Consumes: `NseSymbolMatcher`
- Produces: `SymbolResolveService.resolve(String q)` → map with query, unique, matches

- [ ] Write failing loader CSV parse test and resolve fallback tests
- [ ] Run those tests and confirm fail
- [ ] Add V65, store, loader, Tickertape rewrite, resolve service
- [ ] Re-run and confirm pass

### Task 3: Resolve API and wiring

**Files:**
- Modify: `gyanwire-server/src/main/java/com/gyanwire/analytics/api/QuantAnalyticsController.java`
- Modify: `gyanwire-server/src/test/java/com/gyanwire/analytics/Phase4RagLedgerAndFullWiringSpringContextTest.java`
- Create: `gyanwire-server/src/test/java/com/gyanwire/analytics/market/SymbolResolveSpringContextTest.java`
- Create: `gyanwire-server/src/test/java/com/gyanwire/analytics/api/SymbolResolveControllerTest.java`

- [ ] Write failing controller tests: blank q 400, unauthenticated 401, signed-in payload
- [ ] Add `GET /api/analytics/symbols/resolve?q=`
- [ ] Context smoke test loads loader, resolver, and controller
- [ ] Run analytics wiring + resolve tests

### Task 4: Deep Analysis page

**Files:**
- Modify: `client/src/services/analytics.service.js`
- Modify: `client/src/composables/useQuantAnalytics.js`
- Create: `client/src/utils/deepAnalysisSearch.js`
- Test: `client/src/utils/__tests__/deepAnalysisSearch.spec.js`
- Modify: `client/src/pages/tickertape/TickertapeDeepAnalysis.vue`

- [ ] Write failing client tests: unique CUMMINSINDIA, Tata Motors pick list, portfolio wins, resolve failure fallback
- [ ] Implement helper, service, composable, page pick list and `SYMBOL · Company Name`
- [ ] Run `npm run test:client -- client/src/utils/__tests__/deepAnalysisSearch.spec.js`

### Task 5: Verify

- [ ] Run matcher, loader, resolve, controller, and Spring context tests
- [ ] Run client tests
- [ ] Restart API so Flyway V65 applies
- [ ] Browser: signed-in Deep Analysis search if a session exists; otherwise confirm resolve path with tests and API auth behavior
