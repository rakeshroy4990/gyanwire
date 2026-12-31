package com.gyanwire.analytics.market;

import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.analytics.duckdb.DuckDbEngine;
import com.gyanwire.analytics.duckdb.DuckDbQueryGuard;
import com.gyanwire.analytics.duckdb.LakeCatalogRepository;
import com.gyanwire.analytics.duckdb.LakeStorage;
import com.gyanwire.analytics.jobs.TradingCalendarService;
import com.gyanwire.analytics.pipeline.HistoricalPriceBackfillService;
import com.gyanwire.stocks.FundamentalsService;
import com.gyanwire.stocks.YahooChartService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;

import java.io.BufferedWriter;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.sql.Statement;
import java.time.LocalDate;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.ConcurrentHashMap;

/**
 * UC1 (10-Year Stock Price Analytics via DuckDB window functions on dual-adjusted Parquet,
 * with automatic Yahoo NSE/BSE fetch + DuckDB Parquet write-through cache for any user holding
 * or searched ticker not yet in the primary lake) and UC3 (Columnar sector & cap-tier aggregations).
 */
@Service
public class MarketAnalyticsService {

    private static final Logger log = LoggerFactory.getLogger(MarketAnalyticsService.class);
    public static final String DATASET_YAHOO_PRICES_CACHE = "silver_prices_yahoo_cache";
    public static final String DATASET_NIFTY50_PRICES = "silver_nifty50_price_index";
    private static final int YAHOO_PARQUET_FRESH_DAYS = 3;
    private static final int STANDING_PEER_TARGET = 3;
    private static final int STANDING_PEER_FETCH_LIMIT = 5;
    private final Map<String,LocalDate> bseValuationRefreshDay = new ConcurrentHashMap<>();
    private final Set<String> flatRangeRefreshAttempted = ConcurrentHashMap.newKeySet();

    private final DuckDbEngine duckDb;
    private final LakeStorage storage;
    private final LakeCatalogRepository catalog;
    private final HistoricalPriceBackfillService backfill;
    private final AnalyticsProperties props;
    private final ObjectProvider<YahooChartService> yahooChartProvider;
    private final ObjectProvider<FundamentalsService> tickertapeFundamentalsProvider;
    private final Object yahooCacheLock = new Object();
    private NseFiledFundamentalsService nseFiledFundamentals;

    @org.springframework.beans.factory.annotation.Autowired
    void setNseFiledFundamentals(NseFiledFundamentalsService service) { this.nseFiledFundamentals = service; }

    public MarketAnalyticsService(
            DuckDbEngine duckDb,
            LakeStorage storage,
            LakeCatalogRepository catalog,
            HistoricalPriceBackfillService backfill,
            AnalyticsProperties props,
            ObjectProvider<YahooChartService> yahooChartProvider,
            ObjectProvider<FundamentalsService> tickertapeFundamentalsProvider) {
        this.duckDb = duckDb;
        this.storage = storage;
        this.catalog = catalog;
        this.backfill = backfill;
        this.props = props;
        this.yahooChartProvider = yahooChartProvider;
        this.tickertapeFundamentalsProvider = tickertapeFundamentalsProvider;
    }

    /**
     * UC1: Computes 10Y CAGR (`tr_adj_close`), annualized volatility, max drawdown,
     * SMA-50 / SMA-200, RSI-14, period high/low, and recent price series for any Indian equity symbol.
     *
     * Lookup order (prioritizing real NSE/BSE prices while minimizing external web calls):
     * 1. DuckDB Yahoo write-through cache (`silver/prices_yahoo_cache.parquet`) if fresh (<= 3 days) -> 0 web calls.
     * 2. Live `YahooChartService` fetch (always 10Y window once so 1Y/3Y/5Y/10Y toggles never re-fetch),
     *    backed by Postgres `web_response_cache`, then persisted into `silver/prices_yahoo_cache.parquet`.
     * 3. If Yahoo is unreachable and an older Parquet copy exists in `silver/prices_yahoo_cache.parquet`,
     *    serve the stale DuckDB Parquet copy cleanly.
     * 4. Offline/seeded fallback: primary DuckDB Parquet (`silver/prices_daily.parquet`).
     */
    public Map<String, Object> analyze10YStock(String rawSymbol, int years) {
        return analyzeStock(rawSymbol, years, false);
    }

    public Map<String, Object> analyzeVerifiedStock(String rawSymbol, int years) {
        return analyzeVerifiedStock(rawSymbol, years, null);
    }

    public Map<String, Object> analyzeVerifiedStock(String rawSymbol, int years, LocalDate latestCompletedSession) {
        Map<String, Object> stock = IssuerFilings.attach(analyzeStock(rawSymbol, years, true, true, latestCompletedSession),
                LocalDate.now(TradingCalendarService.IST));
        // Replay of a warm price window without a session cut-off stays offline.
        boolean refresh = latestCompletedSession != null || !"DUCKDB_YAHOO_CACHE".equals(stock.get("source"));
        return attachSelectedFundamentals(stock, refresh);
    }

    private Map<String, Object> analyzeStock(String rawSymbol, int years, boolean verifiedOnly) {
        return analyzeStock(rawSymbol, years, verifiedOnly, true, null);
    }

    public Map<String, Object> analyzeSavedStock(String rawSymbol, int years) {
        return IssuerFilings.attach(analyzeStock(rawSymbol, years, true, false, null),
                LocalDate.now(TradingCalendarService.IST));
    }

    /**
     * Standing only needs company fundamentals, not full price histories. Search the
     * verified saved universe independently of the user's holdings. Reference symbols
     * allow a bounded write-through lookup even if a peer has no saved price series.
     */
    public List<Map<String, Object>> discoverStandingPeers(String rawSymbol, String rawSector,
                                                           List<String> referenceSymbols) {
        return discoverStandingPeers(rawSymbol, rawSector, referenceSymbols, LocalDate.now(TradingCalendarService.IST));
    }

    List<Map<String, Object>> discoverStandingPeers(String rawSymbol, String rawSector,
                                                     List<String> referenceSymbols, LocalDate asOf) {
        return discoverStandingPeers(rawSymbol,rawSector,referenceSymbols,asOf,null,true);
    }

    public List<Map<String,Object>> discoverCachedStandingPeers(String symbol,String sector,List<String> references) {
        return discoverStandingPeers(symbol,sector,references,LocalDate.now(TradingCalendarService.IST),null,false);
    }

    public List<Map<String,Object>> discoverBseStandingPeers(String symbol,String code,String isin) {
        return discoverBseStandingPeers(symbol,code,isin,true);
    }

    public List<Map<String,Object>> discoverCachedBseStandingPeers(String symbol,String code,String isin) {
        return discoverBseStandingPeers(symbol,code,isin,false);
    }

    private List<Map<String,Object>> discoverBseStandingPeers(String symbol,String code,String isin,boolean refresh) {
        YahooChartService yahoo=yahooChartProvider==null?null:yahooChartProvider.getIfAvailable();
        if (yahoo==null) return List.of();
        // Selected listing has no unique NSE match. Read its specific cache
        // identity; the peer scan itself is over canonical NSE issuer symbols.
        Map<String,Object> facts=yahoo.savedBseFundamentals(symbol,code,isin);
        if (facts==null || standingSector(facts.get("sector")).isEmpty() || standingSector(facts.get("industry")).isEmpty()) return List.of();
        return discoverStandingPeers(symbol, null, List.of(), LocalDate.now(TradingCalendarService.IST), facts,refresh);
    }

    /**
     * Uncapped cached membership candidates for an incomplete imported roster.
     * The exchange directory must resolve each identity; provider taxonomy is
     * context only until an independently sourced basic-industry code exists.
     */
    public List<Map<String,Object>> cachedTaxonomyCandidates(Map<String,Object> listing,String nseIssuer) {
        YahooChartService yahoo=yahooChartProvider==null?null:yahooChartProvider.getIfAvailable();
        if(yahoo==null)return List.of();
        try {
            Map<String,Object> facts=nseIssuer!=null?yahoo.savedFundamentals(nseIssuer):
                    "BSE".equals(listing.get("venue"))?yahoo.savedBseFundamentals(Objects.toString(listing.get("symbol"),""),Objects.toString(listing.get("bse_code"),""),Objects.toString(listing.get("isin"),"")):null;
            if(facts==null)return List.of();
            String sector=standingTaxonomy(facts,"sector"),industry=standingTaxonomy(facts,"industry");
            if(sector.isEmpty()||industry.isEmpty()) return List.of();
            var result=new ArrayList<Map<String,Object>>();
            for(String symbol:yahoo.savedComparableSymbols(sector,industry)) {
                if(!symbol.equals(nseIssuer)) result.add(Map.of("symbol",symbol,"exchange","NSE"));
            }
            for(var row:yahoo.savedBseValuationPeers(sector,industry)) {
                if(row.get("isin")!=null&&!Objects.equals(row.get("isin"),listing.get("isin")))result.add(row);
            }
            return result;
        } catch(RuntimeException ex) {return List.of();}
    }

    public Map<String,Object> valuationObservationHistory(Map<String,Object> stock,Instant cutoff) {
        try {
            YahooChartService yahoo=yahooChartProvider==null?null:yahooChartProvider.getIfAvailable();
            return yahoo==null?Map.of():yahoo.observeValuationHistory(stock,cutoff);
        } catch (RuntimeException ignored) { return Map.of(); }
    }

