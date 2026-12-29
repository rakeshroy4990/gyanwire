# Random stock section audit — 29 December 2026

Scope: authenticated local Deep Analysis, stock summary and LIC expanded financial/growth/risk/outlook views. The sample was generated from the actual 23 December NSE/BSE archive by changing the existing sample script seed from 20261228 to 20261229 and taking three distinct traded equity ISINs per cohort. All 12 exact venue selections loaded. These are observations of rendered app data, not independent source reconciliation or trade advice.

| Listing | Cohort | Growth | Health | Valuation | Risk | Peer | Outlook | Dividend |
|---|---|---|---|---|---|---|---|---|
| SHANTI NSE | NSE only | Partial | Provisional | Partial peer | Scored | Unranked | Trend | Loading at capture |
| GROBTEA NSE | NSE only | Provisional | Provisional | Partial peer | Scored | Unranked | Trend | ₹2 payout |
| CONSOFINVT NSE | NSE only | Provisional | Partial | Unscored | Scored | Scored* | Trend | ₹1.47 payout |
| SAMPRE BSE | BSE only | Provisional | Provisional | Unscored | Scored | Missing | Extreme trend withheld | Provider yield |
| VJLAXMIE BSE | BSE only | Partial | Provisional | Unscored | Scored | Unranked | Trend | Provider yield |
| INTSTOIL BSE | BSE only | Provisional | Unscored | Unscored | Scored | Missing | Trend | Provider yield |
| SOTL NSE | Dual NSE | Provisional | Provisional | Partial peer | Scored | Scored* | Extreme trend withheld | ₹5 payout |
| OSWALGREEN NSE | Dual NSE | Missing | Unscored | Nonmeaningful P/E | Scored | Missing | Trend | Provider yield |
| BHARATWIRE NSE | Dual NSE | Provisional | Provisional | Provisional peer | Scored | Unranked | Trend | Provider yield |
| MCX BSE | Dual BSE | Provisional | Provisional | Unscored | Scored | Unranked | Trend | Provider yield |
| ATGL BSE | Dual BSE | Provisional | Provisional | Unscored | Scored | Missing | Trend | Provider yield |
| AGARWALEYE BSE | Dual BSE | Provisional | Unscored | Unscored | Scored | Missing | Trend | Provider yield |

*Prior to final consistent-taxonomy and 3-shared-metric tightening; do not treat these ranks as final acceptance.

Additional live controls: HDFCBANK, LICI, CAMS, NMDC, TCS, PERVASIVE, BLS, SILGO, PBAINFRA and SUNPHARMA. LIC risk initially incorrectly displayed 72/100 with 1 month of data; verified after client changes that the score is withheld, actual volatility and window drawdown retained, dividend yield shown with payout unverified, and stale dated analyst targets exposed in the gap. LIC growth has 50% weighted coverage, missing diluted EPS and premium growth. PBAINFRA has archive gaps and missing financial-health observations. All missing source data must remain missing rather than receive invented values. The server history preference and new filing extraction need a restart and live validation. No DB migration or archive publication was performed.

Regression: shared taxonomy across growth/standing/valuation, exact-issuer deduplication, strict live standing metric threshold, short-history risk guard, stale analyst reason, partial same-industry comparison and provider dividend-yield fallback. Filing extraction supports recent quarterly total profit and diluted EPS only when matching prior-quarter fields are published, with separate provenance; old valid cache survives provider failures. 
