# Kite MCP beside Tickertape Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a signed-in person connect Kite at `https://mcp.kite.trade/mcp` beside Tickertape, and read each broker’s last download from the database until they refresh.

**Architecture:** `tickertape_connections` and `tickertape_snapshots` gain a `broker` column. Tickertape keeps calling the store with `tickertape`. A new `KiteMcpService` uses the same HTTP transport and store with broker `kite`, scope `default`, no refresh token, and only four read tools. The MCP Server menu opens `/share-market/kite`.

**Tech Stack:** Vue 3, Vite, Vitest, Spring Boot, Java 17, Flyway, Postgres.

## Global Constraints

- Both brokers stay connected. Disconnect deletes only that broker’s connection. Snapshots stay.
- Opening a page reads the database. Refresh data is the only later live call. A successful connect tries one download.
- Kite server, resource, authorize, register, and token hosts are `mcp.kite.trade`. Scope is `default`. A blank scope is stored as `default`. Any other scope is rejected.
- Registration grant is `authorization_code` only. No refresh-token grant. No CloudFront preflight on Kite.
- Refresh calls only `get_holdings`, `get_positions`, `get_margins`, and `get_mf_holdings`.
- Tokens never appear in the page payload.
- One Spring constructor on each new bean. A context smoke test constructs the Kite beans. Tickertape wiring stays green.
- Page shell uses `account-page` and `--page`. No second page width.
- Do not commit unless the user asks.

---

### Task 1: Broker key on the store

**Files:**
- Create: `gyanwire-server/src/main/resources/db/migration/V54__broker_on_tickertape_snapshots.sql`
- Modify: `TickertapeConnectionStore.java`, `JdbcTickertapeConnectionStore.java`, `TickertapeMcpService.java`, `TickertapeMcpServiceTest.java`

**Interfaces:**
- Produces: `saveConnection(UUID, String broker, String access, String refresh, Instant expires, String scope)`, `connection(UUID, String broker)`, `deleteConnection(UUID, String broker)`, `saveSnapshot(UUID, String broker, String symbol, String payload, Instant)`, `snapshot(UUID, String broker, String symbol)`. Tickertape passes `"tickertape"`.

- [ ] Update the interface, JDBC SQL, Tickertape call sites, and the in-memory test store.
- [ ] Run `./gradlew test --tests com.gyanwire.tickertape.TickertapeMcpServiceTest`.

### Task 2: Kite OAuth and download service

**Files:**
- Create: `KiteOAuth.java`, `KiteMcpService.java`, `KiteMcpServiceTest.java`
- Modify: `application.properties`, `.env.example`

**Interfaces:**
- Consumes: store methods from Task 1 with broker `"kite"`.
- Produces: `KiteMcpService.status/start/finish/saved/data/disconnect`. `KiteOAuth.authorizeUrl`, `KiteOAuth.registrationBody`, `KiteOAuth.SCOPE = "default"`.

- [ ] Write `KiteMcpServiceTest` covering authorize URL, registration body, blank scope, foreign host, four tools only, saved read with no transport call, blocked refresh keeping the snapshot, and a scrubbed payload.
- [ ] Run it and confirm it fails because the class is missing.
- [ ] Implement `KiteOAuth` and `KiteMcpService`.
- [ ] Run `./gradlew test --tests com.gyanwire.tickertape.KiteMcpServiceTest --tests com.gyanwire.tickertape.TickertapeMcpServiceTest`.

### Task 3: HTTP API and wiring

**Files:**
- Create: `KiteMcpController.java`, `KiteMcpControllerTest.java`, `KiteWiringSpringContextTest.java`

**Interfaces:**
- Consumes: `KiteMcpService` methods from Task 2.
- Produces: `GET/POST /api/integrations/kite/status|connect|callback|data|refresh|disconnect`. `GET data` calls `saved` only. `POST refresh` calls `data`.

- [ ] Write the controller test, watch it fail, then add the controller.
- [ ] Add the Spring context smoke test and Kite properties.
- [ ] Run the Kite controller, wiring, and Tickertape wiring tests.

### Task 4: Kite page and menu

**Files:**
- Create: `client/src/utils/kiteView.js`, `client/src/utils/__tests__/kiteView.spec.js`, `client/src/services/kite.service.js`, `client/src/composables/useKiteMcp.js`, `client/src/pages/kite/KiteAccount.vue`
- Modify: `client/src/router/index.js`, `client/src/components/layout/AppHeader.vue`, `client/src/components/research/ResearchPanel.vue`

**Interfaces:**
- Produces: `readKite(results)` with `holdings`, `positions`, `margins`, `funds`. Route name `kite-mcp` at `/share-market/kite`.

- [ ] Write `kiteView` tests, watch them fail, then implement the view helper and page.
- [ ] Add the menu items and route.
- [ ] Run `npm run test:client -- src/utils/__tests__/kiteView.spec.js`.
- [ ] Open the page in the browser and confirm the menu and the unconnected Kite page.

---