    private List<Map<String, Object>> discoverStandingPeers(String rawSymbol, String rawSector,
                                                     List<String> referenceSymbols, LocalDate asOf, Map<String,Object> exactBseFacts,boolean refresh) {
        String selected = DuckDbQueryGuard.requireSymbol(rawSymbol);
        Map<String, Object> selectedSaved = exactBseFacts;
        try { if (exactBseFacts==null) selectedSaved = findSavedFundamentals(selected); }
        catch (RuntimeException ignored) { /* issuer filings remain available */ }
        Map<String, Object> selectedRow = exactBseFacts!=null?Map.of("fundamentals",exactBseFacts):standingRow(selected, selectedSaved, asOf);
        Map<?,?> selectedFacts=selectedRow.get("fundamentals") instanceof Map<?,?> f?f:Map.of();
        YahooChartService yahoo = yahooChartProvider == null ? null : yahooChartProvider.getIfAvailable();
        if (exactBseFacts==null && yahoo!=null) {
            try {
                Map<String,Object> saved=yahoo.savedFundamentals(selected);
                if (saved!=null && "YAHOO_LIVE_FUNDAMENTALS".equals(saved.get("source"))
                        && !standingSector(saved.get("sector")).isEmpty() && !standingSector(saved.get("industry")).isEmpty()) {
                    var taxonomy=new LinkedHashMap<String,Object>();
                    taxonomy.put("providerSector",saved.get("sector"));
                    taxonomy.put("providerIndustry",saved.get("industry"));
                    selectedFacts=taxonomy;
                }
            } catch (RuntimeException ignored) { /* saved filing taxonomy remains usable */ }
        }
        String sector = standingTaxonomy(selectedFacts,"sector");
        if (sector.isEmpty()) sector = standingSector(rawSector);
        Set<String> references = new java.util.LinkedHashSet<>();
        for (String raw : referenceSymbols.stream().limit(12).toList()) {
            try { references.add(DuckDbQueryGuard.requireSymbol(raw)); }
            catch (IllegalArgumentException ignored) { /* ignore invalid optional references */ }
        }
        Set<String> candidates = new java.util.LinkedHashSet<>(references);
        Set<String> exactCached = new java.util.LinkedHashSet<>();
        candidates.addAll(IssuerFilings.symbolsForSector(sector, asOf));
        String industry = standingTaxonomy(selectedFacts,"industry");
        // The cache contains searched issuers without price history. Retrieve
        // exact-industry symbols before scanning the limited price universe.
        if (yahoo != null && !sector.isEmpty() && !industry.isEmpty()) {
            try {
                for (String candidate : yahoo.savedComparableSymbols(sector, industry)) {
                    try { String identity=DuckDbQueryGuard.requireSymbol(candidate); candidates.add(identity); exactCached.add(identity); }
                    catch (IllegalArgumentException ignored) { /* invalid cached symbol */ }
                }
            } catch (RuntimeException ignored) { /* retain existing discovery sources */ }
        }
        Map<String, Map<String, Object>> localBySymbol = new LinkedHashMap<>();
        if (!sector.isEmpty()) {
            // The local fundamentals snapshot may include companies without price history.
            try {
                var dataset = catalog.findVerifiedDataset(HistoricalPriceBackfillService.DATASET_FUNDAMENTALS_CURRENT);
                if (dataset.isPresent()) {
                    Path path = storage.resolveReadablePath(dataset.get().activeUri());
                    if (Files.exists(path)) {
                        duckDb.queryRows("""
                                SELECT symbol, company_name, sector, cap_tier, as_of_date,
                                       ttm_revenue_cr, revenue_yoy_pct, roe_pct, debt_to_equity,
                                       opm_pct, promoter_holding_pct, inorganic_ma_flag, dividend_yield_pct
                                FROM read_parquet(?)
                                WHERE data_origin = 'VERIFIED_MARKET' AND LOWER(TRIM(sector)) = ?
                                ORDER BY as_of_date DESC, symbol
                                """, List.of(path.toAbsolutePath().toString(), sector), 250)
                                .forEach(row -> {
                                    String symbol = String.valueOf(row.get("symbol"));
                                    Map<String, Object> sourced = new LinkedHashMap<>(row);
                                    sourced.put("source", dataset.get().provider());
                                    localBySymbol.putIfAbsent(symbol, sourced);
                                    candidates.add(symbol);
                                });
                    }
                }
            } catch (RuntimeException ignored) { /* saved Yahoo data remains available */ }
            try { candidates.addAll(listVerifiedSymbols()); }
            catch (RuntimeException ignored) { /* sector snapshot and references remain available */ }
        }
        candidates.remove(selected);
        exactCached.remove(selected);
        Map<String, Map<String, Object>> rows = new LinkedHashMap<>();
        Set<String> ready = new java.util.LinkedHashSet<>();
        Set<String> currentLocalSymbols = new java.util.LinkedHashSet<>();
        // The broad price-universe scan is bounded, but exact cached industry
        // members must never disappear because of that unrelated scan limit.
        var cacheCandidates=new java.util.LinkedHashSet<>(exactCached);
        cacheCandidates.addAll(candidates.stream().limit(500).toList());
        // First pass: exhaust saved records before spending any provider requests.
        for (String candidate : cacheCandidates) {
            try {
                Map<String, Object> local = localBySymbol.get(candidate);
                if (local == null && references.contains(candidate)) {
                    local = findLocalFundamentals(candidate, true);
                    if (local != null) localBySymbol.put(candidate, local);
                }
                Map<String, Object> row = standingRow(candidate, FundamentalsMerge.merge(local, null, null), asOf);
                boolean currentLocal = hasCurrentStandingMetrics(row, asOf);
                if (currentLocal) currentLocalSymbols.add(candidate);
                Map<String, Object> saved = null;
                // Current filing metrics need not be refreshed, but peer valuation
                // requires an independently dated market-provider snapshot.
                if (yahoo != null) {
                    try { saved = yahoo.savedFundamentals(candidate); }
                    catch (RuntimeException ignored) { /* filed figures are independent of provider availability */ }
                    row = standingRow(candidate, mergeStandingFundamentals(local, saved, currentLocal), asOf);
                }
                if (references.contains(candidate)) row = attachPeerPublished(row, candidate, asOf, false);
                if (!(row.get("fundamentals") instanceof Map<?, ?> available)) continue;
                if (!references.contains(candidate) && !sector.equals(standingTaxonomy(available,"sector"))) continue;
                if (!references.contains(candidate) && isStandingComparator(candidate, references, sector, industry, available)) {
                    row = attachPeerPublished(row, candidate, asOf, false);
                }
                if (!refresh && !sector.isEmpty() && !industry.isEmpty()
                        && sector.equals(standingTaxonomy(available,"sector")) && industry.equals(standingTaxonomy(available,"industry"))) {
                    Map<?,?> quality=row.get("fundamentals") instanceof Map<?,?> f?f:Map.of();
                    row.put("peerRefreshNeeded",(yahoo!=null&&!YahooChartService.isUsableSavedFundamentals(saved))
                            ||(nseFiledFundamentals!=null&&!hasPublishedQuality(quality,asOf)));
                }
                rows.put(candidate, row);
                if (isStandingComparator(candidate, references, sector, industry, available)
                        && hasFreshStandingValuation(saved, industry)) {
                    ready.add(candidate);
                }
            } catch (RuntimeException ignored) { /* one unavailable peer cannot block the rest */ }
        }

        // Second pass: fill only the selected stock's peer/valuation shortfall. Never fetch
        // arbitrary symbols from the broad saved universe or their price history.
        // Yahoo's existing fundamentals method rechecks DB, writes successful
        // responses to the shared persistent cache, and falls back to stale DB data.
        if (refresh && yahoo != null && ready.size() < STANDING_PEER_TARGET) {
            int attempts = 0;
            for (String candidate : candidates.stream().limit(500).toList()) {
                if (ready.size() >= STANDING_PEER_TARGET || attempts >= STANDING_PEER_FETCH_LIMIT || yahoo.isProviderCoolingDown()) break;
                if (ready.contains(candidate)) continue;
                Map<String, Object> previous = rows.get(candidate);
                Map<?, ?> available = previous != null && previous.get("fundamentals") instanceof Map<?, ?> f
                        ? f : Map.of();
                if (!isStandingComparator(candidate, references, sector, industry, available)) continue;
                attempts++;
                try {
                    Map<String, Object> fetched = yahoo.fundamentals(candidate);
                    if (fetched == null) continue;
                    Map<String, Object> row = standingRow(candidate,
                            mergeStandingFundamentals(localBySymbol.get(candidate), fetched, currentLocalSymbols.contains(candidate)), asOf);
                    if (!(row.get("fundamentals") instanceof Map<?, ?> found)
                            || !isStandingComparator(candidate, references, sector, industry, found)) continue;
                    row = attachPeerPublished(row, candidate, asOf, false);
                    rows.put(candidate, row);
                    if (hasFreshStandingValuation(fetched, industry)) {
                        ready.add(candidate);
                    }
                } catch (RuntimeException ignored) { /* retain the saved row on provider failure */ }
            }
        }
        // Exchange filings are a separate provider, not blocked by Yahoo's cooldown.
        // Try only known same-business candidates and only for missing filed quality.
        if (refresh && nseFiledFundamentals != null) {
            int filingAttempts = 0;
            int filedPeers = 0;
            for (String candidate : candidates.stream().limit(500).toList()) {
                Map<String, Object> row = rows.getOrDefault(candidate, standingRow(candidate, null, asOf));
                Map<?, ?> available = row.get("fundamentals") instanceof Map<?, ?> f ? f : Map.of();
                if (!isStandingComparator(candidate, references, sector, industry, available)) continue;
                if (hasPublishedQuality(available, asOf)) { filedPeers++; continue; }
                if (filedPeers >= STANDING_PEER_TARGET || filingAttempts >= STANDING_PEER_FETCH_LIMIT) continue;
                filingAttempts++;
                row = attachPeerPublished(row, candidate, asOf, true);
                if (row.get("fundamentals") instanceof Map<?, ?> found) {
                    rows.put(candidate, row);
                    if (hasPublishedQuality(found, asOf)) filedPeers++;
                }
            }
        }
        var result=new ArrayList<>(rows.values());
        if (yahoo!=null && !sector.isEmpty() && !industry.isEmpty()) {
            try {
                var bsePeers=new LinkedHashMap<String,Map<String,Object>>();
                for (var peer:yahoo.savedBseValuationPeers(sector,industry)) {
                    if (!eligibleBseIdentity(peer,selected,exactBseFacts)) continue;
                    if (peer.get("fundamentals") instanceof Map<?,?> raw) {
                        var row=bseValuationRow(peer,raw);
                        if (!refresh) {
                            @SuppressWarnings("unchecked") var facts=(Map<String,Object>)raw;
                            row.put("peerRefreshNeeded",!YahooChartService.isUsableSavedFundamentals(facts));
                        }
                        bsePeers.putIfAbsent(String.valueOf(peer.get("isin")),row);
                    }
                }
                if (refresh && exactBseFacts!=null) {
                    try { fillBseValuationShortfall(yahoo,selected,exactBseFacts,sector,industry,result,bsePeers); }
                    catch (RuntimeException ignored) { /* preserve available cached peers */ }
                }
                result.addAll(bsePeers.values());
            } catch (RuntimeException ignored) { /* optional cache, do not block other peers */ }
        }
        return result;
    }

    private static boolean eligibleBseIdentity(Map<String,Object> peer,String selected,Map<String,Object> selectedFacts) {
        return peer.get("isin") instanceof String isin && !isin.isBlank() && !selected.equals(peer.get("symbol"))
                && (selectedFacts==null || !Objects.equals(selectedFacts.get("isin"),isin));
    }

    @SuppressWarnings("unchecked")
    private static Map<String,Object> bseValuationRow(Map<String,Object> peer,Map<?,?> raw) {
        var normalized=new LinkedHashMap<>(peer);
        normalized.put("found",true);
        normalized.put("exchange","BSE");
        normalized.put("issuerSymbol",peer.get("symbol")+".BO");
        normalized.put("valuationOnly",true);
        normalized.put("fundamentals",FundamentalsMerge.merge(null,(Map<String,Object>)raw,null));
        return normalized;
    }

    /** At most two additional BSE-only provider attempts per issuer/day. Read
     * cached industry candidates first; directory classification alone cannot score. */
    private void fillBseValuationShortfall(YahooChartService yahoo,String selected,Map<String,Object> selectedFacts,
                                          String sector,String industry,List<Map<String,Object>> nsePeers,
                                          Map<String,Map<String,Object>> bsePeers) {
        LocalDate today=LocalDate.now(java.time.ZoneOffset.UTC);
        if (yahoo.isProviderCoolingDown() || !hasCurrentComparableMultiple(selectedFacts,today)
                || hasThreeComparableMultiples(selectedFacts,nsePeers,bsePeers.values(),today)) return;
        String issuer=Objects.toString(selectedFacts.get("isin"),"");
        if (issuer.isBlank()) return;
        // Atomic once-per-day admission even if several browser tabs request peers.
        if (today.equals(bseValuationRefreshDay.put(issuer,today))) return;
        var candidates=new LinkedHashMap<String,Map<String,Object>>(bsePeers);
        for (var peer:yahoo.bseValuationCandidates(sector,industry)) {
            if (eligibleBseIdentity(peer,selected,selectedFacts))
                candidates.putIfAbsent(String.valueOf(peer.get("isin")),peer);
        }
        int attempts=0;
        for (var peer:candidates.values()) {
            if (attempts>=2 || yahoo.isProviderCoolingDown()
                    || hasThreeComparableMultiples(selectedFacts,nsePeers,bsePeers.values(),today)) break;
            String symbol=Objects.toString(peer.get("symbol"),""),code=Objects.toString(peer.get("bseCode"),""),isin=Objects.toString(peer.get("isin"),"");
            if (!symbol.matches("[A-Z0-9&_-]{1,32}") || !code.matches("[0-9]{6}") || !isin.matches("INE[A-Z0-9]{4}01[A-Z0-9]{2}[0-9]")) continue;
            Map<String,Object> saved=yahoo.savedBseFundamentals(symbol,code,isin);
            if (YahooChartService.isUsableSavedFundamentals(saved)) continue;
            attempts++;
            try {
                var refreshed=yahoo.bseFundamentals(symbol,code,isin);
                if (refreshed==null || !isin.equals(refreshed.get("isin")) || !code.equals(refreshed.get("bseCode"))
                        || !(symbol+".BO").equals(refreshed.get("symbol")) || !"YAHOO_LIVE_FUNDAMENTALS".equals(refreshed.get("source"))
                        || !sector.equals(standingTaxonomy(refreshed,"sector")) || !industry.equals(standingTaxonomy(refreshed,"industry"))) continue;
                bsePeers.put(isin,bseValuationRow(peer,refreshed));
            } catch (RuntimeException ignored) { /* preserve last valid snapshot */ }
        }
    }

    private static boolean hasCurrentComparableMultiple(Map<?,?> facts,LocalDate today) {
        return List.of("trailing_pe","pb").stream().anyMatch(k->multipleDate(facts,k,today)!=null);
    }

    private static boolean hasThreeComparableMultiples(Map<?,?> selected,List<Map<String,Object>> nsePeers,
                                                       java.util.Collection<Map<String,Object>> bsePeers,LocalDate today) {
        var candidates=new ArrayList<>(nsePeers);candidates.addAll(bsePeers);
        for (String key:List.of("trailing_pe","pb")) {
            String stamp=multipleDate(selected,key,today);
            if (stamp==null) continue;
            var distinct=new java.util.HashSet<String>();
            for (var peer:candidates) {
                if (!(peer.get("fundamentals") instanceof Map<?,?> facts)
                        || !Objects.equals(standingTaxonomy(selected,"sector"),standingTaxonomy(facts,"sector"))
                        || !Objects.equals(standingTaxonomy(selected,"industry"),standingTaxonomy(facts,"industry"))
                        || !stamp.equals(multipleDate(facts,key,today))) continue;
                String issuer=Objects.toString(peer.get("isin"),Objects.toString(facts.get("isin"),""));
                String symbol=Objects.toString(peer.get("symbol"),"");
                if (!issuer.isBlank()) distinct.add(issuer);
                else if (!symbol.isBlank()) distinct.add(symbol);
            }
            if (distinct.size()>=3) return true;
        }
        return false;
    }

