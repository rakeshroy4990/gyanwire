# Holdings shortcuts and issuer peer classification — 29 Dec 2026

## Live reproduction
- The compact holdings disclosure was closed by default and explicitly closed on every selection. Top five holdings were present but hidden.
- CAMS BSE selected by exact listing (ID 3199, ISIN INE596I01020). Provider fundamentals classified the company as Technology / Information Technology Services despite its transfer agency business. The returned peer set included INFY, XCHANGING, BSOFT, TCS, PERSISTENT, COFORGE and a BSE software-related snapshot. The displayed standing panel showed BSOFT, COFORGE and INFY. This was inappropriate for the business, and the valuation 2/3 count was also using the wrong taxonomy.
- CAMS and KFINTECH provide registrar/transfer agency services; CDSL and NSDL are securities depositories. Source-backed classifications are recorded in the reusable ISIN-keyed resource `analytics/issuer-peer-groups.json`. The latter two are related financial-infrastructure businesses, **not** direct industry comparators.
- The registry represents a verified four-issuer pilot, not coverage of the entire exchange universe. Generic discovery remains unchanged for issuers outside it.

## Changes
- Always-visible responsive top-five holding buttons ranked by market value. Existing identity-safe selection and privacy state retained. No position value is rendered on the shortcut row.
- Exact group discovery from directory ISINs; prefer unique active NSE equity then a unique BSE listing. No broad technology fallback for registered members. Peer data is loaded independently of price history.
- Business type uses the source-backed classification; related businesses are explicitly marked and excluded from valuation, industry rank, growth medians and switch candidates. A comparable single direct multiple is shown unscored; when dates differ the row indicates the limited peer set. Three direct peers are still required for valuation scoring, and three shared metrics for a curated standing rank. No fabricated analyst or financial observations.
- Tests cover correct group/ISIN selection, related peer exclusion, duplicate issuer rejection, one direct-peer comparison and non-matching observation dates.

## Verification
- Live frontend HMR: five shortcuts displayed on a 709px viewport, CAMS one-click selection restored held BSE listing; masked personal values remained masked.
- Backend compilation and local JUnit regression harness passed 714 tests, 10 skipped; backend live peer route requires server restart. Frontend suite and build checked separately.
- No migration or production backfill needed. After restart verify CAMS BSE/NSE, KFINTECH, CDSL and NSDL direct/related classification and availability; report actual peer evidence, not assumed scores.
