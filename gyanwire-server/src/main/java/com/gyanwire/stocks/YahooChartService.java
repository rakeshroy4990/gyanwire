package com.gyanwire.stocks;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.cache.WebResponseStore;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/**
 * Server-side Yahoo fetch (avoids browser CORS). Prices, trailing dividend yield, the next ex-date,
 * and live company fundamentals (sales, profit return, margins, debt). No scoring.
 */
@Service
public class YahooChartService {

    private static final Pattern SYMBOL = Pattern.compile("^[A-Za-z0-9^.=&-]{1,32}$");
    private static final Duration CACHE_TTL = Duration.ofHours(1);
    private static final Duration SAVED_TTL = Duration.ofMinutes(1);
    private static final Duration FUNDAMENTALS_TTL = Duration.ofDays(1);
    static final int FUNDAMENTALS_MAP_VERSION = 5;
    private static final int MAX_CHARS = 2_000_000;
    private static final TypeReference<List<Map<String, Object>>> BARS = new TypeReference<>() {};
    private static final TypeReference<Map<String, Object>> QUOTE = new TypeReference<>() {};
    private static final TypeReference<Map<String, Object>> FUNDAMENTALS_MAP = new TypeReference<>() {};

    private final ObjectMapper mapper;
    private final WebResponseStore responses;
    private final HttpClient http;
    private RemoteGet remote = new RemoteGet() {
        @Override
        public String body(URI uri) {
            return httpBody(uri, null).body();
        }

        @Override
        public Fetched fetch(URI uri, String cookie) {
            return httpBody(uri, cookie);
        }
    };
    private final ConcurrentHashMap<String, Cached> cache = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, CachedQuote> quotes = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, CachedQuote> trailingDividends = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, CachedFundamentals> fundamentalsCache = new ConcurrentHashMap<>();