    /** Conservative admission check; the UI still checks distinct issuer, model and valuation basis. */
    private static String multipleDate(Map<?,?> facts,String key,LocalDate today) {
        if (!(facts.get(key) instanceof Number n) || !Double.isFinite(n.doubleValue()) || n.doubleValue()<=0) return null;
        if (facts.get(key.equals("pb")?"bookValue":"eps_ttm") instanceof Number d && d.doubleValue()<=0) return null;
        Map<?,?> e=facts.get("metricEvidence") instanceof Map<?,?> all && all.get(key) instanceof Map<?,?> field?field:Map.of();
        Object source=e.containsKey("source")?e.get("source"):facts.get("source");
        Object period=e.containsKey("period")?e.get("period"):facts.get("as_of_date");
        Object retrieved=e.containsKey("retrievedAt")?e.get("retrievedAt"):facts.get("fetchedAt");
        if (!"YAHOO_LIVE_FUNDAMENTALS".equals(source) || e.get("publishedAt")!=null) return null;
        LocalDate p=parseDate(period), observed=parseDate(retrieved);
        return p!=null && today.equals(observed) && !p.isAfter(today) && !p.isBefore(today.minusDays(200))?p+":"+observed:null;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> attachPeerPublished(Map<String, Object> row, String symbol, LocalDate asOf, boolean web) {
        Map<String, Object> facts = row.get("fundamentals") instanceof Map<?, ?> map
                ? new LinkedHashMap<>((Map<String, Object>) map) : new LinkedHashMap<>();
        facts = FundamentalsMerge.overlayEvidence(facts, findPublishedFundamentals(symbol, asOf), asOf);
        if (nseFiledFundamentals != null) {
            facts = FundamentalsMerge.overlayEvidence(facts, nseFiledFundamentals.saved(symbol, asOf), asOf);
            if (web && !hasPublishedQuality(facts, asOf)) {
                facts = FundamentalsMerge.overlayEvidence(facts, nseFiledFundamentals.fundamentals(symbol, asOf), asOf);
            }
        }
        if (facts.isEmpty()) return row;
        Map<String, Object> result = new LinkedHashMap<>(row);
        result.put("fundamentals", facts);
        return result;
    }

    private static boolean hasPublishedQuality(Map<?, ?> facts, LocalDate asOf) {
        if (!(facts.get("metricEvidence") instanceof Map<?, ?> evidence)) return false;
        int count = 0;
        for (String key : List.of("revenue_yoy_pct", "opm_pct", "roe_pct", "nii_yoy_pct",
                "nim", "roa_pct", "gnpa_pct", "nnpa_pct", "cet1_pct", "premium_growth_pct",
                "vnb_margin_pct", "persistency_pct", "solvency_ratio", "aum_growth_pct",
                "cc_growth_pct", "ebit_margin_pct", "roce_pct")) {
            if (!(facts.get(key) instanceof Number) || !(evidence.get(key) instanceof Map<?, ?> field)) continue;
            LocalDate period = parseDate(field.get("period")), published = parseDate(field.get("publishedAt"));
            if (period != null && published != null && !period.isAfter(published) && !published.isAfter(asOf)
                    && !period.isBefore(asOf.minusDays(200)) && ++count >= 3) return true;
        }
        return false;
    }

    /** Selected stock only: published DB data first, then the shared cached provider pipeline. */
    @SuppressWarnings("unchecked")
    Map<String, Object> attachSelectedFundamentals(Map<String, Object> stock) {
        return attachSelectedFundamentals(stock, true);
    }

    private Map<String, Object> attachSelectedFundamentals(Map<String, Object> stock, boolean refresh) {
        if (!Boolean.TRUE.equals(stock.get("found"))) return stock;
        String symbol = String.valueOf(stock.get("symbol"));
        LocalDate asOf = LocalDate.now(TradingCalendarService.IST);
        Map<String, Object> fundamentals = stock.get("fundamentals") instanceof Map<?, ?> map
                ? new LinkedHashMap<>((Map<String, Object>) map) : new LinkedHashMap<>();
        Map<String, Object> published = findPublishedFundamentals(symbol, asOf);
        fundamentals = FundamentalsMerge.overlayEvidence(fundamentals, published, asOf);
        if (nseFiledFundamentals != null) {
            fundamentals = FundamentalsMerge.overlayEvidence(fundamentals, nseFiledFundamentals.saved(symbol, asOf), asOf);
            if (refresh && (!hasPublishedQuality(fundamentals, asOf)
                    || nseFiledFundamentals.needsGrowthRefresh(symbol, asOf))) {
                fundamentals = FundamentalsMerge.overlayEvidence(fundamentals, nseFiledFundamentals.fundamentals(symbol, asOf), asOf);
            }
        }
        YahooChartService yahoo = yahooChartProvider == null ? null : yahooChartProvider.getIfAvailable();
        if (yahoo != null) {
            try {
                Map<String, Object> provider = yahoo.savedFundamentals(symbol);
                fundamentals = FundamentalsMerge.overlayEvidence(fundamentals, provider, asOf);
                if (refresh && YahooChartService.isUsableSavedFundamentals(provider) && !provider.containsKey("annualAttemptAt")
                        && !provider.containsKey("growth_eps_3y_pct")) {
                    var enriched = yahoo.supplementAnnual(symbol, provider);
                    if (enriched != null) fundamentals = FundamentalsMerge.overlayEvidence(fundamentals, enriched, asOf);
                }
                if (refresh && !YahooChartService.isUsableSavedFundamentals(provider) && !yahoo.isProviderCoolingDown()) {
                    provider = yahoo.fundamentals(symbol);
                    // A failed refresh must still return the previous database fields.
                    fundamentals = FundamentalsMerge.overlayEvidence(fundamentals, provider, asOf);
                }
                // The provider already persists successful responses in web_response_cache.
            } catch (RuntimeException ignored) { /* retain published and previously saved fields */ }
        }
        if (fundamentals.isEmpty()) return stock;
        Map<String, Object> result = new LinkedHashMap<>(stock);
        result.put("fundamentals", fundamentals);
        return result;
    }

    /** Reuse the same verified, publication-dated dataset that the replay engine uses. */
    private Map<String, Object> findPublishedFundamentals(String symbol, LocalDate asOf) {
        try {
            var dataset = catalog.findVerifiedDataset("silver_fundamentals_pit");
            if (dataset.isEmpty()) return null;
            Path path = storage.resolveReadablePath(dataset.get().activeUri());
            if (path == null || !Files.exists(path)) return null;
            var rows = duckDb.queryRows("""
                    SELECT period_end AS as_of_date, published_at, roe_pct, debt_to_equity,
                           opm_pct, revenue_yoy_pct, dividend_yield_pct, promoter_holding_pct
                    FROM read_parquet(?)
                    WHERE UPPER(symbol) = UPPER(?) AND data_origin = 'VERIFIED_MARKET'
                      AND period_end <= CAST(? AS DATE)
                      AND published_at <= CAST(? AS TIMESTAMPTZ)
                      AND published_at >= CAST(period_end AS TIMESTAMPTZ)
                    ORDER BY period_end DESC, published_at DESC, revision DESC NULLS LAST
                    LIMIT 1
                    """, List.of(path.toAbsolutePath().toString(), symbol, asOf.toString(), java.time.Instant.now().toString()), 1);
            if (rows.isEmpty()) return null;
            Map<String, Object> result = new LinkedHashMap<>(rows.get(0));
            result.put("source", dataset.get().provider());
            return result;
        } catch (RuntimeException ignored) {
            return null;
        }
    }

    private static boolean hasFreshStandingValuation(Map<String, Object> provider, String industry) {
        if (!YahooChartService.isUsableSavedFundamentals(provider)) return false;
        boolean bookBased = industry.contains("bank") || industry.contains("mortgage") || industry.contains("consumer finance");
        Object multiple = provider.get(bookBased ? "pb" : "pe");
        return multiple instanceof Number n && Double.isFinite(n.doubleValue()) && n.doubleValue() > 0;
    }

    static Map<String, Object> mergeStandingFundamentals(Map<String, Object> local,
                                                                 Map<String, Object> provider,
                                                                 boolean currentLocal) {
        if (!currentLocal || provider == null) return FundamentalsMerge.merge(local, provider, null);
        // Do not displace current verified company metrics with market snapshots.
        // Keep provider retrieval evidence on the market multiples themselves.
        Map<String, Object> valuation = new LinkedHashMap<>();
        for (String key : List.of("pe", "trailing_pe", "forward_pe", "pb", "eps_ttm", "bookValue", "fetchedAt", "source")) {
            if (provider.get(key) != null) valuation.put(key, provider.get(key));
        }
        provider.forEach((key, value) -> {
            // Preserve current local metrics, but retain sourced provider gaps
            // (e.g. ROA, EBITDA margin, liquidity and capital ratios) for research.
            if (value instanceof Number && (local == null || local.get(key) == null)) {
                valuation.put(key, value);
            } else if (key.startsWith("growth_") || key.startsWith("annual_")) {
                if (value != null) valuation.put(key, value);
            }
        });
        // Preserve original per-field period and retrieval date even when the
        // local financial statement is more recent. Do not borrow its dates.
        Map<String,Object> normalized = FundamentalsMerge.merge(null, provider, null);
        if (normalized != null && normalized.get("metricEvidence") instanceof Map<?,?> fields) {
            valuation.put("metricEvidence", fields);
        }
        if (normalized!=null && normalized.get("providerSector")!=null && normalized.get("providerIndustry")!=null) {
            valuation.put("providerSector",normalized.get("providerSector"));
            valuation.put("providerIndustry",normalized.get("providerIndustry"));
        }
        for (String key : List.of("sector", "industry")) {
            if ((local == null || local.get(key) == null) && provider.get(key) != null) valuation.put(key, provider.get(key));
        }
        return FundamentalsMerge.merge(local, valuation, null);
    }

    private static boolean isStandingComparator(String candidate, Set<String> references,
                                                String sector, String industry, Map<?, ?> fundamentals) {
        if (references.contains(candidate)) return true;
        if (sector.isEmpty() || !sector.equals(standingTaxonomy(fundamentals,"sector"))) return false;
        // When a curated group exists, do not let a different business in the
        // same broad sector satisfy the peer quota.
        return industry.isEmpty() ? references.isEmpty() : industry.equals(standingTaxonomy(fundamentals,"industry"));
    }

    private static String standingTaxonomy(Map<?,?> facts,String field) {
        if (!standingSector(facts.get("providerSector")).isEmpty() && !standingSector(facts.get("providerIndustry")).isEmpty())
            return standingSector(facts.get(field.equals("sector")?"providerSector":"providerIndustry"));
        return standingSector(facts.get(field));
    }

    private static boolean hasCurrentStandingMetrics(Map<String, Object> row, LocalDate asOf) {
        if (!(row.get("fundamentals") instanceof Map<?, ?> fundamentals)) return false;
        boolean currentPeriod = isStandingPeriodCurrent(fundamentals.get("as_of_date"), asOf);
        Map<?, ?> evidence = fundamentals.get("metricEvidence") instanceof Map<?, ?> map ? map : Map.of();
        int count = 0;
        for (String key : List.of("revenue_yoy_pct", "roe_pct", "debt_to_equity", "opm_pct", "roa_pct",
                "nii_yoy_pct", "nim", "gnpa_pct", "nnpa_pct", "cet1_pct", "pe", "pb", "dividend_yield_pct",
                "premium_growth_pct", "vnb_margin_pct", "persistency_pct", "solvency_ratio", "pev",
                "aum_growth_pct", "cc_growth_pct", "ebit_margin_pct", "roce_pct")) {
            if (!(fundamentals.get(key) instanceof Number value) || !Double.isFinite(value.doubleValue())) continue;
            boolean current = currentPeriod;
            if (evidence.get(key) instanceof Map<?, ?> metric && metric.get("period") != null) {
                current = isStandingPeriodCurrent(metric.get("period"), asOf);
                LocalDate published = parseDate(metric.get("publishedAt"));
                if (published != null && published.isAfter(asOf)) current = false;
            }
            if (current && ++count >= 2) return true;
        }
        return false;
    }

    private static boolean isStandingPeriodCurrent(Object period, LocalDate asOf) {
        LocalDate day = parseDate(period);
        return day != null && !day.isAfter(asOf) && !day.isBefore(asOf.minusDays(200));
    }

    private static Map<String, Object> standingRow(String symbol, Map<String, Object> fundamentals, LocalDate asOf) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("symbol", symbol);
        row.put("found", true);
        if (fundamentals != null) row.put("fundamentals", fundamentals);
        // Issuer filings qualify independently of saved prices and provider data.
        return IssuerFilings.attach(row, asOf);
    }

    private static String standingSector(Object value) {
        String sector = value == null ? "" : String.valueOf(value).trim().toLowerCase(Locale.ROOT);
        return Set.of("unknown", "nse/bse", "n/a", "indian stocks").contains(sector) ? "" : sector;
    }

    private Map<String, Object> analyzeStock(String rawSymbol, int years, boolean verifiedOnly, boolean allowWeb,
                                             LocalDate latestCompletedSession) {
        String symbol = DuckDbQueryGuard.requireSymbol(rawSymbol);
        int lookbackYears = Math.max(1, Math.min(years, 50));

        // 1. Write-through DuckDB Yahoo cache Parquet (real NSE/BSE data, 0 external web calls if fresh)
        var cacheDataset = catalog.findActiveDataset(DATASET_YAHOO_PRICES_CACHE)
                .filter(dataset -> !verifiedOnly || dataset.isVerifiedMarketData());
        Path yahooCachePath = cacheDataset.map(dataset -> storage.resolveReadablePath(dataset.activeUri()))
                .filter(Files::exists).orElse(null);
        Map<String, Object> cached = yahooCachePath == null
                ? null
                : queryParquetAnalytics(yahooCachePath, symbol, lookbackYears, "DUCKDB_YAHOO_CACHE", verifiedOnly);
        if (cached != null) cacheDataset.ifPresent(dataset -> cached.put("provenance", dataset.provenance()));
        if (cached != null && isFreshEndDate(cached.get("end_date"), latestCompletedSession)) {
            if (!insufficientMarketHistory(cached, lookbackYears)
                    && (verifiedOnly || !lacksDistinctDailyRange(cached) || flatRangeRefreshAttempted.contains(symbol))) {
                return finishWindow(cached, lookbackYears, allowWeb);
            }
            flatRangeRefreshAttempted.add(symbol);
        }
        Map<String, Object> primary = null;
        if (verifiedOnly) {
            var dataset = catalog.findVerifiedDataset(HistoricalPriceBackfillService.DATASET_PRICES_DAILY);
            if (dataset.isPresent()) {
                Path path = storage.resolveReadablePath(dataset.get().activeUri());
                if (Files.exists(path)) {
                    primary = queryParquetAnalytics(path, symbol, lookbackYears, "DUCKDB_LAKE", true);
                    if (primary != null) {
                        primary.put("provenance", dataset.get().provenance());
                        if (isFreshEndDate(primary.get("end_date"), latestCompletedSession)
                                && !insufficientMarketHistory(primary, lookbackYears)
                                && preferListingHistory(primary, cached, historyCutoff(latestCompletedSession))) {
                            return finishWindow(primary, lookbackYears, allowWeb);
                        }
                    }
                }
            }
        }

        // 2. Fetch full 10Y real NSE/BSE window once from Yahoo & persist into DuckDB Parquet
        Map<String, Object> live = allowWeb ? fetchAndPersistYahoo(symbol, lookbackYears, verifiedOnly) : null;
        if (live != null) {
            live.put("provenance", Map.of("origin", LakeCatalogRepository.VERIFIED_MARKET_ORIGIN,
                    "provider", "Yahoo Finance", "effectiveDate", live.get("end_date")));
        }

        // Choose the best available recent, identity-consistent series, not the
        // first cache hit. A fresh short slice must not displace a useful window.
        LocalDate cutoff = historyCutoff(latestCompletedSession);
        Map<String,Object> best = cached;
        if (preferListingHistory(primary,best,cutoff)) best = primary;
        if (preferListingHistory(live,best,cutoff)) best = live;
        if (best != null) {
            if (best == cached && !isFreshEndDate(cached.get("end_date"), latestCompletedSession))
                best.put("source", "DUCKDB_YAHOO_CACHE_STALE");
            return finishWindow(best, lookbackYears, allowWeb);
        }

        // 4. Seeded lake is unadjusted sample history. Use it only when Yahoo is not configured.
        YahooChartService yahoo = yahooChartProvider == null ? null : yahooChartProvider.getIfAvailable();
        if (!verifiedOnly && yahoo == null) {
            Path pricesPath = resolvePricesParquet();
            primary = Files.exists(pricesPath)
                    ? queryParquetAnalytics(pricesPath, symbol, lookbackYears, "DUCKDB_LAKE", verifiedOnly)
                    : null;
            if (primary != null) {
                return finishWindow(primary, lookbackYears, allowWeb);
            }
        }

        return Map.of(
                "symbol", symbol,
                "found", false,
                "provenance", Map.of("origin", LakeCatalogRepository.UNKNOWN_ORIGIN),
                "message", verifiedOnly ? "No verified market history available for " + symbol + "."
                        : "No NSE/BSE price history found for " + symbol + ". Check the ticker symbol and try again.");
    }

