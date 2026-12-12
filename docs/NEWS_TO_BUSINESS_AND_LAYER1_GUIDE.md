# News-to-Business Flow & Layer 1 Intelligence — Walkthrough & Summary

## 1. How to Test & Which Steps to Follow

### Start the app locally
Use your normal startup script:
```bash
./scripts/start-all.sh
```
- Automatically stops stale API/UI processes, applies the Flyway migration (`V57__business_launch_plans.sql`), exports `.env` variables (including the Layer 1 `MCP_*` and `NCBI_API_KEY` vars), and starts both API (`:8080`) and UI (`:5180`).
- Optional (only if you want the Apache-2.0 Docker MCP sidecars alongside it):
  ```bash
  docker compose --profile intelligence up -d mcp-gateway playwright-mcp
  ```

### Follow the 4-Stage Product Journey in the Browser

1. **Stage 1 — News Feed (`/research` or `/news`)**
   - Pick any industry (including the new **Education** pack).
   - Each actionable card shows a **0–100 Opportunity Score**, a real **Buyer Shift** sentence (no stock template filler), and **"See business ideas"** only on stories that pass the tightened Stage 1 gate (`weakSignal`, low-score `< 25`, and previously `gate_rejected` stories are blocked upfront).
   - Click **"See business ideas"** on a strong story.

2. **Stage 2 — Idea Studio (`/news/:id/ideas`)**
   - Inspect the left **Story Panel**:
     - **Verified Facts** extracted from the full article
     - **Live Demand Pulse** (HN threads, Stack Overflow questions, Wikipedia matches, npm downloads + a **Trend Lifecycle** badge: `Rising wave` / `Steady demand` / `Early window`)
     - **Peer-reviewed & preprint proof** (clickable arXiv CC0 / PubMed papers when applicable)
   - Inspect the scored business idea cards: **Buyer, Price, Effort, Week-1 Gate**, 4-bar score strip (with live vs. assumed provenance), and verified **GitHub OSS starter repos**.
   - Click **"Fit to me"** to adjust your 90-day goal or hours/week — it rescores **instantly with zero LLM cost and zero daily credit spent**.
   - If a story genuinely has no business opportunity, you see **Pick another story** + **Re-check story**, no credit is charged, and that story is automatically downgraded on the feed (`NewsStore.markNoOpportunity` + session memory). If a publisher blocks reading or AI times out, you get a separate **"Could not read this story"** screen with **Try again**.
   - Select an idea → pick a **Business Launch Track** (`MVP Tool / SaaS`, `B2B Service`, `Digital Product`, `Commerce Offer`, or content tracks) → click **"Build plan"**.

3. **Stage 3 — Interactive Action Plan Board (`/plans/:id`)**
   - Toggle between the **Visual Flow Canvas** (drag/zoom node graph of your 7-day phases) and the **Step List**.
   - Open any step → click **"In depth"** for the **In-Depth Execution Dossier** with 4 tabs:
     - **Pricing & Competitors** (competitor matrix + price anchor)
     - **Buyer Proof & Objections** (live demand metrics, Trend Lifecycle, arXiv/PubMed papers, objection counters)
     - **Tech Spec & Flow** (stack chips + Mermaid architecture diagram)
     - **Kill Signals** (failure modes + go/pivot/kill criteria)
   - Click **"Full Blueprint"** to enter Stage 4.

4. **Stage 4 — Full Business Blueprint & Exports (`/plans/:id/blueprint`)**
   - Review the **Visual Architecture & Funnel** diagram, **9-Block Lean Canvas**, **Interactive Pricing Calculator**, **Live Landing Page Preview**, and **Copy-Ready Outreach Scripts**.
   - Use the 1-click export toolbar:
     - **Starter Kit (`.zip`)** — bundles `plan.md`, `landing.html`, `outreach-templates.md`, `pricing-model.csv`, and `blueprint-board.excalidraw`
     - **Pitch Deck (`.pptx`)** — 7-slide editable PowerPoint deck (`pptxgenjs`, MIT)
     - **Whiteboard (`.excalidraw`)** — editable Excalidraw v2 architecture board
     - **Calendar (`.ics`)** — 7-day sprint schedule
     - **Markdown (`.md`)** and **Print / PDF**

5. **Layer 1 Intelligence Catalog (`/mcp`)**
   - Visit **`/mcp`** to view **Layer 1 · Self-hosted commercial-safe intelligence**, showing every engine's license (`MIT` / `Apache-2.0`), active mode (`Built-in Public API`, `Built-in Client`, `MCP Connected`, or `Optional Docker Sidecar`), and GitHub repo link.

---

## 2. How the New Version Differs from the Older One

