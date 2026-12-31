# Industry membership and peer scoring

## Database
Flyway V70 adds `issuer_industry_master`: one sourced basic-industry code per ISIN,
with observation date, industry group and basic-industry label. It seeds ten
agrochemical issuers, reconciled with the 23 Dec 2026 NSE CM bhavcopy. The seed
is deliberately NOT a comprehensive list of listed companies.

The existing `exchange-reference` job accepts an optional `industries.csv`
alongside listings, coverage, actions and sessions:

```csv
isin,basic_industry_code,industry_group,basic_industry,source_url,observed_on
INE221J01015,IN010102002,Fertilizers & Agrochemicals,Pesticides & Agrochemicals,https://www.nseindia.in/get-quote/equity/SHARDACROP/Sharda-Cropchem-Limited,2026-12-30
```

Supply a verified, licensed exchange/vendor classification export normalized
to these columns. Import uses an atomic upsert and will not overwrite a newer
observation with an older one. The job invocation is
`--job=exchange-reference --param=directory:/path/to/reference-directory`
using the existing job-mode configuration. Importing is not dependent on cached
fundamentals. A later sourced export can add or reclassify any ISIN.
No complete exchange classification export was available during this change.

Coverage check (read-only):
```sql
SELECT count(DISTINCT p.isin) AS active_issuers,
       count(DISTINCT m.isin) AS classified_issuers
FROM market_directory p LEFT JOIN issuer_industry_master m ON m.isin=p.isin
WHERE p.delisted_on IS NULL AND p.status NOT IN ('SUSPENDED','DELISTED')
  AND (p.venue='BSE' OR (p.venue='NSE' AND p.series='EQ'));
```

## Discovery and display
- Imported basic industry codes override conflicting provider taxonomy. The
  curated CAMS/market-infrastructure distinctions remain separate.
- All imported active directory members are returned, one preferred listing per
  ISIN. The peer response now reads cached fundamentals only and returns every
  identified member immediately. Cache misses are queued before stale populated
  rows. A shared single-worker queue deduplicates by listing identity, rechecks
  the database, and uses the existing Yahoo and NSE filing providers (BSE uses
  its exact listing cache). Successful provider data is saved by those services.
  No fixed daily peer cap. Temporary failures retry after 15, 60 and 180 seconds;
  after exhaustion a 15-minute cooldown prevents tight repeated requests.
  At most 1,024 outstanding/cooldown entries protect memory and provider load;
  overflow is explicitly deferred and can be queued by subsequent polls.
  Jobs are in-process; a restart loses queued work, but the next peer visit
  re-enqueues missing data and successful persisted observations survive.
- Without an imported industry classification, the legacy provider discovery
  is supplemented by the full exact directory classification, without the old
  twelve-reference display cap. This fallback is not an official complete industry
  roster and is labelled accordingly.
- The Industry peers table independently lists known members, dated metrics and
  missing data. While background work is pending, the client polls only the peer
  endpoint from both single-stock analysis and multi-stock comparison (initially
  every 3 seconds, then every 10 seconds, at most 90 polls per view),
  retains existing results, and cancels polling on a stock or account change.
  Ranking and valuation recompute from eligible evidence; missing/non-comparable
  metrics remain blank, not zero. Quality rank uses only eligible common metrics, excludes related
  businesses and preserves conservative scoring and switching thresholds.
  Imported industries can rank the entire eligible common panel instead of three.
- Full-market coverage requires a real classification import; this change does
  not fabricate industry codes or imply that the initial seed is complete.

## Complete taxonomy and incremental membership (V71)

The July 2023 NSE Indices classification structure contains 59 industries and
197 basic industries. The bundled `analytics/nse-industry-taxonomy-2023-07.csv`
contains their code/label pairs (not the underlying definitions). Source:
https://www.niftyindices.com/docs/default-source/default-document-library/nse-indices_industry-classification-structure-2023-07.pdf

The taxonomy enumerates possible categories, **not** the companies assigned to
them. V71 adds sourced memberships for heavy electrical equipment, life
insurance and the separately classified ISGEC/JNK businesses. The December 23
NSE EQ archive verifies their identities; V70 and V71 together cover 28 of the
2,450 distinct regular-equity issuer ISINs found in that file. This measures
the shipped seeds against one archive, not the live database's full coverage.

- Direct peers use identical sourced basic-industry codes. There is no
  fixed output cap for exact cached industry membership. A bounded broad
  price-universe scan and bounded live provider attempts remain in place.
- A partially imported roster also retains additional *exact* directory
  industry matches and provider-industry candidates resolved to a unique
  active exchange listing. They are unverified candidates, not scored members.
  A conflicting official code prevents admission on that fallback.
- Related business comparisons are independent of exchange membership. For
  example, ISGEC and JNK are user-requested Thermax benchmarks with different
  official industries. Max Financial is an insurance holding-company benchmark
  rather than an operating-insurer comparator in the seeded insurance cohort.
  They are shown with sources but excluded from peer medians, growth ranks,
  verified quality ranks and switches.

The same atomic `exchange-reference` importer supports `peer_benchmarks.csv`
for any sourced, symmetric business pair:

```csv
isin_a,isin_b,source_url,observed_on
INE152A01029,INE858B01029,https://www.screener.in/company/ISGEC/,2026-12-30
```

Run an audit using the existing configured job-mode environment (see
`docs/analytics/EXCHANGE_HISTORY.md`):

```bash
java -jar "$JAR" --job=exchange-industry-audit
```

The audit reports active, classified, unclassified and single-issuer industry
counts. It is read-only.

For an authorized NSE quote source, run a bounded, cache-independent issuer
classification batch with the bundled taxonomy. An operator may supply a
newer official taxonomy CSV via `--param=taxonomy:/mnt/reference/taxonomy.csv`
using columns `basic_industry_code,industry_group,basic_industry`:

```bash
java -jar "$JAR" --job=exchange-industry-sync \
  --param=allow_nse_quotes:true --param=limit:50
```

The operation processes distinct active NSE regular-equity ISINs, matches
both the quote symbol and ISIN, matches the exact industry/basic-industry
pair (ignoring punctuation differences only), and does not guess a code.
Rows missing a classification or with an identity/taxonomy mismatch are
deferred seven days so the next batch can progress. Existing observations
are refreshed after 90 days. Requests are paced at one per second; a batch
is capped at 200, and a denied or unreachable source stops the batch with
no fabricated result. Use only where the exchange permits this access;
the endpoint was not reachable in the development sandbox, and its response
schema/access may change. A licensed bulk `industries.csv` export is preferred
for production and necessary to cover BSE-only issuers. Full exchange
coverage has not been claimed or imported by this migration.