    private Map<String, Object> queryParquetAnalytics(Path parquetPath, String symbol, int lookbackYears, String source, boolean verifiedOnly) {
        String originFilter = verifiedOnly && "DUCKDB_LAKE".equals(source)
                ? "AND data_origin = 'VERIFIED_MARKET'" : "";
        String splitColumn = legacyYahooBasis(parquetPath) ? "raw_close" : "split_adj_close";
        List<Map<String, Object>> summaryRows = duckDb.queryRows("""
                WITH base AS (
                    SELECT symbol, sector, cap_tier, trade_date,
                           raw_close, raw_high, raw_low, %s AS split_close, tr_adj_close, adv20_inr,
                           LAG(tr_adj_close) OVER (ORDER BY trade_date) AS prev_tr,
                           MAX(tr_adj_close) OVER (ORDER BY trade_date ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_peak
                    FROM read_parquet(?)
                    WHERE symbol = ? %s
                      AND trade_date >= CURRENT_DATE - INTERVAL '15' YEAR
                ),
                filtered AS (
                    SELECT *,
                           CASE WHEN prev_tr > 0 THEN LN(tr_adj_close / prev_tr) ELSE NULL END AS log_ret,
                           (tr_adj_close / NULLIF(running_peak, 0) - 1.0) AS drawdown
                    FROM base
                    WHERE trade_date >= (SELECT MAX(trade_date) FROM base) - CAST(? AS INTEGER) * INTERVAL '365' DAY
                )
                SELECT
                    ANY_VALUE(symbol) AS symbol,
                    ANY_VALUE(sector) AS sector,
                    ANY_VALUE(cap_tier) AS cap_tier,
                    COUNT(*) AS trading_days,
                    MIN(trade_date) AS start_date,
                    MAX(trade_date) AS end_date,
                    FIRST(tr_adj_close ORDER BY trade_date) AS first_tr_close,
                    LAST(tr_adj_close ORDER BY trade_date) AS last_tr_close,
                    LAST(raw_close ORDER BY trade_date) AS last_raw_close,
                    MAX(raw_high * split_close / NULLIF(raw_close, 0)) AS period_high,
                    MIN(raw_low * split_close / NULLIF(raw_close, 0)) AS period_low,
                    MIN(drawdown) AS max_drawdown,
                    STDDEV_SAMP(log_ret) * SQRT(252.0) AS annualized_vol,
                    LAST(adv20_inr ORDER BY trade_date) AS adv20_inr
                FROM filtered
                """.formatted(splitColumn, originFilter), List.of(parquetPath.toAbsolutePath().toString(), symbol, lookbackYears), 1);

        if (summaryRows.isEmpty() || summaryRows.get(0).get("symbol") == null) {
            return null;
        }
        Map<String, Object> row = new LinkedHashMap<>(summaryRows.get(0));
        Double firstTr = positiveOrNull(row.get("first_tr_close"));
        Double lastTr = positiveOrNull(row.get("last_tr_close"));
        long days = row.get("trading_days") instanceof Number n ? n.longValue() : 0L;
        LocalDate start = parseDate(row.get("start_date"));
        LocalDate end = parseDate(row.get("end_date"));
        Double cagrPct = WindowReturn.annualizedReturnPct(firstTr, lastTr, start, end, days, lookbackYears);
        double vol = num(row.get("annualized_vol"));
        Double sharpeApprox = cagrPct == null ? null : WindowReturn.sharpe(cagrPct / 100.0, vol);

        row.put("found", true);
        row.put("source", source);
        row.put("yearsRequested", lookbackYears);
        row.put("cagrPct", cagrPct == null ? null : r2(cagrPct));
        row.put("annualizedVolPct", r2(vol * 100.0));
        row.put("maxDrawdownPct", r2(num(row.get("max_drawdown")) * 100.0));
        row.put("sharpeVsRf65", sharpeApprox == null ? null : r2(sharpeApprox));
        row.put("sharpeRiskFreeRatePct", WindowReturn.RISK_FREE_RATE * 100.0);
        row.put("drawdownRecovered", drawdownRecovered(parquetPath, symbol, lookbackYears, originFilter));
        applyFullHistoryAveragesAndRsi(row, parquetPath, symbol, originFilter, splitColumn);

        List<Map<String, Object>> series = duckDb.queryRows("""
                SELECT trade_date, raw_close, raw_high, raw_low, %s AS split_adj_close, tr_adj_close, volume
                FROM read_parquet(?)
                WHERE symbol = ? %s
                ORDER BY trade_date DESC
                LIMIT 260
                """.formatted(splitColumn, originFilter), List.of(parquetPath.toAbsolutePath().toString(), symbol), 260);
        row.put("recentSeries", series);
        Map<String, Object> fundamentals = verifiedOnly ? findSavedFundamentals(symbol) : findFundamentals(symbol, false);
        if (fundamentals != null) {
            row.put("fundamentals", fundamentals);
        }
        return row;
    }

    /**
     * Fetches full 10Y history once via `YahooChartService` (NSE `.NS`, then BSE `.BO`) and persists
     * it into `silver/prices_yahoo_cache.parquet` so subsequent queries across any horizon (1Y/3Y/5Y/10Y)
     * run directly in DuckDB with zero external web calls.
     */
    private Map<String, Object> fetchAndPersistYahoo(String symbol, int lookbackYears, boolean verifiedOnly) {
        YahooChartService yahoo = yahooChartProvider == null ? null : yahooChartProvider.getIfAvailable();
        if (yahoo == null) {
            return null;
        }
        int fetchDays = 3650; // Fetch 10Y once so 1Y/3Y/5Y/10Y toggles hit DuckDB with 0 extra web calls
        YahooChartService.ChartRead ns = readYahooBars(yahoo, symbol + ".NS", fetchDays);
        List<Map<String, Object>> bars = ns.bars();
        boolean savedCopy = ns.fromCache();
        if (bars.isEmpty()) {
            YahooChartService.ChartRead bo = readYahooBars(yahoo, symbol + ".BO", fetchDays);
            bars = bo.bars();
            savedCopy = bo.fromCache();
        }
        if (bars.size() < 20) {
            return null;
        }
        if (!barsHaveDistinctRange(bars)) {
            flatRangeRefreshAttempted.add(symbol);
        }

        // A saved Yahoo copy is not a live refresh. Do not write it back over a newer cache,
        // and do not treat a stale saved copy as today's price.
        if (savedCopy) {
            Map<String, Object> saved = computeFromRawBars(symbol, bars, lookbackYears, verifiedOnly);
            if (saved == null || !isFreshEndDate(saved.get("end_date"))) {
                return null;
            }
            saved.put("source", "DUCKDB_YAHOO_CACHE_STALE");
            return saved;
        }

        if (!props.isApiOnly()) {
            Path persisted = persistYahooBarsToParquet(symbol, bars);
            if (persisted != null) {
                Map<String, Object> fromParquet = queryParquetAnalytics(
                        persisted, symbol, lookbackYears, "DUCKDB_YAHOO_CACHE", verifiedOnly);
                if (fromParquet != null) {
                    return fromParquet;
                }
            }
        }

        // Fallback when running in read-only api-only mode or if Parquet write was skipped
        return computeFromRawBars(symbol, bars, lookbackYears, verifiedOnly);
    }

    private Path persistYahooBarsToParquet(String symbol, List<Map<String, Object>> bars) {
        return persistYahooBarsToParquet(symbol, bars, DATASET_YAHOO_PRICES_CACHE, "prices_yahoo_basis");
    }

    private static boolean legacyYahooBasis(Path path) {
        return path.getFileName().toString().startsWith("prices_yahoo_cache");
    }

    private Path persistYahooBarsToParquet(String symbol, List<Map<String, Object>> bars,
                                          String datasetKey, String filePrefix) {
        synchronized (yahooCacheLock) {
            Path csv = null;
            Path nextParquet = null;
            try {
                csv = Files.createTempFile("yahoo-bars-", ".csv");
                nextParquet = Files.createTempFile("yahoo-cache-", ".parquet");
                long rowsWritten = writeYahooBarsCsv(csv, symbol, bars);
                if (rowsWritten == 0) return null;

                Path existing = catalog.findVerifiedDataset(datasetKey)
                        .map(dataset -> storage.resolveReadablePath(dataset.activeUri()))
                        .filter(Files::exists).orElse(null);
                if (existing != null) {
                    // Do not overwrite a long saved series with a truncated provider
                    // response. The caller may still display the fresh short slice.
                    var prior = duckDb.queryRows("""
                            SELECT COUNT(*) AS n, MIN(trade_date) AS start_date, MAX(trade_date) AS end_date
                            FROM read_parquet(?) WHERE symbol = ?
                            """, List.of(existing.toAbsolutePath().toString(), symbol), 1);
                    if (!prior.isEmpty()) {
                        var saved = prior.get(0);
                        LocalDate savedStart = parseDate(saved.get("start_date"));
                        LocalDate incomingStart = parseDate(bars.get(0).get("date"));
                        if (savedStart != null && incomingStart != null
                                && incomingStart.isAfter(savedStart.plusDays(30))
                                && num(saved.get("n")) > rowsWritten) {
                            log.debug("Keeping longer verified history for {} instead of truncated refresh",symbol);
                            return null;
                        }
                    }
                }
                Path finalCsv = csv;
                Path finalParquet = nextParquet;
                long totalRows = duckDb.executeJobSql(conn -> {
                    try (Statement st = conn.createStatement()) {
                        String selectSql;
                        if (existing != null && Files.exists(existing)) {
                            String projection = legacyYahooBasis(existing) ? "* REPLACE (raw_close AS split_adj_close)" : "*";
                            selectSql = "SELECT " + projection + " FROM read_parquet(" + DuckDbQueryGuard.sqlQuotePath(existing) + ") "
                                    + "WHERE symbol <> '" + symbol.replace("'", "''") + "' "
                                    + "UNION ALL "
                                    + "SELECT * FROM read_csv_auto(" + DuckDbQueryGuard.sqlQuotePath(finalCsv) + ")";
                        } else {
                            selectSql = "SELECT * FROM read_csv_auto(" + DuckDbQueryGuard.sqlQuotePath(finalCsv) + ")";
                        }
                        st.execute("COPY (SELECT * FROM (" + selectSql + ") ORDER BY symbol, trade_date) TO "
                                + DuckDbQueryGuard.sqlQuotePath(finalParquet)
                                + " (FORMAT PARQUET, COMPRESSION ZSTD, ROW_GROUP_SIZE 100000)");
                        try (var rs = st.executeQuery(
                                "SELECT COUNT(*) FROM read_parquet(" + DuckDbQueryGuard.sqlQuotePath(finalParquet) + ")")) {
                            return rs.next() ? rs.getLong(1) : rowsWritten;
                        }
                    }
                });

                long version = System.currentTimeMillis();
                String relPath = "silver/" + filePrefix + "_v" + version + ".parquet";
                storage.publishImmutable(nextParquet, relPath);
                catalog.upsertDatasetVersion(
                        datasetKey,
                        "silver",
                        version,
                        relPath,
                        totalRows,
                        Files.size(nextParquet),
                        sha256(nextParquet), "v1", LakeCatalogRepository.VERIFIED_MARKET_ORIGIN, "Yahoo Finance",
                        parseDate(bars.get(bars.size() - 1).get("date"))
                                .atStartOfDay(java.time.ZoneOffset.UTC).toInstant());
                return storage.resolveReadablePath(relPath);
            } catch (Exception ex) {
                log.warn("Could not persist Yahoo bars for {} into DuckDB Parquet: {}", symbol, ex.getMessage());
                return null;
            } finally {
                deleteQuietly(csv);
                deleteQuietly(nextParquet);
            }
        }
    }