| Area | Older Version | New Version |
| :--- | :--- | :--- |
| **Stage 1 News Feed** | Generic template "why" lines; let weak/low-score/0-idea stories show **"Get an idea"** repeatedly | Real extracted **Buyer Shift** lines, **0–100 Opportunity Score**, blocks `weakSignal` / `< 25` score / `gate_rejected` stories upfront |
| **Stage 2 Grounding** | Headline + short RSS snippet only; LLM guessed demand scores with no external proof | Full-article Readability extraction + parallel **HN Algolia, Stack Overflow, Wikipedia, npm, arXiv CC0, PubMed** + **Trend Lifecycle** badge |
| **0-Idea / Failure Handling** | Disguised LLM/paywall read failures as *"No strong opportunity"* under *"0 ideas from this story"* with no exit buttons; never remembered rejected stories | Cleanly separates **Article Unreadable / Retry** vs **Genuine Gate Rejection**; adds **Back / Retry** buttons; marks genuine rejections on the feed (`NewsStore.markNoOpportunity` + session memory) |
| **Profile Tuning ("Fit to me")** | Re-ran the full LLM pipeline and burned another daily idea credit | **Deterministic zero-quota rescore** — instant re-ranking at zero LLM cost |
| **Stage 3 Plan Focus** | Mostly social-media content plans (LinkedIn post / carousel) with flat step text | **7-Day Business Launch Plans** (`MVP Tool`, `B2B Service`, `Digital Product`, `Commerce`) with interactive **Flow Canvas** + per-step **In-Depth Execution Dossier** (competitors, objections, Mermaid tech spec, kill signals) |
| **Stage 4 Deliverables** | Read-only steps on screen | Dedicated **`/plans/:id/blueprint`** studio with **Lean Canvas**, **Pricing Calculator**, **Landing Page Preview**, and 1-click **`.zip` Starter Kit, `.pptx` Pitch Deck, `.excalidraw` Whiteboard, `.ics` Calendar** |
| **Commercial License & Security** | No MCP gateway/client layer; cross-user plan lookup IDOR gap on `ActionPlanStore.findPlan()` | Strictly **MIT / Apache-2.0** self-hosted Layer 1 intelligence + optional MCP sidecars; closed IDOR so plans are strictly user-scoped + strict input validation |

---

## 3. Benefits of the New Version

1. **Higher user trust & credibility:** Users see verified facts from the full article, live HN/StackOverflow/Wikipedia/npm demand signals, Trend Lifecycle timing, clickable arXiv/PubMed citations, and real GitHub OSS starter repos instead of ungrounded AI guesses.
2. **Real commercial deliverables, not just text:** Go from a news headline to an editable **7-slide PowerPoint pitch deck**, **HTML landing page**, **Excalidraw whiteboard**, **pricing CSV**, **outreach scripts**, and **7-day calendar** in minutes.
3. **Lower LLM spend & faster UX:** Zero-quota rescoring (`Fit to me`), stricter Stage 1 filtering, and persisting gate rejections in `news_items` cut wasted LLM calls and eliminate repeat 0-idea clicks.
4. **100% Commercial-SaaS safe:** Every dependency and data source added in Layer 1 is **MIT, Apache-2.0, CC0, or US Govt public domain** — zero AGPL copyleft and zero scraped market-data ToS risk.
5. **Safer & better tested:** User-scoped plan access (IDOR closed), single-constructor Spring wiring verified by context smoke tests (`*SpringContextTest`), 388 frontend Vitest specs + Gradle test/eval suites passing.

---

## 4. Areas to Improve Next

1. **Fix Blueprint 7-Day Execution Flow scrolling** *(tracked in `docs/UI_ISSUES.md`)*: Make the horizontal `flowchart LR` diagram scrollable / responsive so it never gets half cut off.
2. **Background pre-gating for top feed stories:** Run a lightweight background `GateStage` check on the top 10–15 trending stories per industry during news ingestion to eliminate almost all first-click 0-idea hits.
3. **Live competitor pricing via Playwright MCP:** Hook the optional `playwright-mcp` Docker sidecar (`:8931`) directly into `StepDeepDiveService` so the *Pricing & Competitors* tab pulls live public pricing pages.
4. **Frontend bundle optimization:** Lazy-load Mermaid/Cytoscape/ELK chunks only when opening the *Tech Spec & Flow* tab or `/blueprint` to shrink initial `/plans/:id` page loads.
5. **Shareable Blueprint links & direct exports:** Add opt-in read-only share links or 1-click export to GitHub Gist / Notion / Google Slides.
6. **Observability for `unreadable` news domains:** Track which publisher domains repeatedly trigger `unreadable: true` (paywalls/Cloudflare blocks) so Stage 1 can automatically down-rank or replace those RSS sources.
