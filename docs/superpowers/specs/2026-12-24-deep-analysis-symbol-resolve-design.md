# Deep Analysis nearest symbol and company name

A signed-in person on Deep Analysis can type a company name, a compacted name, or a near-miss ticker. Search resolves that text to the NSE symbol and company name, then builds the stock plan for that symbol.

Typing `CUMMINSINDIA` or `Cummins India` opens `CUMMINSIND` and shows `CUMMINSIND · Cummins India Limited`. Typing `Tata Motors` shows a short pick list, because `TMCV` (Tata Motors Limited) and `TMPV` (Tata Motors Passenger Vehicles Limited) are both close.

This applies to Kite Deep Analysis at `/share-market/kite/deep-analysis` and Tickertape Deep Analysis at `/share-market/tickertape/deep-analysis`. Both pages use the same search form.

## Why search fails today

Deep Analysis currently treats unmatched text as a ticker. `normalizeSearchSymbol` strips spaces, so `Cummins India` becomes `CUMMINSINDIA`. Portfolio name matching runs only against the signed-in person's holdings. The price lookup then asks Yahoo for `CUMMINSINDIA.NS`, which is not a listed symbol. The NSE ticker is `CUMMINSIND`.

Live search APIs already used elsewhere in the app do not close this gap by themselves:

- Tickertape `https://api.tickertape.in/stocks/search?text=Cummins India` returns `CUMMINSIND` / `Cummins India Ltd`.
- The same Tickertape call with `CUMMINSINDIA` returns no rows.
- Yahoo and Moneycontrol search also return no rows for `CUMMINSINDIA`.

The resolver therefore matches against a local NSE symbol and company-name catalog first.

## Catalog

NSE publishes the equity master at `https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv`. Columns used: `SYMBOL`, `NAME OF COMPANY`, `SERIES`, `DATE OF LISTING`, `ISIN NUMBER`. `DATE OF LISTING` is stored as `securities.listed_date`.

Only `SERIES = EQ` rows are kept. On 24 Dec 2026 that file held 2,459 EQ names, including `CUMMINSIND,Cummins India Limited` and `COALINDIA,Coal India Limited`. `TATAMOTORS` is not on that list. The current Tata Motors names are `TMCV` and `TMPV`.

Flyway `V65` adds search columns to the existing empty tables from `V61`:

- `securities.compact_name TEXT NOT NULL DEFAULT ''`
- `securities.core_name TEXT NOT NULL DEFAULT ''`
- `securities.search_vector tsvector`
- GIN index on `securities.search_vector`
- index on `securities.compact_name`
- index on `symbol_history (symbol)` already exists as `idx_symbol_history_lookup`

`compact_name` is the company name uppercased with every non-alphanumeric character removed. `Cummins India Limited` becomes `CUMMINSINDIALIMITED`.

`core_name` is built from the company-name tokens, not from `compact_name`. Split the uppercased name on non-alphanumeric characters, drop these noise tokens, then join what remains: `LTD`, `LIMITED`, `INC`, `INCORPORATED`, `PLC`, `CORP`, `CORPORATION`, `COMPANY`, `CO`, `THE`, `OF`, `AND`, `PVT`, `PRIVATE`, `INDIA`, `INDIAN`. `Cummins India Limited` becomes `CUMMINS`.

The query has the same two forms. Compact query: uppercase and strip non-alphanumerics, so `Cummins India` becomes `CUMMINSINDIA`. Core query: tokenize the original text, drop the same noise tokens, then join. `Cummins India` becomes `CUMMINS`. A compacted query with no spaces, such as `CUMMINSINDIA`, keeps that compact form; core comparison is used only when tokenizing the original text produced a different core query, or when the compact query equals a stored `core_name`.

`search_vector` is `to_tsvector('simple', symbol || ' ' || company_name)`. Ranking of leftover text uses Postgres full-text. Compact matching runs first, because `CUMMINSINDIA` is one token and full-text will not join `Cummins` to `India`.

A loader bean with one Spring constructor downloads the CSV, upserts `securities` by ISIN, and writes current NSE rows to `symbol_history` with `exchange = 'NSE'`, `series = 'EQ'`, `effective_to` null. A symbol that disappears from the CSV gets `effective_to` set to the load date. The loader runs at startup when the catalog is empty, and once a day after that. A failed download keeps the last saved catalog. If the catalog is still empty, resolve falls back to Tickertape search and then to the typed ticker.

No new vendor is added. NSE is the exchange master for symbols already priced through Yahoo. Tickertape search is already called by fundamentals and holding briefs. Embeddings are not used.

## Resolve API

`GET /api/analytics/symbols/resolve?q=`

The endpoint requires a signed-in session, same as the other `/api/analytics/**` routes. `q` is required, trimmed, 1 to 80 characters. A blank or over-long `q` returns 400 `VALIDATION_ERROR`.

Response `data`:

```json
{
  "query": "CUMMINSINDIA",
  "unique": true,
  "matches": [
    {
      "symbol": "CUMMINSIND",
      "companyName": "Cummins India Limited",
      "exchange": "NSE",
      "score": 90,
      "reason": "name_prefix"
    }
  ]
}
```

`matches` holds at most 5 rows, highest score first, then longer symbol, then symbol A–Z. Each row has `symbol`, `companyName`, `exchange`, `score`, and `reason`.

`unique` is true only when all of these hold:

- the top match has `score >= 85`
- there is no second match, or the top score is at least 10 points above the second

Otherwise `unique` is false. An empty `matches` list is a miss.

## Match order

Normalize the query the same way the page does today: trim, uppercase, strip `.NS` / `.BO`, strip `-EQ` / `-BE` / `-BZ` / `-SM`. Keep the original trimmed text as well, so `Cummins India` can still be read as words.