    private static long writeYahooBarsCsv(Path out, String symbol, List<Map<String, Object>> bars) throws IOException {
        int n = bars.size();
        double[] opens = new double[n];
        double[] highs = new double[n];
        double[] lows = new double[n];
        double[] rawCloses = new double[n];
        double[] adjCloses = new double[n];
        double[] splitCloses = new double[n];
        double[] volumes = new double[n];
        String[] dates = new String[n];
        int valid = 0;

        for (Map<String, Object> b : bars) {
            String d = b.get("date") == null ? "" : String.valueOf(b.get("date")).trim();
            double adj = num(b.get("close"));
            double rawClose = positiveOr(b.get("rawClose"), adj);
            double v = Math.max(0.0, num(b.get("volume")));
            if (d.length() < 10 || adj <= 0 || rawClose <= 0) continue;
            dates[valid] = d.substring(0, 10);
            adjCloses[valid] = adj;
            splitCloses[valid] = positiveOr(b.get("splitAdjustedClose"), rawClose);
            rawCloses[valid] = rawClose;
            opens[valid] = positiveOr(b.get("open"), rawClose);
            highs[valid] = positiveOr(b.get("high"), rawClose);
            lows[valid] = positiveOr(b.get("low"), rawClose);
            volumes[valid] = v;
            valid++;
        }
        if (valid == 0) return 0;

        try (BufferedWriter w = Files.newBufferedWriter(out, StandardCharsets.UTF_8)) {
            w.write("symbol,isin,sector,cap_tier,trade_date,raw_open,raw_high,raw_low,raw_close,split_adj_close,tr_adj_close,volume,adv20_inr,delivery_pct,hit_circuit\n");
            for (int i = 0; i < valid; i++) {
                double rawClose = rawCloses[i];
                double adj = adjCloses[i];
                double v = volumes[i];
                int advStart = Math.max(0, i - 19);
                double advSum = 0.0;
                for (int j = advStart; j <= i; j++) {
                    advSum += rawCloses[j] * volumes[j];
                }
                double adv20 = advSum / (i - advStart + 1);
                w.write(String.format(Locale.US,
                        "%s,,NSE/BSE,EQUITY,%s,%.2f,%.2f,%.2f,%.2f,%.2f,%.2f,%.0f,%.2f,0.0,false%n",
                        symbol, dates[i], opens[i], highs[i], lows[i], rawClose, splitCloses[i], adj, v, adv20));
            }
        }
        return valid;
    }

    private Map<String, Object> computeFromRawBars(String symbol, List<Map<String, Object>> bars, int lookbackYears, boolean verifiedOnly) {
        return computeBars(symbol,bars,lookbackYears,verifiedOnly,LocalDate.now().minusYears(lookbackYears),false);
    }

    /** Read issuer facts for a directory-verified peer without fetching price history. */
    public Map<String,Object> classifiedPeer(Map<String,Object> listing,LocalDate asOf) {
        return classifiedPeer(listing,asOf,true);
    }

    public Map<String,Object> classifiedPeer(Map<String,Object> listing,LocalDate asOf,boolean refresh) {
        String symbol=Objects.toString(listing.get("symbol"),""),venue=Objects.toString(listing.get("venue"),"");
        String isin=Objects.toString(listing.get("isin"),""),code=Objects.toString(listing.get("bse_code"),"");
        var row=new LinkedHashMap<String,Object>();
        row.put("symbol",symbol);row.put("exchange",venue);row.put("isin",isin);
        row.put("found",true);row.put("listingId",listing.get("id"));
        row.put("companyName",listing.get("company"));row.put("status",listing.get("status"));row.put("referenceOnly",true);
        YahooChartService yahoo=yahooChartProvider==null?null:yahooChartProvider.getIfAvailable();
        boolean providerRefreshNeeded=yahoo!=null;
        if("NSE".equals(venue)) {
            Map<String,Object> saved=null;
            try { saved=findSavedFundamentals(symbol); } catch(RuntimeException ignored) {}
            if(yahoo!=null) try {
                var provider=yahoo.savedFundamentals(symbol);
                saved=FundamentalsMerge.merge(saved,provider,null);
                providerRefreshNeeded=!YahooChartService.isUsableSavedFundamentals(provider);
                if(refresh&&providerRefreshNeeded&&!yahoo.isProviderCoolingDown()) {
                    provider=yahoo.fundamentals(symbol);
                    providerRefreshNeeded=!YahooChartService.isUsableSavedFundamentals(provider);
                    saved=FundamentalsMerge.merge(saved,provider,null);
                }
            }catch(RuntimeException ignored){}
            if(saved!=null)row.put("fundamentals",saved);
            row.put("issuerSymbol",symbol);
            try { row=new LinkedHashMap<>(attachPeerPublished(IssuerFilings.attach(row,asOf),symbol,asOf,refresh)); }
            catch(RuntimeException ignored){}
        }else if("BSE".equals(venue)&&yahoo!=null) {
            try {
                var facts=yahoo.savedBseFundamentals(symbol,code,isin);
                if(refresh&&!YahooChartService.isUsableSavedFundamentals(facts)&&!yahoo.isProviderCoolingDown()) facts=yahoo.bseFundamentals(symbol,code,isin);
                providerRefreshNeeded=!YahooChartService.isUsableSavedFundamentals(facts);
                if(facts!=null&&isin.equals(facts.get("isin"))&&code.equals(facts.get("bseCode"))&&(symbol+".BO").equals(facts.get("symbol"))) {
                    row.put("fundamentals",FundamentalsMerge.merge(null,facts,null));
                    row.put("issuerSymbol",symbol+".BO");
                }
            }catch(RuntimeException ignored){}
        }
        if(row.get("fundamentals") instanceof Map<?,?> facts&&!facts.isEmpty())row.put("referenceOnly",false);
        Map<?,?> evidence=row.get("fundamentals") instanceof Map<?,?> f?f:Map.of();
        boolean filingRefreshNeeded="NSE".equals(venue)&&nseFiledFundamentals!=null&&!hasPublishedQuality(evidence,asOf);
        row.put("peerRefreshNeeded",providerRefreshNeeded||filingRefreshNeeded);
        return row;
    }

    public Map<String,Object> attachLocalExchangeFacts(Map<String,Object> row, LocalDate asOf) {
        if (!"NSE".equals(row.get("exchange")) || !Boolean.TRUE.equals(row.get("found"))) return row;
        var enriched = attachPeerPublished(IssuerFilings.attach(row,asOf),String.valueOf(row.get("symbol")),asOf,false);
        if (enriched.get("fundamentals") instanceof Map<?,?> facts && !facts.isEmpty()) enriched.put("referenceOnly",false);
        return enriched;
    }

    /**
     * An exchange archive is supplementary until it can support a complete adjusted window.
     * Keep its exact candles separate; never concatenate raw exchange closes with adjusted
     * provider history. An ISIN match allows sharing issuer facts only.
     */
    public Map<String,Object> restoreListingAnalysis(Map<String,Object> archive, String series,
                                                     String bseCode, String issuerSymbol, int years, LocalDate end) {
        var result = new LinkedHashMap<>(archive);
        String symbol = String.valueOf(archive.get("symbol"));
        String venue = String.valueOf(archive.get("exchange"));
        boolean eligible = !Set.of("SUSPENDED", "DELISTED").contains(String.valueOf(archive.get("status")));
        boolean completeArchive = archive.get("coverage") instanceof Map<?,?> c && "TOTAL_RETURN".equals(c.get("basis"))
                && num(c.get("missingArchives")) == 0 && usableHistory(archive,end)
                && !insufficientMarketHistory(archive,years);
        if (eligible && !completeArchive && ("BSE".equals(venue) || "NSE".equals(venue) && "EQ".equals(series))) {
            Map<String,Object> historical = null;
            try {
                // Existing verified lake is reusable only when its overlapping OHLCV identifies this listing.
                var saved = analyzeSavedStock(symbol, years);
                if (usableHistory(saved, end) && matchesArchive(saved.get("recentSeries"), archive.get("ohlcv"), true)) historical = saved;
            } catch (RuntimeException ex) { log.debug("Saved listing history unavailable for {}", symbol); }
            // A fresh but short slice must not prevent trying a longer, exchange-qualified series.
            if (historical == null || !isFreshEndDate(historical.get("end_date"), end)
                    || !WindowReturn.coversYears(parseDate(historical.get("start_date")),parseDate(historical.get("end_date")),years)) {
                var yahoo = yahooChartProvider == null ? null : yahooChartProvider.getIfAvailable();
                if (yahoo != null) {
                    List<String> keys = "NSE".equals(venue) ? List.of(symbol + ".NS")
                            : bseCode != null && bseCode.matches("[0-9]+")
                            ? List.of(bseCode + ".BO", symbol + ".BO") : List.of(symbol + ".BO");
                    for (String key : keys.stream().distinct().toList()) {
                        try {
                            var read = readYahooBars(yahoo, key, 3650);
                            var bars = new java.util.TreeMap<LocalDate,Map<String,Object>>();
                            for (var bar : read.bars()) {
                                LocalDate date = parseDate(bar.get("date"));
                                if (date != null && !date.isAfter(end) && positiveOrNull(bar.get("rawClose")) != null
                                        && positiveOrNull(bar.get("close")) != null) bars.put(date, bar);
                            }
                            // Require the exchange ticker/code explicitly; if dates overlap, reject conflicting closes.
                            // A BSE ticker alias (rather than its numeric exchange code) also needs an overlap.
                            boolean requireMatch = "BSE".equals(venue) && !key.equals(bseCode + ".BO");
                            if (!matchesQualifiedArchive(new ArrayList<>(bars.values()), archive.get("ohlcv"), requireMatch)) continue;
                            if (bars.size() < 20) continue;
                            var candidate = computeBars(symbol, new ArrayList<>(bars.values()), years, true, end.minusYears(years), true);
                            if (!usableHistory(candidate, end)) continue;
                            candidate.put("source", read.fromCache() ? "DUCKDB_YAHOO_CACHE_STALE" : "YAHOO_LIVE");
                            candidate.put("provenance", Map.of("origin", LakeCatalogRepository.VERIFIED_MARKET_ORIGIN,
                                    "provider", "Yahoo Finance (" + key + ")", "effectiveDate", candidate.get("end_date")));
                            if (preferListingHistory(candidate, historical, end)) historical = candidate;
                            if (isFreshEndDate(historical.get("end_date"), end)
                                    && WindowReturn.coversYears(parseDate(historical.get("start_date")),parseDate(historical.get("end_date")),years)) break;
                        } catch (RuntimeException ex) { log.debug("Qualified history unavailable for {}", key); }
                    }
                }
            }
            if (historical != null) {
                // Optional benchmark failures must not hide already usable stock history.
                try { historical = finishWindow(historical, years, true); }
                catch (RuntimeException ex) { log.debug("Benchmark unavailable for {}", symbol); }
                result = new LinkedHashMap<>(historical);
                // Only listing identity and metadata are copied, never archival metrics or coverage.
                for (String field : List.of("listingId","symbol","exchange","series","bseCode","isin","companyName","sector","industry",
                        "masterSector","masterIndustry","status","listedOn","delistedOn"))
                    if (archive.get(field) != null) result.put(field, archive.get(field));
                result.put("exchangeSnapshot", archive);
                result.put("analysisBasis", "VERIFIED_HISTORY");

            }
        }
        // Company-level facts may be shared across exchanges only after an exact issuer match.
        if (issuerSymbol != null && !issuerSymbol.isBlank()) {
            try {
                var issuer = new LinkedHashMap<String,Object>();
                issuer.put("found", true);
                issuer.put("symbol", issuerSymbol);
                if (result.get("fundamentals") != null) issuer.put("fundamentals", result.get("fundamentals"));
                if (archive.get("fundamentals") instanceof Map<?,?> archivedFacts) {
                    @SuppressWarnings("unchecked") var prior = (Map<String,Object>) issuer.get("fundamentals");
                    @SuppressWarnings("unchecked") var facts = (Map<String,Object>) archivedFacts;
                    issuer.put("fundamentals", FundamentalsMerge.overlayEvidence(prior, facts, end));
                }
                issuer = new LinkedHashMap<>(attachSelectedFundamentals(IssuerFilings.attach(issuer, end)));
                if (issuer.get("fundamentals") != null) result.put("fundamentals", issuer.get("fundamentals"));
                result.put("issuerSymbol", issuerSymbol);
            } catch (RuntimeException ex) { log.debug("Issuer facts unavailable for {}", issuerSymbol); }
        }
        if (eligible && "BSE".equals(venue) && archive.get("listingId") != null
                && (issuerSymbol == null || issuerSymbol.isBlank()) && yahooChartProvider != null) {
            try {
                var yahoo = yahooChartProvider.getIfAvailable();
                if (yahoo != null) {
                    String isin = Objects.toString(archive.get("isin"), "");
                    var facts = yahoo.bseFundamentals(symbol, bseCode, isin);
                    if (facts != null && isin.equals(facts.get("isin")) && (symbol + ".BO").equals(facts.get("symbol"))
                            && Objects.equals(bseCode, facts.get("bseCode"))) {
                        result.put("issuerSymbol", symbol + ".BO");
                        result.put("fundamentals", FundamentalsMerge.overlayEvidence(null, facts, end));
                    }
                }
            } catch (RuntimeException unavailable) { log.debug("BSE company data unavailable for {}", symbol); }
        }
        return result;
    }