    public YahooChartService(ObjectMapper mapper, WebResponseStore responses) {
        this.mapper = mapper;
        this.responses = responses;
        this.http = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(8))
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();
    }

    /** Bars for the page, plus whether they came from the last saved copy. */
    public record ChartRead(List<Map<String, Object>> bars, boolean fromCache) {}

    public ChartRead bars(String rawSymbol, int days) {
        String symbol = normalizeSymbol(rawSymbol);
        int window = Math.max(30, Math.min(days, 3700));
        String cacheKey = symbol + "|" + window;
        Cached hit = cache.get(cacheKey);
        if (hit != null && hit.until().isAfter(Instant.now())) {
            return new ChartRead(hit.bars(), hit.fromCache());
        }
        var stored = responses.recallFresh(WebResponseStore.chart(symbol, window), BARS, CACHE_TTL);
        if (stored.isPresent() && !stored.get().isEmpty() && !needsLongHistoryRepair(stored.get(), window))
            return new ChartRead(stored.get(), true);
        try {
            List<Map<String, Object>> bars = fetchBars(symbol, window);
            // A response under the long-window cache key may itself be truncated.
            // Try an explicit date window once; don't refresh the timestamp of a saved short response.
            if (needsLongHistoryRepair(bars, window)) {
                try {
                    var recovered = fetchBarsExplicit(symbol, window);
                    if (preferChart(recovered, bars)) bars = recovered;
                } catch (RuntimeException ignored) { /* retain available verified observations */ }
            }
            var previous = responses.recall(WebResponseStore.chart(symbol, window), BARS);
            if (previous.isPresent() && preferChart(previous.get(), bars)) {
                var retained = List.copyOf(previous.get());
                cache.put(cacheKey, new Cached(Instant.now().plus(CACHE_TTL), retained, true));
                return new ChartRead(retained, true);
            }
            cache.put(cacheKey, new Cached(Instant.now().plus(CACHE_TTL), bars, false));
            responses.remember(WebResponseStore.chart(symbol, window), bars);
            return new ChartRead(bars, false);
        } catch (RuntimeException ex) {
            ChartRead saved = savedBars(symbol, window, cacheKey);
            if (saved != null) return saved;
            throw ex;
        }
    }

    void useFetcherForTest(RemoteGet remote) {
        this.remote = remote;
    }

    void clearMemoryForTest() {
        cache.clear();
        quotes.clear();
        trailingDividends.clear();
        fundamentalsCache.clear();
    }

    /** Trailing yield as a ratio (0.02 = 2%) and the next ex-dividend date, when Yahoo has one. */
    public Map<String, Object> quote(String rawSymbol) {
        String symbol = normalizeSymbol(rawSymbol);
        String bare = symbol.replaceFirst("\\.(NS|BO)$", "");
        CachedQuote hit = quotes.get(symbol);
        if (hit != null && hit.until().isAfter(Instant.now())) return hit.body();
        var stored = responses.recallFresh(WebResponseStore.quote(bare), QUOTE, CACHE_TTL)
                .filter(body -> symbol.equals(body.get("providerSymbol")));
        if (stored.isPresent()) return stored.get();
        try {
            Map<String, Object> body = new LinkedHashMap<>(fetchQuote(symbol));
            body.put("providerSymbol", symbol);
            quotes.put(symbol, new CachedQuote(Instant.now().plus(CACHE_TTL), body));
            responses.remember(WebResponseStore.quote(bare), body);
            return body;
        } catch (RuntimeException ex) {
            Map<String, Object> saved = savedQuote(symbol, bare);
            if (saved != null) return saved;
            throw ex;
        }
    }

    /** Exact listing, rolling 365-day event history. Never use the cross-venue quote cache. */
    public Map<String, Object> trailingDividendQuote(String rawSymbol) {
        if (rawSymbol == null || !rawSymbol.toUpperCase(Locale.ROOT).matches("[A-Z0-9=&^-]{1,29}\\.(NS|BO)")) {
            throw new IllegalArgumentException("An exchange-qualified symbol is required");
        }
        String symbol = normalizeSymbol(rawSymbol.toUpperCase(Locale.ROOT));
        Instant now = Instant.now();
        CachedQuote hit = trailingDividends.get(symbol);
        if (hit != null && hit.until().isAfter(now)) return hit.body();
        String encoded = URLEncoder.encode(symbol, StandardCharsets.UTF_8);
        JsonNode chart = getJson(URI.create("https://query1.finance.yahoo.com/v8/finance/chart/" + encoded
                + "?interval=1d&events=div&period1=" + now.minus(Duration.ofDays(372)).getEpochSecond()
                + "&period2=" + now.getEpochSecond()));
        Map<String, Object> body = mapTrailingDividendQuote(chart, symbol, now);
        trailingDividends.put(symbol, new CachedQuote(now.plus(CACHE_TTL), body));
        return body;
    }

    Map<String, Object> mapTrailingDividendQuote(JsonNode root, String symbol, Instant now) {
        JsonNode result = root.path("chart").path("result");
        JsonNode chart = result.path(0);
        JsonNode meta = chart.path("meta");
        if (!symbol.equalsIgnoreCase(meta.path("symbol").asText()) || !"INR".equals(meta.path("currency").asText())) {
            throw new IllegalStateException("Dividend listing or currency could not be verified");
        }
        long cutoff = now.minus(Duration.ofDays(365)).getEpochSecond();
        long end = now.getEpochSecond();
        long earliest = Long.MAX_VALUE, latest = Long.MIN_VALUE;
        for (JsonNode date : chart.path("timestamp")) {
            long when = date.asLong(0);
            if (when > 0 && when <= end) {
                earliest = Math.min(earliest, when);
                latest = Math.max(latest, when);
            }
        }
        // Do not turn missing/truncated chart history into a zero payout.
        if (earliest == Long.MAX_VALUE || earliest > cutoff + Duration.ofDays(7).toSeconds()
                || latest < end - Duration.ofDays(7).toSeconds()) {
            throw new IllegalStateException("Full trailing dividend window unavailable");
        }
        JsonNode events = chart.path("events").path("dividends");
        if (!events.isMissingNode() && !events.isObject()) throw new IllegalStateException("Invalid dividend events");
        for (JsonNode event : events) {
            Double amount = number(event.path("amount"));
            if (event.path("date").asLong(0) <= 0 || amount == null || amount <= 0) {
                throw new IllegalStateException("Invalid dividend event");
            }
        }
        Map<String, Object> body = mapDividends(root, now);
        if (body.get("dividendPerShare") == null) {
            body.put("dividendPerShare", 0.0);
            body.put("dividendYield", 0.0);
        }
        body.put("providerSymbol", symbol);
        body.put("dividendBasis", "TRAILING_365_DAY_EVENTS");
        body.put("windowStart", Instant.ofEpochSecond(cutoff).atZone(ZoneOffset.UTC).toLocalDate().toString());
        body.put("windowEnd", now.atZone(ZoneOffset.UTC).toLocalDate().toString());
        return body;
    }

    /**
     * Live company fundamentals from Yahoo quoteSummary (sales, profit return, margins, debt),
     * mapped to the same snake_case keys as the local fundamentals table.
     * Lookup order: in-memory cache -> fresh Postgres DB copy (<= 24h, 0 Yahoo calls) ->
     * live Yahoo (.NS then .BO, persisted to Postgres) -> stale Postgres DB backup.
     */
    public Map<String, Object> fundamentals(String rawSymbol) {
        String symbol = normalizeSymbol(rawSymbol);
        String bare = symbol.replaceFirst("\\.(NS|BO)$", "");
        CachedFundamentals hit = fundamentalsCache.get(symbol);
        if (hit != null && hit.until().isAfter(Instant.now()) && isCurrentMapping(hit.body())) {
            return hit.body();
        }

        Map<String, Object> saved = recallSavedFundamentals(bare);
        if (isUsableSavedFundamentals(saved)) {
            fundamentalsCache.put(symbol, new CachedFundamentals(Instant.now().plus(FUNDAMENTALS_TTL), saved));
            return saved;
        }

        try {
            Map<String, Object> body = fetchFundamentals(symbol, bare);
            body.put("fetchedAt", Instant.now().toString());
            fundamentalsCache.put(symbol, new CachedFundamentals(Instant.now().plus(FUNDAMENTALS_TTL), body));
            responses.remember(fundamentalsKey(bare), body);
            return body;
        } catch (RuntimeException ex) {
            String other = alternateListing(symbol);
            if (other != null) {
                try {
                    Map<String, Object> alt = fetchFundamentals(other, bare);
                    alt.put("fetchedAt", Instant.now().toString());
                    fundamentalsCache.put(symbol, new CachedFundamentals(Instant.now().plus(FUNDAMENTALS_TTL), alt));
                    responses.remember(fundamentalsKey(bare), alt);
                    return alt;
                } catch (RuntimeException ignored) {
                    // fall through to stale DB backup
                }
            }
            if (saved != null && (isCurrentMapping(saved) || mapVersion(saved) == 4)) {
                Map<String, Object> copy = new LinkedHashMap<>(saved);
                copy.put("fromCache", true);
                fundamentalsCache.put(symbol, new CachedFundamentals(Instant.now().plus(SAVED_TTL), copy));
                return copy;
            }
            throw ex;
        }
    }

    private static String fundamentalsKey(String bare) {
        return "/api/analytics/fundamentals?symbol=" + bare;
    }

    public Map<String, Object> savedFundamentals(String rawSymbol) {
        return recallSavedFundamentals(normalizeSymbol(rawSymbol).replaceFirst("\\.(NS|BO)$", ""));
    }

    public List<String> savedComparableSymbols(String sector, String industry) {
        return responses.comparableFundamentalSymbols(sector, industry, Integer.MAX_VALUE);
    }

    public List<Map<String,Object>> savedBseValuationPeers(String sector,String industry) {
        return responses.comparableBseValuations(sector,industry,Integer.MAX_VALUE);
    }

    public List<Map<String,Object>> bseValuationCandidates(String sector,String industry) {
        return responses.bseValuationCandidates(sector,industry,20);
    }

    public Map<String,Object> observeValuationHistory(Map<String,Object> stock,Instant cutoff) {
        return ValuationObservationHistory.observe(responses,stock,cutoff);
    }

    private Map<String, Object> recallSavedFundamentals(String bare) {
        Optional<Map<String, Object>> row = responses.recall(fundamentalsKey(bare), FUNDAMENTALS_MAP);
        if (row.isEmpty() || row.get().isEmpty()) return null;
        if (!hasFundamentalData(row.get())) return null;
        return new LinkedHashMap<>(row.get());
    }

    /** Same freshness and schema checks used by the write-through fundamentals lookup. */
    public static boolean isUsableSavedFundamentals(Map<String, Object> row) {
        return row != null && isFreshFundamentals(row) && isCompleteFundamentals(row);
    }

    private static boolean isCurrentMapping(Map<String, Object> row) {
        return row != null
                && row.get("financial_currency") != null
                && mapVersion(row) == FUNDAMENTALS_MAP_VERSION;
    }

    private static boolean isCompleteFundamentals(Map<String, Object> row) {
        // An issuer may legitimately have no P/E or P/B. Persisted revenue,
        // profitability or balance-sheet data is still a valid provider snapshot.
        return isCurrentMapping(row) && hasFundamentalData(row);
    }

    private static boolean hasFundamentalData(Map<String, Object> row) {
        return List.of("ttm_revenue_cr", "revenue_yoy_pct", "roe_pct", "opm_pct", "roa_pct",
                "debt_to_equity", "pe", "pb", "net_income", "trailing_pe", "forward_pe",
                "dividend_yield_pct", "eps_ttm", "earnings_yoy_pct", "profit_margin_pct",
                "annual_roe_pct", "annual_profit_margin_pct").stream()
                .anyMatch(key -> row.get(key) instanceof Number n && Double.isFinite(n.doubleValue()))
                || row.entrySet().stream().anyMatch(e -> e.getKey().startsWith("growth_")
                    && e.getValue() instanceof Number n && Double.isFinite(n.doubleValue()));
    }

    private static int mapVersion(Map<String, Object> row) {
        Object raw = row.get("fundamentals_map_version");
        return raw instanceof Number number ? number.intValue() : 0;
    }

    private static boolean isFreshFundamentals(Map<String, Object> row) {
        Object raw = row.get("fetchedAt");
        if (raw == null) return false;
        try {
            Instant fetched = Instant.parse(String.valueOf(raw));
            return fetched.plus(FUNDAMENTALS_TTL).isAfter(Instant.now());
        } catch (RuntimeException ex) {
            return false;
        }
    }

    private Map<String, Object> fetchFundamentals(String symbol, String bare) {
        String encoded = URLEncoder.encode(symbol, StandardCharsets.UTF_8);
        CrumbSession session = fetchCrumbSession();
        URI uri = URI.create("https://query2.finance.yahoo.com/v10/finance/quoteSummary/"
                + encoded
                + "?modules=financialData,defaultKeyStatistics,summaryDetail,assetProfile,quoteType,incomeStatementHistory,balanceSheetHistory,cashflowStatementHistory"
                + "&crumb=" + URLEncoder.encode(session.crumb(), StandardCharsets.UTF_8));
        Fetched response = remote.fetch(uri, session.cookie());
        String body = response == null ? null : response.body();
        if (body == null || body.isBlank() || body.length() > MAX_CHARS) {
            throw new IllegalStateException("Yahoo fundamentals empty");
        }
        try {
            var root = mapper.readTree(body);
            if (bare.endsWith(".BO")) {
                var identity = root.path("quoteSummary").path("result").path(0).path("quoteType");
                if (!symbol.equals(identity.path("symbol").asText())
                        || !java.util.Set.of("BSE","BOM").contains(identity.path("exchange").asText())
                        || !"EQUITY".equals(identity.path("quoteType").asText()))
                    throw new IllegalStateException("Unverified BSE listing");
            }
            Map<String, Object> mapped = mapFundamentals(root, bare);
            try {
                fetchAnnual(encoded, session, mapped);
            } catch (Exception ignored) { /* keep the successful quote summary */ }
            mapped.put("annualAttemptAt", Instant.now().toString());
            return mapped;
        } catch (IllegalStateException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IllegalStateException("Yahoo fundamentals failed: " + ex.getMessage(), ex);
        }
    }

    private void fetchAnnual(String encoded, CrumbSession session, Map<String,Object> mapped) throws Exception {
        long end = Instant.now().getEpochSecond();
        long start = LocalDate.now(ZoneOffset.UTC).minusYears(7).atStartOfDay(ZoneOffset.UTC).toEpochSecond();
        String types = String.join(",", ANNUAL_GROWTH_TYPES.keySet());
        URI history = URI.create("https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/"
                + encoded + "?symbol=" + encoded + "&type=" + types + "&period1=" + start + "&period2=" + end
                + "&crumb=" + URLEncoder.encode(session.crumb(), StandardCharsets.UTF_8));
        Fetched annual = remote.fetch(history, session.cookie());
        if (annual != null && annual.body() != null && annual.body().length() <= MAX_CHARS)
            mapAnnualTimeSeries(mapper.readTree(annual.body()), mapped);
    }

    // A pre-existing core snapshot can predate annual ingestion. Fetch only
    // annual fields, once per fresh snapshot. Never refresh the dates of other observations.
    private final java.util.Set<String> annualInFlight = ConcurrentHashMap.newKeySet();
    private final java.util.concurrent.Semaphore annualSlots = new java.util.concurrent.Semaphore(2);

    // Directory-resolved BSE equities use their own keys, never the bare NSE cache or alternateListing.
    private final Map<String,Instant> bseRetryAfter = new ConcurrentHashMap<>();

    /** Exact BSE identity, cache only; never fall back to the same bare NSE ticker. */
    public Map<String,Object> savedBseFundamentals(String ticker,String code,String isin) {
        if (ticker == null || !ticker.matches("[A-Z0-9&_-]{1,32}") || code == null || !code.matches("[0-9]{6}")
                || isin == null || !isin.matches("INE[A-Z0-9]{4}01[A-Z0-9]{2}[0-9]")) return Map.of();
        String symbol=ticker+".BO";
        var saved=recallSavedFundamentals("BSE:"+code+":"+isin+":"+symbol);
        return saved != null && symbol.equals(saved.get("symbol")) && isin.equals(saved.get("isin"))
                && code.equals(saved.get("bseCode")) ? saved : Map.of();
    }

    public Map<String,Object> bseFundamentals(String ticker, String code, String isin) {
        if (ticker == null || !ticker.matches("[A-Z0-9&_-]{1,32}") || code == null || !code.matches("[0-9]{6}")
                || isin == null || !isin.matches("INE[A-Z0-9]{4}01[A-Z0-9]{2}[0-9]")) return Map.of();
        String symbol = ticker + ".BO";
        String key = "BSE:" + code + ":" + isin + ":" + symbol;
        var saved = recallSavedFundamentals(key);
        if (saved != null && (!symbol.equals(saved.get("symbol")) || !isin.equals(saved.get("isin"))
                || !code.equals(saved.get("bseCode")))) saved = null;
        var fallback = saved == null ? Map.<String,Object>of() : saved;
        if (isUsableSavedFundamentals(saved) || isProviderCoolingDown()
                || bseRetryAfter.getOrDefault(key, Instant.EPOCH).isAfter(Instant.now())
                || !annualInFlight.add(key)) return fallback;
        if (!annualSlots.tryAcquire()) {
            annualInFlight.remove(key);
            return fallback;
        }
        try {
            var facts = fetchFundamentals(symbol, symbol);
            facts.put("fetchedAt", Instant.now().toString());
            facts.put("bseCode",code);
            facts.put("isin",isin);
            bseRetryAfter.remove(key);
            responses.remember(fundamentalsKey(key), facts);
            return facts;
        } catch (RuntimeException unavailable) {
            bseRetryAfter.put(key, Instant.now().plus(Duration.ofMinutes(15)));
            return fallback;
        } finally {
            annualSlots.release();
            annualInFlight.remove(key);
        }
    }

    public Map<String,Object> supplementAnnual(String raw, Map<String,Object> saved) {
        if (!isUsableSavedFundamentals(saved) || saved.containsKey("annualAttemptAt")
                || saved.containsKey("growth_eps_3y_pct") || isProviderCoolingDown()) return saved;
        String symbol = normalizeSymbol(raw);
        if (!symbol.endsWith(".NS") || !annualInFlight.add(symbol)) return saved;
        if (!annualSlots.tryAcquire()) {
            annualInFlight.remove(symbol);
            return saved;
        }
        try {
            String bare = symbol.substring(0, symbol.length()-3);
            var latest = recallSavedFundamentals(bare);
            if (latest == null || !java.util.Objects.equals(saved.get("fetchedAt"), latest.get("fetchedAt"))) return saved;
            if (latest.containsKey("annualAttemptAt")) return latest;
            var enriched = new LinkedHashMap<>(latest);
            try {
                fetchAnnual(URLEncoder.encode(symbol, StandardCharsets.UTF_8), fetchCrumbSession(), enriched);
            } catch (Exception ignored) { /* keep original timestamps and facts on provider failure */ }
            enriched.put("annualAttemptAt",Instant.now().toString());
            responses.remember(fundamentalsKey(bare), enriched);
            fundamentalsCache.remove(symbol);
            return enriched;
        } finally {
            annualSlots.release();
            annualInFlight.remove(symbol);
        }
    }

    private CrumbSession fetchCrumbSession() {
        Fetched seed = remote.fetch(URI.create("https://fc.yahoo.com"), null);
        String cookie = seed == null ? null : seed.setCookie();
        Fetched crumbResponse = remote.fetch(
                URI.create("https://query2.finance.yahoo.com/v1/test/getcrumb"), cookie);
        String crumb = crumbResponse == null || crumbResponse.body() == null ? "" : crumbResponse.body().trim();
        if (crumb.isBlank() || crumb.length() > 100 || crumb.contains("{")
                || crumb.toLowerCase(Locale.ROOT).contains("invalid")) {
            throw new IllegalStateException("Yahoo crumb unavailable");
        }
        return new CrumbSession(cookie, crumb);
    }

    Map<String, Object> mapFundamentals(JsonNode root, String bareSymbol) {
        JsonNode result = root.path("quoteSummary").path("result");
        if (!result.isArray() || result.isEmpty()) {
            throw new IllegalStateException("Yahoo fundamentals empty");
        }
        JsonNode first = result.get(0);
        JsonNode financials = first.path("financialData");
        JsonNode stats = first.path("defaultKeyStatistics");
        JsonNode summary = first.path("summaryDetail");
        String financialCurrency = text(financials.path("financialCurrency"));
        if (financialCurrency == null) financialCurrency = "INR";
        boolean inrAmounts = "INR".equalsIgnoreCase(financialCurrency);
        JsonNode latestIncome = statementAt(
                first.path("incomeStatementHistory").path("incomeStatementHistory"), 0);
        Double statementRevenue = number(latestIncome.path("totalRevenue"));
        Double totalRevenue = inrAmounts ? number(financials.path("totalRevenue")) : statementRevenue;
        if (totalRevenue == null && inrAmounts) totalRevenue = statementRevenue;
        Double revenueGrowth = ratioPct(financials.path("revenueGrowth"));
        Double roe = ratioPct(financials.path("returnOnEquity"));
        Double opm = ratioPct(financials.path("operatingMargins"));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("symbol", bareSymbol);
        String name = text(first.path("quoteType").path("longName"));
        if (name == null) name = text(first.path("quoteType").path("shortName"));
        out.put("company_name", name);
        String sector = text(first.path("assetProfile").path("sectorDisp"));
        if (sector == null) sector = text(first.path("assetProfile").path("sector"));
        out.put("sector", sector);
        String industry = text(first.path("assetProfile").path("industryDisp"));
        if (industry == null) industry = text(first.path("assetProfile").path("industry"));
        out.put("industry", industry);
        out.put("cap_tier", null);
        String asOf = epochDate(stats.path("mostRecentQuarter"));
        // A retrieval date is not a fiscal reporting period.
        out.put("as_of_date", asOf);
        out.put("financial_currency", financialCurrency.toUpperCase(Locale.ROOT));
        out.put("ttm_revenue_cr", totalRevenue == null ? null : r2(totalRevenue / 1e7));
        out.put("revenue_yoy_pct", revenueGrowth);
        out.put("roe_pct", roe);
        out.put("opm_pct", opm);
        out.put("debt_to_equity", debtToEquity(financials, stats, inrAmounts));
        out.put("promoter_holding_pct", pctInRange(number(stats.path("heldPercentInsiders")), 0, 1));
        Double dividend = pctInRange(number(summary.path("dividendYield")), 0, 0.25);
        if (dividend == null) dividend = pctInRange(number(summary.path("trailingAnnualDividendYield")), 0, 0.25);
        out.put("dividend_yield_pct", dividend);
        Double pe = firstNumber(summary.path("trailingPE"), stats.path("trailingPE"), financials.path("trailingPE"));
        out.put("pe", pe);
        out.put("trailing_pe", pe);
        out.put("forward_pe", firstNumber(summary.path("forwardPE"), stats.path("forwardPE"), financials.path("forwardPE")));
        out.put("ebitda_margin_pct", ratioPct(financials.path("ebitdaMargins")));
        out.put("pb", firstNumber(stats.path("priceToBook"), summary.path("priceToBook")));
        out.put("bookValue", number(stats.path("bookValue")));
        out.put("peg", firstNumber(stats.path("pegRatio"), summary.path("pegRatio")));
        out.put("ev_ebitda", inrAmounts
                ? firstNumber(stats.path("enterpriseToEbitda"), financials.path("enterpriseToEbitda"))
                : null);
        out.put("eps_ttm", number(stats.path("trailingEps")));
        out.put("roa_pct", ratioPct(financials.path("returnOnAssets")));
        out.put("current_ratio", number(financials.path("currentRatio")));
        out.put("quick_ratio", number(financials.path("quickRatio")));
        out.put("operating_cashflow", inrAmounts ? crore(number(financials.path("operatingCashflow"))) : null);
        out.put("free_cashflow", inrAmounts ? crore(number(financials.path("freeCashflow"))) : null);
        out.put("earnings_yoy_pct", ratioPct(financials.path("earningsGrowth")));
        out.put("profit_margin_pct", ratioPct(financials.path("profitMargins")));
        String sectorName = sector == null ? "" : sector;
        out.put("isFinancial", sectorName.toLowerCase(Locale.ROOT).matches(".*(bank|nbfc|insurance|finance|amc|financial).*"));
        mapStatementFields(first, out);
        mapAnnualGrowth(first, out);
        out.put("fundamentals_map_version", FUNDAMENTALS_MAP_VERSION);
        out.put("source", "YAHOO_LIVE_FUNDAMENTALS");
        // A sparse snapshot can still contain useful multiples, dividend yield or
        // dated statements. Reject only an identity-only / entirely empty response.
        if (!hasFundamentalData(out)) throw new IllegalStateException("Yahoo fundamentals empty");
        return out;
    }

    private static final Map<String, String> ANNUAL_GROWTH_TYPES = Map.of(
            "annualTotalRevenue", "revenue", "annualNetIncome", "profit",
            "annualDilutedEPS", "eps", "annualOperatingIncome", "operating_income",
            "annualOperatingCashFlow", "cfo", "annualFreeCashFlow", "fcf",
            "annualStockholdersEquity", "equity", "annualTotalDebt", "debt",
            "annualInterestExpense", "interest_expense");

    @SuppressWarnings("unchecked")
    static void mapAnnualTimeSeries(JsonNode root, Map<String, Object> out) {
        JsonNode results = root.path("timeseries").path("result");
        if (!results.isArray()) return;
        Map<String, Object> evidence = out.get("metricEvidence") instanceof Map<?, ?> existing
                ? new LinkedHashMap<>((Map<String, Object>) existing) : new LinkedHashMap<>();
        var annualValues = new LinkedHashMap<String,java.util.TreeMap<LocalDate,Double>>();
        var annualCurrencies = new LinkedHashMap<String,String>();
        for (JsonNode series : results) {
            if (out.get("symbol") instanceof String requested && requested.endsWith(".BO")
                    && !requested.equals(series.path("meta").path("symbol").path(0).asText())) continue;
            String type = series.path("meta").path("type").path(0).asText();
            String metric = ANNUAL_GROWTH_TYPES.get(type);
            if (metric == null || !series.path(type).isArray()) continue;
            var dated = new java.util.TreeMap<LocalDate, Double>();
            String currency = null;
            boolean inconsistentCurrency = false;
            for (JsonNode item : series.path(type)) {
                if (!"12M".equals(item.path("periodType").asText())) continue;
                Double value = number(item.path("reportedValue"));
                String reportedCurrency = item.path("currencyCode").asText();
                if (value == null || reportedCurrency.isBlank()) continue;
                try {
                    LocalDate period = LocalDate.parse(item.path("asOfDate").asText());
                    if (period.isAfter(LocalDate.now(ZoneOffset.UTC))) continue;
                    if (currency != null && !currency.equals(reportedCurrency)) inconsistentCurrency = true;
                    currency = reportedCurrency;
                    dated.put(period, value);
                } catch (RuntimeException ignored) { /* malformed fiscal date */ }
            }
            if (!inconsistentCurrency) {
                if (!Set.of("debt","interest_expense").contains(metric))
                    calculateAnnualGrowth(out, evidence, dated, metric, type);
                if (!dated.isEmpty() && !annualValues.containsKey(metric)) {
                    annualValues.put(metric, dated);
                    annualCurrencies.put(metric, currency);
                }
            }
        }
        annualMargin(out,evidence,annualValues,annualCurrencies,"profit","annual_profit_margin_pct");
        annualMargin(out,evidence,annualValues,annualCurrencies,"operating_income","annual_operating_margin_pct");
        var income = annualValues.get("profit");
        var equity = annualValues.get("equity");
        if (income != null && equity != null && annualCurrencies.get("profit").equals(annualCurrencies.get("equity"))) {
            var end = income.lastKey();
            Double current = equity.get(end), previous = equity.get(end.minusYears(1));
            if (current != null && previous != null && current > 0 && previous > 0)
                annualRatio(out,evidence,"annual_roe_pct",end,100*income.get(end)/((current+previous)/2),
                        "Annual net income / average opening and closing shareholders' equity × 100");
        }
        annualRiskRatio(out,evidence,annualValues,annualCurrencies,"debt","equity","annual_debt_to_equity",true,
                "Year-end total debt / shareholders' equity");
        annualRiskRatio(out,evidence,annualValues,annualCurrencies,"operating_income","interest_expense","annual_interest_coverage",false,
                "Annual operating income / interest expense");
        if (!evidence.isEmpty()) out.put("metricEvidence", evidence);
    }

    private static void annualRiskRatio(Map<String,Object> out, Map<String,Object> evidence,
                                        Map<String,java.util.TreeMap<LocalDate,Double>> values, Map<String,String> currencies,
                                        String numerator,String denominator,String key,boolean nonnegativeNumerator,String calculation) {
        var amount=values.get(numerator);
        var base=values.get(denominator);
        if (amount==null || base==null || !currencies.get(numerator).equals(currencies.get(denominator))) return;
        var end=amount.lastKey();
        // Don't pair latest values from different fiscal years or infer zero from an absent item.
        if (!end.equals(base.lastKey())) return;
        double n=amount.get(end), d=base.get(end);
        if (d>0 && (!nonnegativeNumerator || n>=0))
            annualRatio(out,evidence,key,end,n/d,calculation);
    }

    private static void annualMargin(Map<String,Object> out, Map<String,Object> evidence,
                                     Map<String,java.util.TreeMap<LocalDate,Double>> values, Map<String,String> currencies,
                                     String numerator, String key) {
        var amount=values.get(numerator);
        var revenue=values.get("revenue");
        if (amount==null || revenue==null || !currencies.get(numerator).equals(currencies.get("revenue"))) return;
        var end=amount.lastKey();
        Double base=revenue.get(end);
        if (base!=null && base>0)
            annualRatio(out,evidence,key,end,100*amount.get(end)/base,"Annual "+numerator+" / annual revenue × 100");
    }

    private static void annualRatio(Map<String,Object> out,Map<String,Object> evidence,String key,
                                    LocalDate end,double value,String calculation) {
        if (!Double.isFinite(value)) return;
        out.put(key,r2(value));
        evidence.put(key,Map.of("period",end.toString(),"source","YAHOO_LIVE_FUNDAMENTALS",
                "basis","annual_statement","calculation",calculation,"retrievedAt",Instant.now().toString()));
    }

    /** Growth is calculated only from dated annual statements, never price returns
     * or a trailing-quarter figure. Each field preserves its own comparison period. */
    private static void mapAnnualGrowth(JsonNode first, Map<String, Object> out) {
        JsonNode income = first.path("incomeStatementHistory").path("incomeStatementHistory");
        JsonNode cash = first.path("cashflowStatementHistory").path("cashflowStatements");
        JsonNode balance = first.path("balanceSheetHistory").path("balanceSheetStatements");
        Map<String, Object> evidence = new LinkedHashMap<>();
        annualGrowth(out, evidence, income, "revenue", "totalRevenue");
        annualGrowth(out, evidence, income, "profit", "netIncome");
        annualGrowth(out, evidence, income, "eps", "dilutedEPS");
        annualGrowth(out, evidence, income, "operating_income", "operatingIncome");
        annualGrowth(out, evidence, cash, "cfo", "totalCashFromOperatingActivities");
        annualGrowth(out, evidence, cash, "fcf", "freeCashFlow");
        annualGrowth(out, evidence, balance, "equity", "totalStockholderEquity");
        if (!evidence.isEmpty()) out.put("metricEvidence", evidence);
    }

    private static void annualGrowth(Map<String, Object> out, Map<String, Object> evidence,
                                     JsonNode statements, String metric, String field) {
        if (!statements.isArray()) return;
        var dated = new java.util.TreeMap<LocalDate, Double>();
        for (JsonNode statement : statements) {
            String period = epochDate(statement.path("endDate"));
            Double value = number(statement.path(field));
            if ("freeCashFlow".equals(field) && value == null) {
                Double operating = number(statement.path("totalCashFromOperatingActivities"));
                Double capex = number(statement.path("capitalExpenditures"));
                if (operating != null && capex != null) value = operating - Math.abs(capex);
            }
            if (period == null || value == null) continue;
            LocalDate end = LocalDate.parse(period);
            if (end.isAfter(LocalDate.now(ZoneOffset.UTC))) continue;
            dated.put(end, value);
        }
        calculateAnnualGrowth(out, evidence, dated, metric, field);
    }

    private static void calculateAnnualGrowth(Map<String, Object> out, Map<String, Object> evidence,
                                              java.util.TreeMap<LocalDate, Double> dated, String metric, String field) {
        if (dated.isEmpty()) return;
        LocalDate end = dated.lastKey();
        double current = dated.get(end);
        for (int years : List.of(1, 3, 5)) {
            LocalDate start = end.minusYears(years);
            // Same fiscal year-end, not simply the Nth item of an unordered array.
            Double base = dated.get(start);
            if (base == null || base <= 0 || (years > 1 && current < 0)) continue;
            double cagr = (Math.pow(current / base, 1.0 / years) - 1) * 100;
            if (!Double.isFinite(cagr)) continue;
            String key = "growth_" + metric + "_" + years + "y_pct";
            if (evidence.get(key) instanceof Map<?, ?> existing
                    && String.valueOf(existing.get("period")).compareTo(end.toString()) > 0) continue;
            out.put(key, r2(cagr));
            evidence.put(key, Map.of("period", end.toString(), "comparisonPeriod", start.toString(),
                    "source", "YAHOO_LIVE_FUNDAMENTALS", "calculation",
                    "Annual " + field + ": (" + current + " / " + base + ")^(1/" + years + ") - 1",
                    "basis", "annual_statement"));
        }
    }

    private static void mapStatementFields(JsonNode first, Map<String, Object> out) {
        JsonNode incomes = first.path("incomeStatementHistory").path("incomeStatementHistory");
        JsonNode balances = first.path("balanceSheetHistory").path("balanceSheetStatements");
        JsonNode cashflows = first.path("cashflowStatementHistory").path("cashflowStatements");
        JsonNode latestIncome = statementAt(incomes, 0);
        JsonNode priorIncome = statementAt(incomes, 1);
        JsonNode latestBalance = statementAt(balances, 0);
        JsonNode priorBalance = statementAt(balances, 1);
        JsonNode latestCash = statementAt(cashflows, 0);

        Double ebit = firstNumber(latestIncome.path("ebit"), latestIncome.path("operatingIncome"));
        if (ebit != null && ebit == 0) ebit = number(latestIncome.path("operatingIncome"));
        if (ebit != null && ebit == 0) ebit = null;
        Double interest = abs(number(latestIncome.path("interestExpense")));
        if (ebit != null && interest != null && interest != 0) {
            out.put("interest_coverage", r2(ebit / interest));
        }
        Double netIncome = number(latestIncome.path("netIncome"));
        Double pbt = number(latestIncome.path("incomeBeforeTax"));
        Double otherIncome = number(latestIncome.path("totalOtherIncomeExpenseNet"));
        if (otherIncome == null) otherIncome = number(latestIncome.path("otherIncome"));
        if (netIncome != null) out.put("net_income", crore(netIncome));
        if (pbt != null && pbt != 0) out.put("profit_before_tax", crore(pbt));
        if (otherIncome != null && otherIncome != 0) out.put("other_income", crore(otherIncome));

        Double cfo = number(latestCash.path("totalCashFromOperatingActivities"));
        if (cfo != null && netIncome != null && netIncome != 0) {
            out.put("cfo_to_pat", r2(cfo / netIncome));
        }
        if (cfo != null) out.put("operating_cashflow", crore(cfo));

        Double days = workingCapitalDays(latestBalance, latestIncome);
        Double priorDays = workingCapitalDays(priorBalance, priorIncome);
        if (days != null) out.put("working_capital_days", days);
        if (priorDays != null) out.put("working_capital_days_prior", priorDays);

        int lossYears = 0;
        int seen = 0;
        if (incomes.isArray()) {
            for (JsonNode stmt : incomes) {
                Double income = number(stmt.path("netIncome"));
                if (income == null) continue;
                seen += 1;
                if (income < 0) lossYears += 1;
                if (seen >= 5) break;
            }
        }
        if (seen > 0) out.put("loss_years_5y", lossYears);

        Double equity = firstNumber(latestBalance.path("totalStockholderEquity"), latestBalance.path("stockholdersEquity"));
        if (equity != null) out.put("net_worth", crore(equity));
        Double contingent = firstNumber(
                latestBalance.path("contingentLiabilities"),
                latestIncome.path("contingentLiabilities"));
        if (contingent != null) out.put("contingent_liabilities", crore(contingent));
    }

    private static Double workingCapitalDays(JsonNode balance, JsonNode income) {
        if (balance == null || income == null) return null;
        Double revenue = number(income.path("totalRevenue"));
        if (revenue == null || revenue == 0) return null;
        Double receivables = firstNumber(balance.path("netReceivables"), balance.path("accountsReceivable"));
        Double inventory = number(balance.path("inventory"));
        Double payables = firstNumber(balance.path("accountsPayable"), balance.path("payables"));
        if (receivables == null && inventory == null && payables == null) return null;
        double days = 0;
        if (receivables != null) days += receivables / revenue * 365.0;
        if (inventory != null) days += inventory / revenue * 365.0;
        if (payables != null) days -= payables / revenue * 365.0;
        return r2(days);
    }

    private static JsonNode statementAt(JsonNode array, int index) {
        if (array == null || !array.isArray() || array.size() <= index) {
            return com.fasterxml.jackson.databind.node.MissingNode.getInstance();
        }
        return array.get(index);
    }

    private static Double firstNumber(JsonNode... nodes) {
        for (JsonNode node : nodes) {
            Double value = number(node);
            if (value != null) return value;
        }
        return null;
    }

    private static Double abs(Double value) {
        return value == null ? null : Math.abs(value);
    }

    private static Double debtToEquity(JsonNode financials, JsonNode stats, boolean inrAmounts) {
        Double totalDebt = number(financials.path("totalDebt"));
        Double bookValue = number(stats.path("bookValue"));
        Double shares = number(stats.path("sharesOutstanding"));
        if (totalDebt != null && totalDebt == 0) {
            return 0.0;
        }
        if (inrAmounts && totalDebt != null && totalDebt > 0 && bookValue != null && bookValue > 0
                && shares != null && shares > 0) {
            double ratioValue = totalDebt / (bookValue * shares);
            return ratioValue >= 0 && ratioValue <= 25 ? r2(ratioValue) : null;
        }
        Double raw = number(financials.path("debtToEquity"));
        if (raw == null) raw = number(stats.path("debtToEquity"));
        if (raw == null || raw < 0) return null;
        double ratioValue = raw > 5 ? raw / 100.0 : raw;
        return ratioValue <= 25 ? r2(ratioValue) : null;
    }

    private static Double crore(Double rupees) {
        return rupees == null ? null : r2(rupees / 1e7);
    }

    private static Double ratioPct(JsonNode node) {
        return pctInRange(number(node), -2, 6);
    }

    private static Double pctInRange(Double ratioValue, double min, double max) {
        if (ratioValue == null || ratioValue < min || ratioValue > max) return null;
        return r2(ratioValue * 100.0);
    }

    private static Double r2(double value) {
        return Math.round(value * 100.0) / 100.0;
    }

    private Map<String, Object> savedQuote(String symbol, String bare) {
        Optional<Map<String, Object>> row = responses.recall(WebResponseStore.quote(bare), QUOTE);
        if (row.isEmpty() || row.get().isEmpty()) return null;
        Map<String, Object> copy = new LinkedHashMap<>(row.get());
        copy.put("fromCache", true);
        quotes.put(symbol, new CachedQuote(Instant.now().plus(SAVED_TTL), copy));
        return copy;
    }

    Map<String, Object> mapQuote(JsonNode root) {
        JsonNode result = root.path("quoteSummary").path("result");
        if (!result.isArray() || result.isEmpty()) {
            throw new IllegalStateException("Yahoo quote empty");
        }
        JsonNode summary = result.get(0).path("summaryDetail");
        Map<String, Object> quote = new LinkedHashMap<>();
        quote.put("dividendYield", ratio(summary.path("trailingAnnualDividendYield")));
        quote.put("dividendPerShare", cashAmount(summary.path("trailingAnnualDividendRate")));
        quote.put("exDividendDate", epochDate(summary.path("exDividendDate")));
        quote.put("lastDividendDate", null);
        quote.put("lastDividendAmount", null);
        return quote;
    }

    /**
     * Trailing yield from dividends paid in the last year divided by the latest price.
     * Chart history has no future ex-date, so that field stays empty.
     */
    Map<String, Object> mapDividends(JsonNode root, Instant now) {
        JsonNode result = root.path("chart").path("result");
        if (!result.isArray() || result.isEmpty()) {
            throw new IllegalStateException("Yahoo chart empty");
        }
        JsonNode first = result.get(0);
        Double price = number(first.path("meta").path("regularMarketPrice"));
        long through = now.getEpochSecond();
        long cutoff = now.minus(Duration.ofDays(365)).getEpochSecond();
        double paid = 0;
        JsonNode dividends = first.path("events").path("dividends");
        String lastDate = null;
        Double lastAmount = null;
        long lastWhen = Long.MIN_VALUE;
        if (dividends.isObject()) {
            var fields = dividends.fields();
            while (fields.hasNext()) {
                JsonNode div = fields.next().getValue();
                long when = div.path("date").asLong(0);
                Double amount = number(div.path("amount"));
                if (amount == null || amount <= 0 || when <= 0 || when > through) continue;
                if (when >= lastWhen) {
                    lastWhen = when;
                    lastAmount = amount;
                    lastDate = Instant.ofEpochSecond(when).atZone(ZoneOffset.UTC).toLocalDate().toString();
                }
                if (when >= cutoff) paid += amount;
            }
        }
        Double yield = price != null && price > 0 && paid > 0 ? paid / price : null;
        if (yield != null && (yield < 0 || yield > 1)) yield = null;
        Map<String, Object> quote = new LinkedHashMap<>();
        quote.put("dividendYield", yield);
        quote.put("dividendPerShare", paid > 0 ? paid : null);
        quote.put("exDividendDate", null);
        quote.put("lastDividendDate", lastDate);
        quote.put("lastDividendAmount", lastAmount);
        quote.put("name", companyName(first.path("meta")));
        return quote;
    }

    /** Uncached, venue-qualified web quote. Never read stored candles or swap exchanges. */
    public record CurrentQuote(double price, Instant tradedAt, String providerSymbol) {}

    public CurrentQuote currentQuote(String qualifiedSymbol) {
        if (qualifiedSymbol == null || !qualifiedSymbol.matches("[A-Za-z0-9=&^-]{1,29}\\.(NS|BO)")) return null;
        try {
            String encoded = URLEncoder.encode(qualifiedSymbol, StandardCharsets.UTF_8);
            return currentQuoteFromChart(getJson(URI.create(
                    "https://query1.finance.yahoo.com/v8/finance/chart/" + encoded
                            + "?interval=1m&range=1d")), qualifiedSymbol);
        } catch (RuntimeException ex) {
            return null;
        }
    }

    static CurrentQuote currentQuoteFromChart(JsonNode root, String expectedSymbol) {
        JsonNode result = root.path("chart").path("result");
        if (!result.isArray() || result.isEmpty()) return null;
        JsonNode meta = result.get(0).path("meta");
        if (!expectedSymbol.equalsIgnoreCase(meta.path("symbol").asText())
                || !"INR".equals(meta.path("currency").asText())) return null;
        Double price = number(meta.path("regularMarketPrice"));
        Double epoch = number(meta.path("regularMarketTime"));
        if (price == null || price <= 0 || epoch == null || epoch <= 0) return null;
        try {
            return new CurrentQuote(price, Instant.ofEpochSecond(epoch.longValue()), expectedSymbol);
        } catch (RuntimeException ex) {
            return null;
        }
    }

    /** Latest traded price from the chart we already proxy. */
    public record ListedQuote(double price, String asOf, String name) {}

    public ListedQuote listedQuote(String rawSymbol) {
        String symbol = normalizeSymbol(rawSymbol);
        ListedQuote quote = readListed(symbol);
        if (quote != null) return quote;
        String other = alternateListing(symbol);
        if (other == null) return null;
        return readListed(other);
    }

    static ListedQuote listedQuoteFromChart(JsonNode root) {
        JsonNode result = root.path("chart").path("result");
        if (!result.isArray() || result.isEmpty()) return null;
        JsonNode meta = result.get(0).path("meta");
        Double price = number(meta.path("regularMarketPrice"));
        if (price == null || price <= 0) return null;
        String name = text(meta.path("longName"));
        if (name == null) name = text(meta.path("shortName"));
        return new ListedQuote(price, epochDate(meta.path("regularMarketTime")), name);
    }

    private ListedQuote readListed(String symbol) {
        try {
            String encoded = URLEncoder.encode(symbol, StandardCharsets.UTF_8);
            JsonNode chart = getJson(URI.create(
                    "https://query1.finance.yahoo.com/v8/finance/chart/"
                            + encoded
                            + "?interval=1d&range=5d"));
            return listedQuoteFromChart(chart);
        } catch (RuntimeException ex) {
            return null;
        }
    }

    private static String companyName(JsonNode meta) {
        String name = text(meta.path("longName"));
        if (name == null) name = text(meta.path("shortName"));
        return name;
    }

    private static String text(JsonNode node) {
        if (node == null || node.isMissingNode() || node.isNull()) return null;
        String value = node.asText("").trim();
        return value.isEmpty() ? null : value;
    }

    /** NSE symbols with no Yahoo listing are often present on BSE, and the reverse. */
    static String alternateListing(String symbol) {
        if (symbol == null) return null;
        if (symbol.endsWith(".NS")) return symbol.substring(0, symbol.length() - 3) + ".BO";
        if (symbol.endsWith(".BO")) return symbol.substring(0, symbol.length() - 3) + ".NS";
        return null;
    }

    /** Keep a dividend we already have. Otherwise take the other listing when it has one. */
    static Map<String, Object> chooseQuote(Map<String, Object> primary, Map<String, Object> alternate) {
        if (hasDividend(primary)) return primary;
        if (hasDividend(alternate)) return alternate;
        if (primary != null) return primary;
        return alternate;
    }

    private static boolean hasDividend(Map<String, Object> quote) {
        if (quote == null) return false;
        if (quote.get("dividendYield") != null) return true;
        return hasDividendAmount(quote);
    }

    private static boolean hasDividendAmount(Map<String, Object> quote) {
        return quote != null && quote.get("dividendPerShare") instanceof Number;
    }

    private Map<String, Object> fetchQuote(String symbol) {
        Map<String, Object> primary = readListing(symbol);
        if (hasDividend(primary)) return primary;
        String other = alternateListing(symbol);
        Map<String, Object> alternate = other == null ? null : readListing(other);
        Map<String, Object> chosen = chooseQuote(primary, alternate);
        if (chosen != null) return chosen;
        throw new IllegalStateException("Yahoo quote empty");
    }

    private Map<String, Object> readListing(String symbol) {
        try {
            return tryQuote(symbol);
        } catch (IllegalStateException ignored) {
            return null;
        }
    }

    private Map<String, Object> tryQuote(String symbol) {
        String encoded = URLEncoder.encode(symbol, StandardCharsets.UTF_8);
        Map<String, Object> fromSummary = null;
        IllegalStateException summaryError = null;
        try {
            JsonNode summary = getJson(URI.create(
                    "https://query1.finance.yahoo.com/v10/finance/quoteSummary/"
                            + encoded
                            + "?modules=summaryDetail"));
            fromSummary = mapQuote(summary);
            if (hasDividendAmount(fromSummary)) return fromSummary;
        } catch (IllegalStateException ex) {
            summaryError = ex;
        }
        try {
            JsonNode chart = getJson(URI.create(
                    "https://query1.finance.yahoo.com/v8/finance/chart/"
                            + encoded
                            + "?interval=1d&range=1y&events=div"));
            Map<String, Object> fromChart = mapDividends(chart, Instant.now());
            if (hasDividend(fromChart)) {
                if (fromSummary != null && fromChart.get("exDividendDate") == null) {
                    fromChart.put("exDividendDate", fromSummary.get("exDividendDate"));
                }
                return fromChart;
            }
            if (fromSummary != null) {
                fromSummary.put("lastDividendDate", fromChart.get("lastDividendDate"));
                fromSummary.put("lastDividendAmount", fromChart.get("lastDividendAmount"));
                if (fromChart.get("name") != null) fromSummary.put("name", fromChart.get("name"));
                return fromSummary;
            }
            return fromChart;
        } catch (IllegalStateException ex) {
            if (fromSummary != null) return fromSummary;
            throw summaryError != null ? summaryError : ex;
        }
    }

    private JsonNode getJson(URI uri) {
        try {
            String body = remote.body(uri);
            if (body == null || body.isBlank() || body.length() > MAX_CHARS) {
                throw new IllegalStateException("Yahoo quote empty");
            }
            return mapper.readTree(body);
        } catch (IllegalStateException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IllegalStateException("Yahoo quote failed: " + ex.getMessage(), ex);
        }
    }

    /** Rupees of dividend per share. A yield ratio is not an amount. */
    private static Double cashAmount(JsonNode node) {
        Double value = number(node);
        if (value == null || value < 0 || value > 100_000) return null;
        return value;
    }

    private static Double ratio(JsonNode node) {
        Double value = number(node);
        if (value == null || value < 0 || value > 1) return null;
        return value;
    }

    private static String epochDate(JsonNode node) {
        Double epoch = number(node);
        if (epoch == null || epoch <= 0) return null;
        return Instant.ofEpochSecond(epoch.longValue()).atZone(ZoneOffset.UTC).toLocalDate().toString();
    }

    private static Double number(JsonNode node) {
        if (node == null || node.isMissingNode() || node.isNull()) return null;
        JsonNode raw = node.isObject() && node.has("raw") ? node.get("raw") : node;
        if (raw == null || raw.isNull() || !raw.isNumber()) return null;
        double value = raw.asDouble();
        return Double.isFinite(value) ? value : null;
    }

    String normalizeSymbol(String raw) {
        String symbol = raw == null ? "" : raw.trim();
        if (symbol.isEmpty()) {
            throw new IllegalArgumentException("Missing chart symbol.");
        }
        if (!SYMBOL.matcher(symbol).matches()) {
            throw new IllegalArgumentException("Invalid chart symbol.");
        }
        if (symbol.startsWith("^") || symbol.contains(".")) {
            return symbol;
        }
        return symbol.toUpperCase(Locale.ROOT) + ".NS";
    }

    private ChartRead savedBars(String symbol, int window, String cacheKey) {
        Optional<List<Map<String, Object>>> row = responses.recall(WebResponseStore.chart(symbol, window), BARS);
        if (row.isEmpty() || row.get().isEmpty()) return null;
        List<Map<String, Object>> bars = List.copyOf(row.get());
        cache.put(cacheKey, new Cached(Instant.now().plus(SAVED_TTL), bars, true));
        return new ChartRead(bars, true);
    }

    @FunctionalInterface
    interface RemoteGet {
        String body(URI uri);

        default Fetched fetch(URI uri, String cookie) {
            return new Fetched(body(uri), null);
        }
    }

    record Fetched(String body, String setCookie) {}

    private record CrumbSession(String cookie, String crumb) {}

    private volatile Instant providerRetryAt = Instant.EPOCH;

    public boolean isProviderCoolingDown() {
        return Instant.now().isBefore(providerRetryAt);
    }

    private Fetched httpBody(URI uri, String cookie) {
        try {
            if (isProviderCoolingDown()) {
                throw new IllegalStateException("Yahoo rate limit cooldown");
            }
            // The crumb endpoint answers text/plain and rejects "Accept: application/json" with 406.
            boolean plainText = "fc.yahoo.com".equals(uri.getHost()) || uri.getPath().contains("getcrumb");
            HttpRequest.Builder builder = HttpRequest.newBuilder(uri)
                    .timeout(Duration.ofSeconds(10))
                    .header("Accept", plainText ? "*/*" : "application/json")
                    .header("User-Agent", "Mozilla/5.0 (compatible; GyanwireAssess/1.0)")
                    .GET();
            if (cookie != null && !cookie.isBlank()) {
                builder.header("Cookie", cookie);
            }
            HttpResponse<String> response = http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
            // fc.yahoo.com answers 404 but still sets the cookie the crumb flow needs.
            boolean seedHost = "fc.yahoo.com".equals(uri.getHost());
            if (response.statusCode() == 429) {
                Instant now = Instant.now();
                providerRetryAt = response.headers().firstValue("Retry-After")
                        .map(value -> retryAfter(value, now)).orElseGet(() -> now.plusSeconds(60));
                throw new IllegalStateException("Yahoo chart HTTP 429");
            }
            if (!seedHost && (response.statusCode() < 200 || response.statusCode() >= 300)) {
                throw new IllegalStateException("Yahoo chart HTTP " + response.statusCode());
            }
            String setCookie = response.headers().firstValue("Set-Cookie").orElse(null);
            if (setCookie != null) {
                int cut = setCookie.indexOf(';');
                if (cut > 0) setCookie = setCookie.substring(0, cut);
            }
            return new Fetched(response.body(), setCookie);
        } catch (IllegalStateException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IllegalStateException("Yahoo chart failed: " + ex.getMessage(), ex);
        }
    }

    static Instant retryAfter(String value, Instant now) {
        try {
            return now.plusSeconds(Math.max(1, Math.min(3600, Long.parseLong(value.trim()))));
        } catch (NumberFormatException ignored) {
            try {
                Instant date = java.time.ZonedDateTime.parse(value,
                        java.time.format.DateTimeFormatter.RFC_1123_DATE_TIME).toInstant();
                return date.isAfter(now) ? date : now.plusSeconds(60);
            } catch (java.time.format.DateTimeParseException invalid) {
                return now.plusSeconds(60);
            }
        }
    }

    private List<Map<String, Object>> fetchBars(String symbol, int days) {
        String range = days > 1500 ? "10y" : days > 400 ? "5y" : days > 180 ? "2y" : "1y";
        String encoded = URLEncoder.encode(symbol, StandardCharsets.UTF_8);
        URI uri = URI.create(
                "https://query1.finance.yahoo.com/v8/finance/chart/"
                        + encoded
                        + "?interval=1d&range="
                        + range + "&events=splits");
        return fetchBarsAt(uri, symbol, days);
    }

    private List<Map<String,Object>> fetchBarsExplicit(String symbol, int days) {
        long end = Instant.now().getEpochSecond();
        long start = end - (long)days * 86400;
        String encoded = URLEncoder.encode(symbol, StandardCharsets.UTF_8);
        return fetchBarsAt(URI.create("https://query1.finance.yahoo.com/v8/finance/chart/" + encoded
                + "?interval=1d&period1=" + start + "&period2=" + end + "&events=splits"), symbol, days);
    }

    static boolean needsLongHistoryRepair(List<Map<String,Object>> bars, int days) {
        if (days < 365) return false;
        // Even companies listed less than ten years ago should return one year
        // when eligible. A genuine recent IPO may stay short after one attempt.
        return bars.size() < 200 || chartSpan(bars) < 350;
    }

    private static long chartSpan(List<Map<String,Object>> bars) {
        var start = chartDate(bars, true);
        var end = chartDate(bars, false);
        return start == null || end == null ? 0 : java.time.temporal.ChronoUnit.DAYS.between(start, end);
    }

    private static LocalDate chartDate(List<Map<String,Object>> bars, boolean first) {
        var dates=bars.stream().map(b -> {
            try { return LocalDate.parse(String.valueOf(b.get("date"))); }
            catch (RuntimeException ex) { return null; }
        }).filter(java.util.Objects::nonNull);
        return (first ? dates.min(LocalDate::compareTo) : dates.max(LocalDate::compareTo)).orElse(null);
    }

    static boolean preferChart(List<Map<String,Object>> candidate, List<Map<String,Object>> current) {
        var a=chartDate(candidate,false);
        var b=chartDate(current,false);
        if (a==null) return false;
        if (b==null) return true;
        // A few sessions' freshness must not erase years of real data.
        if (a.isBefore(b.minusDays(7))) return false;
        if (b.isBefore(a.minusDays(7))) return true;
        return candidate.size()>current.size() || candidate.size()==current.size() && a.isAfter(b);
    }

    private List<Map<String,Object>> fetchBarsAt(URI uri, String symbol, int days) {
        try {
            String body = remote.body(uri);
            if (body == null || body.isBlank() || body.length() > MAX_CHARS) {
                throw new IllegalStateException("Yahoo chart empty");
            }
            JsonNode root = mapper.readTree(body);
            JsonNode result = root.path("chart").path("result");
            if (!result.isArray() || result.isEmpty()) {
                throw new IllegalStateException("Yahoo chart empty");
            }
            JsonNode meta = result.get(0).path("meta");
            String actualSymbol = meta.path("symbol").asText("");
            if (!actualSymbol.isBlank() && !symbol.equalsIgnoreCase(actualSymbol))
                throw new IllegalStateException("Yahoo chart listing mismatch");
            List<Map<String, Object>> bars = mapBars(result.get(0));
            if (bars.isEmpty()) {
                throw new IllegalStateException("Yahoo chart had no bars");
            }
            if (bars.size() <= days) return bars;
            return bars.subList(bars.size() - days, bars.size());
        } catch (IllegalArgumentException | IllegalStateException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IllegalStateException("Yahoo chart failed: " + ex.getMessage(), ex);
        }
    }

    List<Map<String, Object>> mapBars(JsonNode result) {
        JsonNode timestamps = result.path("timestamp");
        JsonNode quote = result.path("indicators").path("quote");
        JsonNode adj = result.path("indicators").path("adjclose");
        JsonNode q0 = quote.isArray() && !quote.isEmpty() ? quote.get(0) : mapper.createObjectNode();
        JsonNode adj0 = adj.isArray() && !adj.isEmpty() ? adj.get(0).path("adjclose") : mapper.createArrayNode();
        List<Map<String, Object>> bars = new ArrayList<>();
        if (!timestamps.isArray()) return bars;
        var splits = new java.util.TreeMap<LocalDate, Double>();
        result.path("events").path("splits").elements().forEachRemaining(event -> {
            long epoch = event.path("date").asLong();
            double numerator = event.path("numerator").asDouble();
            double denominator = event.path("denominator").asDouble();
            if (epoch > 0 && numerator > 0 && denominator > 0) {
                LocalDate day = Instant.ofEpochSecond(epoch).atZone(ZoneOffset.UTC).toLocalDate();
                splits.merge(day, numerator / denominator, (left, right) -> left * right);
            }
        });
        for (int i = 0; i < timestamps.size(); i++) {
            JsonNode closeNode = adj0.isArray() && i < adj0.size() && !adj0.get(i).isNull()
                    ? adj0.get(i)
                    : q0.path("close").path(i);
            if (closeNode.isMissingNode() || closeNode.isNull()) continue;
            double close = closeNode.asDouble();
            if (!Double.isFinite(close)) continue;
            double splitClose = numberOr(q0.path("close").path(i), close);
            long epoch = timestamps.get(i).asLong();
            LocalDate day = Instant.ofEpochSecond(epoch).atZone(ZoneOffset.UTC).toLocalDate();
            // Yahoo's quoted series already incorporates splits. Reverse only later splits for historical execution prices.
            double rawFactor = 1;
            for (double factor : splits.tailMap(day, false).values()) rawFactor *= factor;
            Map<String, Object> bar = new LinkedHashMap<>();
            bar.put("date", day.toString());
            bar.put("open", numberOr(q0.path("open").path(i), splitClose) * rawFactor);
            bar.put("high", numberOr(q0.path("high").path(i), splitClose) * rawFactor);
            bar.put("low", numberOr(q0.path("low").path(i), splitClose) * rawFactor);
            bar.put("close", close);
            bar.put("rawClose", splitClose * rawFactor);
            bar.put("splitAdjustedClose", splitClose);
            bar.put("volume", numberOr(q0.path("volume").path(i), 0));
            bars.add(bar);
        }
        return bars;
    }

    private static double numberOr(JsonNode node, double fallback) {
        if (node == null || node.isMissingNode() || node.isNull()) return fallback;
        double value = node.asDouble();
        return Double.isFinite(value) ? value : fallback;
    }

    private record Cached(Instant until, List<Map<String, Object>> bars, boolean fromCache) {}

    private record CachedQuote(Instant until, Map<String, Object> body) {}

    private record CachedFundamentals(Instant until, Map<String, Object> body) {}
}