Score each current NSE EQ row. Keep the highest matching rule for that row:

| Score | Reason | Rule |
| --- | --- | --- |
| 100 | `exact_symbol` | Compact query equals the NSE symbol |
| 95 | `exact_compact_name` | Compact query equals `compact_name`, or core query equals `core_name` |
| 90 | `name_prefix` | `compact_name` starts with the compact query, or `core_name` starts with the core query |
| 85 | `query_startswith_symbol` | Compact query starts with the NSE symbol, and the symbol is at least 4 characters |
| 80 | `symbol_prefix` | NSE symbol starts with the compact query, and the compact query is at least 3 characters |
| 70 | `name_contains` | `compact_name` contains the compact query, or `core_name` contains the core query |
| 60 | `fts` | Postgres `search_vector @@ plainto_tsquery('simple', original query)` |

Drop scores below 60. Exact symbol match may use a short ticker such as `LT`. Every other rule requires a compact query of at least 3 characters. `name_contains` and `fts` also require at least 5 characters, so a query such as `INDIA` does not flood the list.

Exact symbol match wins even when the symbol ends in `INDIA`. `COALINDIA` stays `COALINDIA`. The resolver never strips `INDIA` from a query that is already an exact symbol.

Worked results from the 24 Dec 2026 NSE file:

- `CUMMINSINDIA` → unique `CUMMINSIND` / `Cummins India Limited` (`name_prefix`, 90)
- `Cummins India` → unique `CUMMINSIND` / `Cummins India Limited` (`exact_compact_name`, 95)
- `CUMMINS` → unique `CUMMINSIND` / `Cummins India Limited` (`exact_compact_name`, 95)
- `CUMMINSIND` → unique `CUMMINSIND` (`exact_symbol`, 100)
- `COALINDIA` → unique `COALINDIA` (`exact_symbol`, 100)
- `HDFC Bank` → unique `HDFCBANK` (`exact_symbol`, 100, compact query equals symbol)
- `Tata Motors` → not unique: `TMCV` 95 and `TMPV` 90
- `SBIN` → unique `SBIN` / `State Bank of India`

If the catalog returns no row with score >= 60, Tickertape search runs in this order, stopping at the first non-empty result list:

1. the original trimmed query
2. the original query with a space inserted before a trailing `INDIA`, `LTD`, or `LIMITED`, when that suffix is present
3. the compact query with a trailing `INDIA` removed, only when the compact query is not an exact NSE symbol

Tickertape rows map `stock.info.ticker` to `symbol` and `stock.info.name` to `companyName`. Keep only NSE or BSE equity tickers. If Tickertape returns exactly one such ticker, that row gets score 90, reason `tickertape`, and `unique` is true. If it returns two to five tickers, each row gets score 75, reason `tickertape`, and `unique` is false, so the page shows the pick list. If Tickertape is unreachable, `matches` stays empty.

## Page flow

Components still do not call APIs. The Deep Analysis page calls the analytics composable, which calls `analytics.service.js`.

On **Build Stock Plan**:

1. If the person is signed out, open the sign-in popup.
2. If `matchPortfolioHolding` finds a holding, use that holding's symbol and name. Portfolio match stays first.
3. Otherwise call resolve with the raw search text.
4. If `unique` is true, set the search box to the matched symbol, show `SYMBOL · Company Name`, switch to the plan tab, and load 10-year analytics for that symbol.
5. If `unique` is false and `matches` is not empty, show a pick list under the search box. Each row is a button labeled `SYMBOL · Company Name`. Choosing a row runs step 4 for that symbol.
6. If `matches` is empty, keep today's path: normalize the typed text as a ticker and load it. If prices are missing, keep the current message asking the person to check the NSE/BSE symbol.

The pick list uses the existing page width. It is a short list under the search field, not a second page column. Keyboard: the list is in tab order, Enter on a row selects it.

The datalist of suggestions can keep showing holding symbols and lake symbols. Resolve does not depend on that datalist.

## Failures

- Resolve 401: the page asks the person to sign in.
- Resolve 400: the page shows the validation message and does not load a stock.
- Resolve network or 5xx: the page falls back to today's ticker path with the normalized text.
- Catalog download failure: last saved NSE rows stay in use.
- Empty catalog and Tickertape failure: empty matches, then today's ticker path.
- Ambiguous matches: no stock loads until the person picks a row.

A resolved symbol still goes through the existing 10-year price lookup. Resolve does not fetch prices.

## Tests

Server:

- Unit tests for the matcher, using a fixture of NSE rows that includes `CUMMINSIND`, `COALINDIA`, `HDFCBANK`, `SBIN`, `TMCV`, and `TMPV`. Cover every worked result above.
- Unit test: `COALINDIA` is an exact symbol and is not rewritten to `COAL`.
- Unit test: Tickertape fallback is used only when the catalog returns no match, and `CUMMINSINDIA` is rewritten before that call.
- Controller test: blank `q` is 400; unauthenticated resolve is 401; a signed-in resolve returns the match payload.
- Spring context smoke test loads the new loader and resolver beans, and the updated `QuantAnalyticsController` constructor. Mocked unit tests alone are not enough.
- Flyway `V65` is the only schema change.

Client:

- Search submit with no portfolio match calls resolve.
- Unique `CUMMINSINDIA` result loads `CUMMINSIND` and shows the company name.
- Non-unique `Tata Motors` result shows the pick list and does not load a plan until a row is chosen.
- A portfolio holding still wins over resolve.
- Resolve failure falls back to the typed ticker.

## Out of scope

- BSE-only names that are absent from the NSE EQ file
- Mutual fund search
- Embedding or LLM resolution
- Changing Yahoo price lookup, except that it now receives the resolved NSE symbol
- Editing `CURSOR_PLAN_UX.md` steps