    /** Current execution price is a separate web observation, not a historical analytics field. */
    public Map<String,Object> currentWebQuote(Map<String,Object> stock, String requestedExchange,
                                              TradingCalendarService calendar) {
        String symbol = java.util.Objects.toString(stock.get("symbol"), "");
        String exchange = java.util.Objects.toString(stock.get("exchange"), requestedExchange);
        if (exchange == null || exchange.isBlank()) exchange = "NSE";
        if (!Set.of("NSE", "BSE").contains(exchange) || symbol.isBlank()
                || Set.of("SUSPENDED", "DELISTED").contains(String.valueOf(stock.get("status")))
                || ("NSE".equals(exchange) && stock.get("series") != null && !"EQ".equals(stock.get("series")))
                || (!Boolean.TRUE.equals(stock.get("found")) && stock.get("listingId") == null)) {
            return Map.of("status", "missing");
        }
        YahooChartService yahoo = yahooChartProvider == null ? null : yahooChartProvider.getIfAvailable();
        if (yahoo == null) return Map.of("status", "missing");
        String code = java.util.Objects.toString(stock.get("bseCode"), "");
        // A BSE numeric security code is preferred; the exact selected ticker is the only alternative.
        List<String> keys = "NSE".equals(exchange) ? List.of(symbol + ".NS")
                : code.matches("[0-9]+") ? List.of(code + ".BO", symbol + ".BO") : List.of(symbol + ".BO");
        boolean stale = false;
        for (String key : keys.stream().distinct().toList()) {
            var quote = yahoo.currentQuote(key);
            if (quote == null) continue;
            var retrievedAt = java.time.Instant.now();
            var local = retrievedAt.atZone(TradingCalendarService.IST);
            var tradeDay = quote.tradedAt().atZone(TradingCalendarService.IST).toLocalDate();
            var completed = calendar.latestCompletedSession(retrievedAt).orElse(null);
            boolean todayTrading = calendar.isTradingDay(local.toLocalDate());
            if (!isCurrentQuote(quote.tradedAt(), retrievedAt, completed, todayTrading)) {
                stale = true;
                continue;
            }
            return Map.of("status", "ok", "price", quote.price(), "currency", "INR",
                    "source", "Yahoo Finance", "providerSymbol", quote.providerSymbol(),
                    "exchange", exchange, "session", tradeDay.toString(),
                    "tradedAt", quote.tradedAt().toString(), "retrievedAt", retrievedAt.toString());
        }
        return Map.of("status", stale ? "stale" : "missing");
    }

    static boolean isCurrentQuote(java.time.Instant tradedAt, java.time.Instant retrievedAt,
                                  LocalDate completed, boolean todayTrading) {
        if (tradedAt == null || tradedAt.isAfter(retrievedAt)) return false;
        var now = retrievedAt.atZone(TradingCalendarService.IST);
        LocalDate session = tradedAt.atZone(TradingCalendarService.IST).toLocalDate();
        if (session.isAfter(now.toLocalDate()) || (completed != null && session.isBefore(completed))) return false;
        if (!session.equals(now.toLocalDate()) && (completed == null || !session.equals(completed))) return false;
        // During regular trading, permit delayed web quotes but not old sessions or an aged intraday quote.
        if (todayTrading && !now.toLocalTime().isBefore(java.time.LocalTime.of(9, 45))) {
            if (!session.equals(now.toLocalDate())) return false;
            if (now.toLocalTime().isBefore(java.time.LocalTime.of(15, 30))
                    && java.time.Duration.between(tradedAt, retrievedAt).compareTo(java.time.Duration.ofMinutes(30)) > 0) return false;
        }
        return true;
    }

    // A one-session freshness difference must not discard years of verified history.
    // Both candidates have already passed the same-listing/archive identity checks.
    static boolean preferListingHistory(Map<String,Object> candidate, Map<String,Object> current, LocalDate end) {
        if (!usableHistory(candidate,end)) return false;
        if (!usableHistory(current,end)) return true;
        LocalDate candidateEnd = parseDate(candidate.get("end_date"));
        LocalDate currentEnd = parseDate(current.get("end_date"));
        boolean candidateRecent = !candidateEnd.isBefore(end.minusDays(7));
        boolean currentRecent = !currentEnd.isBefore(end.minusDays(7));
        if (candidateRecent != currentRecent) return candidateRecent;
        if (candidateRecent) {
            double candidateDays = num(candidate.get("trading_days")), currentDays = num(current.get("trading_days"));
            if (candidateDays != currentDays) return candidateDays > currentDays;
        }
        return candidateEnd.isAfter(currentEnd)
                || candidateEnd.equals(currentEnd) && num(candidate.get("trading_days")) > num(current.get("trading_days"));
    }

    private static LocalDate historyCutoff(LocalDate end) {
        return end == null ? LocalDate.now(TradingCalendarService.IST) : end;
    }

    static boolean insufficientMarketHistory(Map<String,Object> row, int years) {
        if (row == null) return true;
        LocalDate start = parseDate(row.get("start_date")), end = parseDate(row.get("end_date"));
        return start == null || end == null || num(row.get("trading_days")) < 200
                || java.time.temporal.ChronoUnit.DAYS.between(start,end) < 350;
    }

    private static boolean usableHistory(Map<String,Object> row, LocalDate end) {
        if (row == null || !Boolean.TRUE.equals(row.get("found")) || num(row.get("trading_days")) < 20) return false;
        LocalDate last = parseDate(row.get("end_date"));
        return last != null && !last.isAfter(end) && positiveOrNull(row.get("last_raw_close")) != null;
    }

    static boolean matchesArchive(Object provider, Object archive, boolean requireOverlap) {
        return compareArchive(provider, archive, requireOverlap, true);
    }

    static boolean matchesQualifiedArchive(Object provider, Object archive, boolean requireOverlap) {
        return compareArchive(provider, archive, requireOverlap, false);
    }

    private static boolean compareArchive(Object provider, Object archive, boolean requireOverlap, boolean full) {
        if (!(provider instanceof List<?> rows) || !(archive instanceof List<?> originals)) return !requireOverlap;
        var byDate = new java.util.HashMap<LocalDate,Map<?,?>>();
        for (Object item : rows) if (item instanceof Map<?,?> row) {
            LocalDate date = parseDate(row.containsKey("date") ? row.get("date") : row.get("trade_date"));
            if (date != null) byDate.put(date, row);
        }
        int matches = 0;
        for (Object item : originals) if (item instanceof Map<?,?> raw) {
            var row = byDate.get(parseDate(raw.get("date")));
            if (row == null) continue;
            if (!samePrice(row.containsKey("raw_close") ? row.get("raw_close") : row.get("rawClose"), raw.get("rawClose"))) return false;
            if (full && (!samePrice(row.get("raw_high"),raw.get("high")) || !samePrice(row.get("raw_low"),raw.get("low"))
                    || !(row.get("volume") instanceof Number v) || !(raw.get("volume") instanceof Number w)
                    || v.longValue() != w.longValue())) return false;
            matches++;
        }
        return matches > 0 || !requireOverlap;
    }

    private static boolean samePrice(Object a, Object b) {
        return a instanceof Number x && b instanceof Number y && x.doubleValue() > 0 && y.doubleValue() > 0
                && Math.abs(x.doubleValue() - y.doubleValue()) <= 0.011;
    }

    public Map<String,Object> exchangeAnalytics(String symbol,List<Map<String,Object>> bars,int years,
                                                LocalDate cutoff,boolean adjusted,boolean continuous) {
        var row=computeBars(symbol,bars,years,true,cutoff,true);
        if (adjusted && continuous) finishWindow(row,years,false);
        else {
            for (String field:List.of("cagrPct","annualizedVolPct","sharpeVsRf65","maxDrawdownPct",
                    "drawdownRecovered","rsi14","sma50","sma200","sma252","adv20_inr","first_tr_close","last_tr_close"))
                row.put(field,null);
        }
        if (bars.size()<3) row.put("annualizedVolPct",null);
        if (bars.size()<20) row.put("adv20_inr",null);
        if (!adjusted) {
            var recent=new ArrayList<Map<String,Object>>();
            for (var b:bars.subList(Math.max(0,bars.size()-260),bars.size())) {
                recent.add(Map.of("trade_date",b.get("date"),"raw_close",b.get("rawClose"),
                        "raw_high",b.get("high"),"raw_low",b.get("low"),"volume",b.get("volume")));
            }
            Collections.reverse(recent);
            row.put("recentSeries",recent);
        }
        row.put("source","EXCHANGE_PARQUET");
        return row;
    }

