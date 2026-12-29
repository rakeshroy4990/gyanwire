# Remaining priorities — 29 December 2026

## P1 — Valuation coverage
- Previously measured exact BSE-only valuations: 3/25; 22/25 were unscored, not poor.
- Added exact industry directory candidates and expanded discovery from older, qualified BSE cached observations.
- On a selected exact BSE-only issuer with a current positive provider multiple and insufficient comparable peers, allow up to two additional provider attempts per issuer/day. Check provider cooldown, exact BSE ticker/code/ISIN, source and taxonomy. Do not admit stale dates to the score; the existing frontend eligibility rules still apply.
- Cache failures cannot remove already collected peers. Directory-only candidates and valuation-only observations cannot become business standing scores.
- New regression tests: cap, repeat, conflicting identity, exact classification, bounded query. No new database migration required.
- **Live retest pending the next server restart.** Repeat the same 25 BSE-only sample; record actual eligible counts and p95. No predicted recovery count.

## P2 — Analyst coverage
- Deep Analysis now requests a listing-qualified brief for BSE selection; the server resolves a unique BSE listing by symbol, listing ID when known and ISIN when known. Unresolved/ambiguous identity does not fall back to a ticker match.
- Isolate BSE research cache by BSE code + ISIN + symbol. Provider discovery requires exact code or ISIN without conflicting identifiers. A uniquely ISIN-linked NSE issuer may use its existing verified research, labelled NSE; BSE-only coverage uses BSE Moneycontrol requests. For an unavailable provider, show a short reason. No inferred report dates, extra targets, or fabricated data.
- Regression tests cover isolated caches, exact code, conflicting ISIN, wrong exchange/listing, and missing results. Existing analyst count/date eligibility remains in force.
- **Live provider availability pending restart**; BSE-specific provider URLs are tested using fixtures, not claimed as live responses.

## P3 — Verify archive and backfill
Authenticated GET /api/analytics/history/status succeeded on the running application:
| Venue | Listings | Records | Earliest | Latest | Published days | Failed/missing |
|---|---:|---:|---|---|---:|---:|
| BSE | 4,669 | 4,669 | 2026-12-23 | 2026-12-23 | 1 | 0 |
| NSE | 3,112 | 3,112 | 2026-12-23 | 2026-12-23 | 1 | 0 |

The DB is accessible via application, but a direct read-only JDBC shell probe still fails SQLState 08001. The authorized local archive directory contains exactly the same two source files (one session per exchange); no additional source dates are available. No cloud writes or duplicate publication were attempted. The existing bounded local mirror importer remains the route for additional verified source files: scripts/history-backfill.sh --source-dir 'Historical Data' --sessions 30 --plan, then --apply only with authorized files and verified connectivity. Historical valuation comparison needs actual dated observations; no synthetic backfill.

## Release checks
- Server restart: activate new Java endpoint and peer refresh logic (no migration beyond V69).
- Repeat BSE-only 25 sample and the existing NSE/dual-listed controls. Confirm identity, valid peer coverage, analyst source basis, no unsupported scores and timings.
- Backfill: acquire additional authorized NSE/BSE source sessions, dry-run bounded batches, publish and verify checksums/idempotency using the existing importer and authenticated status endpoint.