    private Map<String,Object> computeBars(String symbol,List<Map<String,Object>> bars,int lookbackYears,
                                           boolean verifiedOnly,LocalDate cutoff,boolean exchange) {
        List<Map<String, Object>> window = new ArrayList<>();
        for (Map<String, Object> b : bars) {
            String ds = b.get("date") == null ? "" : String.valueOf(b.get("date")).trim();
            if (ds.length() >= 10) {
                try {
                    if (!LocalDate.parse(ds.substring(0, 10)).isBefore(cutoff)) {
                        window.add(b);
                    }
                } catch (RuntimeException ignored) {
                    window.add(b);
                }
            }
        }
        if (window.isEmpty()) {
            return null;
        }

        int n = window.size();
        double[] closes = new double[n];
        double[] rawCloses = new double[n];
        double[] vols = new double[n];
        for (int i = 0; i < n; i++) {
            closes[i] = num(window.get(i).get("close"));
            rawCloses[i] = positiveOr(window.get(i).get("rawClose"), closes[i]);
            vols[i] = num(window.get(i).get("volume"));
        }

        double first = closes[0];
        double last = closes[n - 1];
        double lastRaw = rawCloses[n - 1];
        double peak = first;
        int peakIdx = 0;
        int troughPeakIdx = 0;
        int troughIdx = 0;
        double maxDd = 0.0;
        double periodHigh = 0;
        double periodLow = Double.POSITIVE_INFINITY;
        List<Double> logRets = new ArrayList<>(n);

        for (int i = 0; i < n; i++) {
            double c = closes[i];
            double splitClose = positiveOr(window.get(i).get("splitAdjustedClose"), rawCloses[i]);
            double ratio = splitClose / rawCloses[i];
            double high = positiveOr(window.get(i).get("high"), rawCloses[i]) * ratio;
            double low = positiveOr(window.get(i).get("low"), rawCloses[i]) * ratio;
            if (c > peak) {
                peak = c;
                peakIdx = i;
            }
            if (peak > 0) {
                double dd = c / peak - 1.0;
                if (dd < maxDd) {
                    maxDd = dd;
                    troughIdx = i;
                    troughPeakIdx = peakIdx;
                }
            }
            if (high > periodHigh) periodHigh = high;
            if (low > 0 && low < periodLow) periodLow = low;
            if (i > 0 && closes[i - 1] > 0 && c > 0) {
                logRets.add(Math.log(c / closes[i - 1]));
            }
        }
        boolean recovered = true;
        if (maxDd < -1e-9) {
            double peakPrice = closes[troughPeakIdx];
            recovered = false;
            for (int i = troughIdx + 1; i < n; i++) {
                if (closes[i] >= peakPrice * 0.999) {
                    recovered = true;
                    break;
                }
            }
        }

        LocalDate start = parseDate(window.get(0).get("date"));
        LocalDate end = parseDate(window.get(n - 1).get("date"));
        Double cagrPct = WindowReturn.annualizedReturnPct(
                first > 0 ? first : null,
                last > 0 ? last : null,
                start,
                end,
                n,
                lookbackYears);
        double annVol = sampleStdDev(logRets) * Math.sqrt(252.0);
        Double sharpe = cagrPct == null ? null : WindowReturn.sharpe(cagrPct / 100.0, annVol);
        double[] fullRawCloses = new double[bars.size()];
        int fullN = 0;
        for (Map<String, Object> b : bars) {
            double adj = num(b.get("close"));
            double rawClose = positiveOr(b.get("rawClose"), adj);
            double splitClose = positiveOr(b.get("splitAdjustedClose"), rawClose);
            if (splitClose > 0) {
                fullRawCloses[fullN++] = splitClose;
            }
        }
        if (fullN != fullRawCloses.length) {
            fullRawCloses = java.util.Arrays.copyOf(fullRawCloses, fullN);
        }
        Double sma50 = fullN >= 50 ? trailingMean(fullRawCloses, 50) : null;
        Double sma200 = fullN >= 200 ? trailingMean(fullRawCloses, 200) : null;
        Double sma252 = fullN >= 252 ? trailingMean(fullRawCloses, 252) : null;
        Double rsi14 = fullN >= 15 ? computeRsi14(fullRawCloses) : null;

        double adv20 = 0.0;
        int advCount = Math.min(20, n);
        for (int i = n - advCount; i < n; i++) {
            adv20 += rawCloses[i] * vols[i];
        }
        adv20 = advCount > 0 ? adv20 / advCount : 0.0;

        List<Map<String, Object>> recent = new ArrayList<>();
        int startIdx = Math.max(0, n - 260);
        for (int i = n - 1; i >= startIdx; i--) {
            Map<String, Object> b = window.get(i);
            double adj = num(b.get("close"));
            double rawClose = positiveOr(b.get("rawClose"), adj);
            recent.add(Map.of(
                    "trade_date", String.valueOf(b.get("date")),
                    "raw_close", rawClose,
                    "raw_high", positiveOr(b.get("high"), rawClose),
                    "raw_low", positiveOr(b.get("low"), rawClose),
                    "split_adj_close", positiveOr(b.get("splitAdjustedClose"), rawClose),
                    "tr_adj_close", adj,
                    "volume", num(b.get("volume"))));
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("symbol", symbol);
        out.put("found", true);
        out.put("source", "YAHOO_LIVE");
        out.put("trading_days", n);
        out.put("start_date", String.valueOf(window.get(0).get("date")));
        out.put("end_date", String.valueOf(window.get(n - 1).get("date")));
        out.put("last_raw_close", r2(lastRaw));
        out.put("drawdownRecovered", recovered);
        out.put("sma50", sma50 == null ? null : r2(sma50));
        out.put("sma200", sma200 == null ? null : r2(sma200));
        out.put("sma252", sma252 == null ? null : r2(sma252));
        out.put("period_high", r2(periodHigh));
        out.put("period_low", r2(periodLow));
        out.put("rsi14", rsi14 == null ? null : r2(rsi14));
        out.put("adv20_inr", r2(adv20));
        out.put("yearsRequested", lookbackYears);
        out.put("first_tr_close", first > 0 ? r2(first) : null);
        out.put("last_tr_close", last > 0 ? r2(last) : null);
        out.put("cagrPct", cagrPct == null ? null : r2(cagrPct));
        out.put("annualizedVolPct", r2(annVol * 100.0));
        out.put("maxDrawdownPct", r2(maxDd * 100.0));
        out.put("sharpeVsRf65", sharpe == null ? null : r2(sharpe));
        out.put("sharpeRiskFreeRatePct", WindowReturn.RISK_FREE_RATE * 100.0);
        out.put("recentSeries", recent);
        Map<String, Object> fundamentals = exchange ? null : findFundamentals(symbol, verifiedOnly);
        if (fundamentals != null) {
            out.put("fundamentals", fundamentals);
        }
        return out;
    }

    private Map<String, Object> findSavedFundamentals(String symbol) {
        Map<String, Object> local = findLocalFundamentals(symbol, true);
        if (local != null && isCurrentFiling(local.get("as_of_date"))) {
            return FundamentalsMerge.merge(local, null, null);
        }
        YahooChartService yahoo = yahooChartProvider == null ? null : yahooChartProvider.getIfAvailable();
        return FundamentalsMerge.merge(local, yahoo == null ? null : yahoo.savedFundamentals(symbol), null);
    }

    private Map<String, Object> findFundamentals(String symbol, boolean verifiedOnly) {
        Map<String, Object> local = findLocalFundamentals(symbol, verifiedOnly);
        if (verifiedOnly && local != null && isCurrentFiling(local.get("as_of_date"))) {
            return FundamentalsMerge.merge(local, null, null);
        }
        Map<String, Object> yahoo = null;
        YahooChartService yahooChart = yahooChartProvider == null ? null : yahooChartProvider.getIfAvailable();
        if (yahooChart != null) {
            try {
                yahoo = yahooChart.fundamentals(symbol);
            } catch (RuntimeException ignored) {
                yahoo = null;
            }
        }
        Map<String, Object> preview = FundamentalsMerge.merge(local, yahoo, null);
        Map<String, Object> tickertape = null;
        Map<String, Object> statements = null;
        boolean missingMultiple = preview == null || preview.get("pe") == null || preview.get("pb") == null;
        boolean skipLiquidity = preview != null && StockPlanBuyChecks.skipBalanceSheetLiquidity(
                preview.get("sector"), preview.get("industry"));
        boolean missingBuyFields = preview == null
                || preview.get("other_income") == null
                || preview.get("profit_before_tax") == null
                || preview.get("cfo_to_pat") == null
                || preview.get("net_worth") == null
                || preview.get("promoter_pledge_pct") == null
                || preview.get("promoter_holding_change_1y") == null
                || (!skipLiquidity && preview.get("interest_coverage") == null)
                || (!skipLiquidity && preview.get("working_capital_days") == null);
        FundamentalsService tickertapeService = tickertapeFundamentalsProvider == null
                ? null
                : tickertapeFundamentalsProvider.getIfAvailable();
        if (tickertapeService != null && missingMultiple) {
            try {
                tickertape = tickertapeService.fundamentals(symbol);
            } catch (RuntimeException ignored) {
                tickertape = null;
            }
        }
        if (tickertapeService != null && missingBuyFields) {
            try {
                statements = tickertapeService.statementFields(symbol);
            } catch (RuntimeException ignored) {
                statements = null;
            }
        }
        return FundamentalsMerge.merge(local, yahoo, tickertape, statements);
    }

    private static boolean isCurrentFiling(Object period) {
        LocalDate day = parseDate(period);
        LocalDate now = LocalDate.now();
        return day != null && !day.isAfter(now) && !day.isBefore(now.minusDays(200));
    }

    private Map<String, Object> findLocalFundamentals(String symbol, boolean verifiedOnly) {
        try {
            var active = catalog.findActiveDataset(HistoricalPriceBackfillService.DATASET_FUNDAMENTALS_CURRENT);
            if (active.isEmpty() || (verifiedOnly && !active.get().isVerifiedMarketData())) return null;
            Path fPath = storage.resolveReadablePath(active.get().activeUri());
            if (fPath == null || !Files.exists(fPath)) return null;
            List<Map<String, Object>> rows = duckDb.queryRows("""
                    SELECT symbol, company_name, sector, cap_tier, as_of_date,
                           ttm_revenue_cr, revenue_yoy_pct, roe_pct, debt_to_equity,
                           opm_pct, promoter_holding_pct, inorganic_ma_flag, dividend_yield_pct
                    FROM read_parquet(?)
                    WHERE UPPER(symbol) = UPPER(?) %s
                    LIMIT 1
                    """.formatted(verifiedOnly ? "AND data_origin = 'VERIFIED_MARKET'" : ""), List.of(fPath.toAbsolutePath().toString(), symbol), 1);
            return rows.isEmpty() ? null : rows.get(0);
        } catch (Exception ignored) {
            return null;
        }
    }

    private static boolean isFreshEndDate(Object endDateObj, LocalDate latestCompletedSession) {
        if (latestCompletedSession != null) return latestCompletedSession.equals(parseDate(endDateObj));
        return isFreshEndDate(endDateObj);
    }

    private static boolean isFreshEndDate(Object endDateObj) {
        if (endDateObj == null) return false;
        String s = String.valueOf(endDateObj).trim();
        if (s.length() < 10) return false;
        try {
            LocalDate d = LocalDate.parse(s.substring(0, 10));
            return !d.isBefore(LocalDate.now().minusDays(YAHOO_PARQUET_FRESH_DAYS));
        } catch (RuntimeException ex) {
            return false;
        }
    }

    private static YahooChartService.ChartRead readYahooBars(YahooChartService yahoo, String sym, int days) {
        try {
            YahooChartService.ChartRead read = yahoo.bars(sym, days);
            if (read == null || read.bars() == null) {
                return new YahooChartService.ChartRead(Collections.emptyList(), false);
            }
            return read;
        } catch (RuntimeException ex) {
            return new YahooChartService.ChartRead(Collections.emptyList(), false);
        }
    }

    private static double trailingMean(double[] arr, int window) {
        int count = Math.min(arr.length, window);
        if (count <= 0) return 0.0;
        double s = 0.0;
        for (int i = arr.length - count; i < arr.length; i++) s += arr[i];
        return s / count;
    }

    private static double sampleStdDev(List<Double> values) {
        int n = values.size();
        if (n < 2) return 0.0;
        double m = 0.0;
        for (double v : values) m += v;
        m /= n;
        double s = 0.0;
        for (double v : values) s += (v - m) * (v - m);
        return Math.sqrt(s / (n - 1));
    }

    private void applyFullHistoryAveragesAndRsi(Map<String, Object> row, Path parquetPath, String symbol, String originFilter, String splitColumn) {
        List<Map<String, Object>> closeRows = duckDb.queryRows("""
                SELECT %s AS indicator_close
                FROM read_parquet(?)
                WHERE symbol = ? %s
                  AND trade_date >= CURRENT_DATE - INTERVAL '15' YEAR
                ORDER BY trade_date
                """.formatted(splitColumn, originFilter), List.of(parquetPath.toAbsolutePath().toString(), symbol), 5000);
        double[] rawCloses = new double[closeRows.size()];
        int n = 0;
        for (Map<String, Object> closeRow : closeRows) {
            double close = num(closeRow.get("indicator_close"));
            if (close > 0) rawCloses[n++] = close;
        }
        if (n != rawCloses.length) {
            rawCloses = java.util.Arrays.copyOf(rawCloses, n);
        }
        row.put("sma50", n >= 50 ? r2(trailingMean(rawCloses, 50)) : null);
        row.put("sma200", n >= 200 ? r2(trailingMean(rawCloses, 200)) : null);
        row.put("sma252", n >= 252 ? r2(trailingMean(rawCloses, 252)) : null);
        row.put("rsi14", n >= 15 ? r2(computeRsi14(rawCloses)) : null);
    }

    private static double computeRsi14(double[] closes) {
        if (closes.length < 15) return 50.0;
        int period = 14;
        double gain = 0.0;
        double loss = 0.0;
        for (int i = 1; i <= period; i++) {
            double diff = closes[i] - closes[i - 1];
            if (diff > 0) gain += diff;
            else loss -= diff;
        }
        double avgGain = gain / period;
        double avgLoss = loss / period;
        for (int i = period + 1; i < closes.length; i++) {
            double diff = closes[i] - closes[i - 1];
            avgGain = (avgGain * (period - 1) + Math.max(diff, 0.0)) / period;
            avgLoss = (avgLoss * (period - 1) + Math.max(-diff, 0.0)) / period;
        }
        if (avgLoss <= 1e-12) return 100.0;
        double rs = avgGain / avgLoss;
        return 100.0 - (100.0 / (1.0 + rs));
    }

    /**
     * UC3: Columnar cross-market aggregation grouped by sector & market-cap tier.
     */
    public Map<String, Object> aggregateBySectorAndCap() {
        return aggregateBySectorAndCap(resolvePricesParquet(), false);
    }

    public Map<String, Object> aggregateVerifiedSectors() {
        var dataset = catalog.findVerifiedDataset(HistoricalPriceBackfillService.DATASET_PRICES_DAILY);
        if (dataset.isEmpty()) return unavailableVerifiedData("Sector performance");
        Path path = storage.resolveReadablePath(dataset.get().activeUri());
        if (!Files.exists(path)) return unavailableVerifiedData("Sector performance");
        Map<String, Object> result = new LinkedHashMap<>(aggregateBySectorAndCap(path, true));
        result.put("provenance", dataset.get().provenance());
        return result;
    }

    public static Map<String, Object> unavailableVerifiedData(String subject) {
        return Map.of("status", "unavailable", "message", subject + " needs verified market data.",
                "provenance", Map.of("origin", LakeCatalogRepository.UNKNOWN_ORIGIN));
    }

    private Map<String, Object> aggregateBySectorAndCap(Path pricesPath, boolean verifiedOnly) {
        String originFilter = verifiedOnly ? "WHERE data_origin = 'VERIFIED_MARKET'" : "";
        List<Map<String, Object>> sectors = duckDb.queryRows("""
                WITH rets AS (
                    SELECT symbol, sector, cap_tier, trade_date, tr_adj_close, adv20_inr,
                           LAG(tr_adj_close) OVER (PARTITION BY symbol ORDER BY trade_date) AS prev_tr
                    FROM read_parquet(?)
                    %s
                ),
                per_stock AS (
                    SELECT symbol,
                           ANY_VALUE(sector) AS sector,
                           ANY_VALUE(cap_tier) AS cap_tier,
                           COUNT(*) AS rows_scanned,
                           (LAST(tr_adj_close ORDER BY trade_date) / NULLIF(FIRST(tr_adj_close ORDER BY trade_date), 0)) - 1.0 AS total_return,
                           STDDEV_SAMP(CASE WHEN prev_tr > 0 THEN LN(tr_adj_close / prev_tr) ELSE NULL END) * SQRT(252.0) AS ann_vol,
                           AVG(adv20_inr) AS mean_adv20_inr
                    FROM rets
                    GROUP BY symbol
                )
                SELECT sector,
                       cap_tier,
                       COUNT(*) AS stock_count,
                       SUM(rows_scanned) AS rows_scanned,
                       ROUND(AVG(total_return) * 100.0, 2) AS avg_total_return_pct,
                       ROUND(AVG(ann_vol) * 100.0, 2) AS avg_ann_vol_pct,
                       ROUND(SUM(mean_adv20_inr) / 1e7, 2) AS total_adv20_cr
                FROM per_stock
                GROUP BY sector, cap_tier
                ORDER BY avg_total_return_pct DESC
                """.formatted(originFilter), List.of(pricesPath.toAbsolutePath().toString()), 200);

        List<Map<String, Object>> stockRows = duckDb.queryRows("""
                WITH rets AS (
                    SELECT symbol, sector, cap_tier, trade_date, tr_adj_close, adv20_inr,
                           LAG(tr_adj_close) OVER (PARTITION BY symbol ORDER BY trade_date) AS prev_tr
                    FROM read_parquet(?)
                    %s
                )
                SELECT symbol,
                       ANY_VALUE(sector) AS sector,
                       ANY_VALUE(cap_tier) AS cap_tier,
                       ROUND(((LAST(tr_adj_close ORDER BY trade_date) / NULLIF(FIRST(tr_adj_close ORDER BY trade_date), 0)) - 1.0) * 100.0, 2) AS total_return_pct,
                       ROUND(STDDEV_SAMP(CASE WHEN prev_tr > 0 THEN LN(tr_adj_close / prev_tr) ELSE NULL END) * SQRT(252.0) * 100.0, 2) AS ann_vol_pct,
                       ROUND(AVG(adv20_inr) / 1e7, 2) AS adv20_cr
                FROM rets
                GROUP BY symbol
                ORDER BY total_return_pct DESC
                """.formatted(originFilter), List.of(pricesPath.toAbsolutePath().toString()), 500);

        Map<String, List<Map<String, Object>>> stocksByBucket = new LinkedHashMap<>();
        for (Map<String, Object> row : stockRows) {
            String key = String.valueOf(row.get("sector")) + "|" + String.valueOf(row.get("cap_tier"));
            List<Map<String, Object>> list = stocksByBucket.computeIfAbsent(key, k -> new ArrayList<>());
            if (list.size() < 10) {
                Map<String, Object> stock = new LinkedHashMap<>();
                stock.put("symbol", row.get("symbol"));
                stock.put("total_return_pct", row.get("total_return_pct"));
                stock.put("ann_vol_pct", row.get("ann_vol_pct"));
                stock.put("adv20_cr", row.get("adv20_cr"));
                list.add(stock);
            }
        }

        List<Map<String, Object>> enrichedBuckets = new ArrayList<>(sectors.size());
        for (Map<String, Object> bucket : sectors) {
            Map<String, Object> copy = new LinkedHashMap<>(bucket);
            String key = String.valueOf(bucket.get("sector")) + "|" + String.valueOf(bucket.get("cap_tier"));
            copy.put("top_stocks", stocksByBucket.getOrDefault(key, List.of()));
            enrichedBuckets.add(copy);
        }

        long totalRows = sectors.stream()
                .mapToLong(r -> r.get("rows_scanned") instanceof Number n ? n.longValue() : 0L)
                .sum();
        return Map.of(
                "totalRowsScanned", totalRows,
                "buckets", enrichedBuckets);
    }

    public List<String> listAvailableSymbols() {
        Set<String> all = new TreeSet<>();
        Path pricesPath = resolvePricesParquet();
        duckDb.queryRows(
                        "SELECT DISTINCT symbol FROM read_parquet(?) ORDER BY symbol",
                        List.of(pricesPath.toAbsolutePath().toString()),
                        1000)
                .forEach(r -> all.add(String.valueOf(r.get("symbol"))));

        Path yahooCache = resolveYahooCacheParquet();
        if (yahooCache != null && Files.exists(yahooCache)) {
            duckDb.queryRows(
                            "SELECT DISTINCT symbol FROM read_parquet(?) ORDER BY symbol",
                            List.of(yahooCache.toAbsolutePath().toString()),
                            1000)
                    .forEach(r -> all.add(String.valueOf(r.get("symbol"))));
        }
        return List.copyOf(all);
    }

    public List<String> listVerifiedSymbols() {
        Set<String> verified = new TreeSet<>();
        catalog.findVerifiedDataset(DATASET_YAHOO_PRICES_CACHE).ifPresent(dataset ->
                addDistinctSymbols(storage.resolveReadablePath(dataset.activeUri()), verified));
        return List.copyOf(verified);
    }

    /**
     * Distinct symbols that already have local price history, bounded for a full-universe rating scan.
     */
    public List<String> listLocallyPricedSymbols() {
        Set<String> all = new TreeSet<>();
        addDistinctSymbols(resolvePricesParquet(), all);
        addDistinctSymbols(resolveYahooCacheParquet(), all);
        return List.copyOf(all);
    }

    /**
     * Distinct symbols in the current fundamentals snapshot, with no sales or quality floor.
     */
    public List<String> listFundamentalSymbols() {
        Set<String> all = new TreeSet<>();
        try {
            var active = catalog.findActiveDataset(HistoricalPriceBackfillService.DATASET_FUNDAMENTALS_CURRENT);
            if (active.isPresent()) {
                Path fPath = storage.resolveReadablePath(active.get().activeUri());
                addDistinctSymbols(fPath, all);
            }
        } catch (RuntimeException ignored) {
            return List.of();
        }
        return List.copyOf(all);
    }

    private void addDistinctSymbols(Path parquetPath, Set<String> into) {
        if (parquetPath == null || !Files.exists(parquetPath)) return;
        duckDb.queryRows(
                        "SELECT DISTINCT symbol FROM read_parquet(?) ORDER BY symbol",
                        List.of(parquetPath.toAbsolutePath().toString()),
                        DuckDbQueryGuard.MAX_API_ROWS)
                .forEach(r -> {
                    Object raw = r.get("symbol");
                    if (raw == null) return;
                    String symbol = String.valueOf(raw).trim().toUpperCase(Locale.ROOT);
                    if (!symbol.isBlank()) into.add(symbol);
                });
    }

    Path resolveYahooCacheParquet() {
        var active = catalog.findActiveDataset(DATASET_YAHOO_PRICES_CACHE);
        if (active.isPresent()) {
            Path p = storage.resolveReadablePath(active.get().activeUri());
            if (Files.exists(p)) return p;
        }
        return null;
    }

    Path resolvePricesParquet() {
        var active = catalog.findActiveDataset(HistoricalPriceBackfillService.DATASET_PRICES_DAILY);
        if (active.isPresent()) {
            Path p = storage.resolveReadablePath(active.get().activeUri());
            if (Files.exists(p)) return p;
        }
        if (!props.isApiOnly()) {
            backfill.ensureSampleLakeReady(10);
            var seeded = catalog.findActiveDataset(HistoricalPriceBackfillService.DATASET_PRICES_DAILY);
            if (seeded.isPresent()) {
                return storage.resolveReadablePath(seeded.get().activeUri());
            }
        }
        throw new IllegalStateException("Prices Parquet dataset not initialized yet. Run backfill job first.");
    }

    private Boolean drawdownRecovered(Path parquetPath, String symbol, int lookbackYears, String originFilter) {
        List<Map<String, Object>> rows = duckDb.queryRows("""
                WITH base AS (
                    SELECT trade_date, tr_adj_close,
                           MAX(tr_adj_close) OVER (ORDER BY trade_date
                               ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_peak
                    FROM read_parquet(?)
                    WHERE symbol = ? %s
                      AND trade_date >= (SELECT MAX(trade_date) FROM read_parquet(?) WHERE symbol = ? %s)
                          - CAST(? AS INTEGER) * INTERVAL '365' DAY
                ),
                dd AS (
                    SELECT trade_date, tr_adj_close, running_peak,
                           (tr_adj_close / NULLIF(running_peak, 0) - 1.0) AS drawdown
                    FROM base
                ),
                trough AS (
                    SELECT trade_date AS trough_date, running_peak AS peak_at_trough, drawdown
                    FROM dd
                    ORDER BY drawdown ASC, trade_date ASC
                    LIMIT 1
                )
                SELECT CASE
                    WHEN (SELECT MIN(drawdown) FROM dd) >= -0.000000001 THEN TRUE
                    WHEN EXISTS (
                        SELECT 1
                        FROM base b, trough t
                        WHERE b.trade_date > t.trough_date
                          AND b.tr_adj_close >= t.peak_at_trough * 0.999
                    ) THEN TRUE
                    ELSE FALSE
                END AS recovered
                """.formatted(originFilter, originFilter), List.of(
                parquetPath.toAbsolutePath().toString(),
                symbol,
                parquetPath.toAbsolutePath().toString(),
                symbol,
                lookbackYears), 1);
        if (rows.isEmpty() || rows.get(0).get("recovered") == null) return null;
        Object recovered = rows.get(0).get("recovered");
        if (recovered instanceof Boolean b) return b;
        return Boolean.parseBoolean(String.valueOf(recovered));
    }

    private static boolean lacksDistinctDailyRange(Map<String, Object> cached) {
        Object seriesObj = cached.get("recentSeries");
        if (!(seriesObj instanceof List<?> rows) || rows.isEmpty()) return true;
        int checked = 0;
        int flat = 0;
        for (Object rowObj : rows) {
            if (!(rowObj instanceof Map<?, ?> row)) continue;
            double close = num(row.get("raw_close") != null ? row.get("raw_close") : row.get("split_adj_close"));
            double high = num(row.get("raw_high"));
            double low = num(row.get("raw_low"));
            if (!(close > 0)) continue;
            checked++;
            if (!(high > 0) || !(low > 0) || (Math.abs(high - close) < 0.011 && Math.abs(low - close) < 0.011)) {
                flat++;
            }
            if (checked >= 20) break;
        }
        return checked > 0 && flat == checked;
    }

    private static boolean barsHaveDistinctRange(List<Map<String, Object>> bars) {
        int checked = 0;
        for (Map<String, Object> bar : bars) {
            double close = num(bar.get("close"));
            double high = num(bar.get("high"));
            double low = num(bar.get("low"));
            if (!(close > 0)) continue;
            checked++;
            if (high > 0 && low > 0 && (Math.abs(high - close) >= 0.011 || Math.abs(low - close) >= 0.011)) {
                return true;
            }
            if (checked >= 20) break;
        }
        return false;
    }

    private Map<String, Object> finishWindow(Map<String, Object> row, int lookbackYears, boolean allowWeb) {
        if (row == null || !Boolean.TRUE.equals(row.get("found"))) {
            return row;
        }
        row.put("sharpeRiskFreeRatePct", WindowReturn.RISK_FREE_RATE * 100.0);
        long observations = row.get("trading_days") instanceof Number n ? n.longValue() : 0;
        Double actualGrowth = WindowReturn.availableHistoryReturnPct(
                positiveOrNull(row.get("first_tr_close")), positiveOrNull(row.get("last_tr_close")),
                parseDate(row.get("start_date")), parseDate(row.get("end_date")), observations);
        row.put("availableHistoryCagrPct", actualGrowth == null ? null : r2(actualGrowth));
        attachIndexComparison(row, lookbackYears, allowWeb);
        return row;
    }

    /**
     * Nifty 50 uses the existing Yahoo index symbol. No sector-index price series is wired,
     * so the sector comparison stays null.
     */
    private void attachIndexComparison(Map<String, Object> row, int lookbackYears, boolean allowWeb) {
        row.put("sectorIndexReturnPct", null);
        row.put("sectorIndexLabel", null);
        row.put("sectorIndexStartDate", null);
        row.put("sectorIndexEndDate", null);

        LocalDate stockStart = parseDate(row.get("start_date"));
        LocalDate stockEnd = parseDate(row.get("end_date"));
        Map<String, Object> nifty = indexWindow(lookbackYears, stockStart, stockEnd, allowWeb);
        if (nifty == null) {
            row.put("nifty50ReturnPct", null);
            row.put("nifty50StartDate", null);
            row.put("nifty50EndDate", null);
            return;
        }
        row.put("nifty50ReturnPct", nifty.get("returnPct"));
        row.put("nifty50StartDate", nifty.get("startDate"));
        row.put("nifty50EndDate", nifty.get("endDate"));
    }

    private Map<String, Object> indexWindow(int years, LocalDate stockStart, LocalDate stockEnd, boolean allowWeb) {
        if (!WindowReturn.coversYears(stockStart, stockEnd, years)) return null;
        Path saved = catalog.findVerifiedDataset(DATASET_NIFTY50_PRICES)
                .map(dataset -> storage.resolveReadablePath(dataset.activeUri()))
                .filter(Files::exists).orElse(null);
        Map<String, Object> existing = saved == null ? null : readIndexWindow(saved, years, stockStart, stockEnd);
        if (existing != null || !allowWeb) return existing;

        YahooChartService yahoo = yahooChartProvider == null ? null : yahooChartProvider.getIfAvailable();
        if (yahoo == null) return null;
        List<Map<String, Object>> bars = readYahooBars(yahoo, "^NSEI", 3650).bars();
        if (bars.size() < 2) return null;
        LocalDate firstDay = parseDate(bars.get(0).get("date"));
        LocalDate lastDay = parseDate(bars.get(bars.size() - 1).get("date"));
        if (!props.isApiOnly() && firstDay != null && lastDay != null
                && !firstDay.isAfter(stockStart) && !lastDay.isBefore(stockEnd)) {
            Path persisted = persistYahooBarsToParquet("^NSEI", bars, DATASET_NIFTY50_PRICES, "nifty50_price_index");
            if (persisted != null) return readIndexWindow(persisted, years, stockStart, stockEnd);
        }
        var window = bars.stream().filter(bar -> {
            LocalDate date = parseDate(bar.get("date"));
            return date != null && !date.isBefore(stockStart) && !date.isAfter(stockEnd);
        }).toList();
        if (window.size() < 2) return null;
        var first = window.get(0);
        var last = window.get(window.size() - 1);
        return matchedIndexWindow(years, stockStart, stockEnd, parseDate(first.get("date")), parseDate(last.get("date")),
                positiveOrNull(first.get("close")), positiveOrNull(last.get("close")), window.size());
    }

    private Map<String, Object> readIndexWindow(Path path, int years, LocalDate stockStart, LocalDate stockEnd) {
        var row = duckDb.queryRows("""
                SELECT MIN(trade_date) AS start_date, MAX(trade_date) AS end_date,
                       FIRST(raw_close ORDER BY trade_date) AS first_close,
                       LAST(raw_close ORDER BY trade_date) AS last_close, COUNT(*) AS observations
                FROM read_parquet(?)
                WHERE symbol = '^NSEI' AND trade_date BETWEEN ? AND ?
                """, List.of(path.toAbsolutePath().toString(), java.sql.Date.valueOf(stockStart),
                java.sql.Date.valueOf(stockEnd)), 1).get(0);
        return matchedIndexWindow(years, stockStart, stockEnd, parseDate(row.get("start_date")),
                parseDate(row.get("end_date")), positiveOrNull(row.get("first_close")),
                positiveOrNull(row.get("last_close")), ((Number) row.get("observations")).longValue());
    }

    private static Map<String, Object> matchedIndexWindow(int years, LocalDate stockStart, LocalDate stockEnd,
                                                          LocalDate start, LocalDate end, Double first, Double last,
                                                          long observations) {
        if (!WindowReturn.sameWindow(stockStart, stockEnd, start, end, years)) return null;
        Double value = WindowReturn.annualizedReturnPct(first, last, start, end, observations, years);
        return value == null ? null : Map.of("returnPct", r2(value), "startDate", start.toString(), "endDate", end.toString());
    }

    private static Double positiveOrNull(Object value) {
        if (value == null || value.toString().isBlank()) {
            return null;
        }
        double n = value instanceof Number number ? number.doubleValue() : num(value);
        return n > 0 ? n : null;
    }

    private static LocalDate parseDate(Object value) {
        if (value == null) {
            return null;
        }
        String text = String.valueOf(value).trim();
        if (text.length() < 10) {
            return null;
        }
        try {
            return LocalDate.parse(text.substring(0, 10));
        } catch (RuntimeException ex) {
            return null;
        }
    }

    private static double positiveOr(Object value, double fallback) {
        double n = num(value);
        return n > 0 ? n : fallback;
    }

    private static double num(Object o) {
        return o instanceof Number n ? n.doubleValue() : 0.0;
    }

    private static double r2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }

    private static String sha256(Path file) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        md.update(Files.readAllBytes(file));
        return HexFormat.of().formatHex(md.digest());
    }

    private static void deleteQuietly(Path p) {
        if (p != null) {
            try {
                Files.deleteIfExists(p);
            } catch (IOException ignored) {
            }
        }
    }
}
