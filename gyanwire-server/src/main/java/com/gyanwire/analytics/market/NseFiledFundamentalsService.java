package com.gyanwire.analytics.market;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.analytics.duckdb.DuckDbQueryGuard;
import com.gyanwire.cache.WebResponseStore;
import com.gyanwire.research.engine.UrlGuard;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.net.InetAddress;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeFormatterBuilder;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.function.Function;

/** Exchange-published IndAS financials; DB first, then public NSE filings, then stale DB.
 * Never use quote retrieval time as the financial publication date. */
@Service
public class NseFiledFundamentalsService {
    private static final Logger log = LoggerFactory.getLogger(NseFiledFundamentalsService.class);
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {};
    private static final DateTimeFormatter NSE_DATE = new DateTimeFormatterBuilder()
            .parseCaseInsensitive().appendPattern("dd-MMM-uuuu").toFormatter(Locale.ENGLISH);
    private static final Duration TTL = Duration.ofHours(24);
    private static final List<String> METRICS = List.of("revenue_yoy_pct", "opm_pct", "roe_pct", "reported_profit_yoy_pct", "diluted_eps_yoy_pct");
    private final WebResponseStore store;
    private final ObjectMapper mapper;
    private final Function<URI, String> fetch;
    private volatile Instant cooldownUntil = Instant.EPOCH;

    @org.springframework.beans.factory.annotation.Autowired
    public NseFiledFundamentalsService(WebResponseStore store, ObjectMapper mapper) {
        this(store, mapper, httpFetcher());
    }

    NseFiledFundamentalsService(WebResponseStore store, ObjectMapper mapper, Function<URI, String> fetch) {
        this.store = store;
        this.mapper = mapper;
        this.fetch = fetch;
    }

    private static String key(String symbol) { return "/api/analytics/nse-filed-fundamentals?v=2&symbol=" + symbol; }

    public Map<String, Object> saved(String rawSymbol, LocalDate asOf) {
        String symbol = DuckDbQueryGuard.requireSymbol(rawSymbol);
        return store.recall(key(symbol), MAP).filter(row -> valid(row, asOf))
                .or(() -> store.recall("/api/analytics/nse-filed-fundamentals?v=1&symbol=" + symbol, MAP).filter(row -> valid(row, asOf)))
                .orElse(null);
    }

    /** Selected issuer only: a legacy cached statement may lack recent EPS/profit. */
    boolean needsGrowthRefresh(String rawSymbol, LocalDate asOf) {
        String symbol = DuckDbQueryGuard.requireSymbol(rawSymbol);
        return store.recallFresh(key(symbol), MAP, TTL).filter(row -> valid(row, asOf)).isEmpty()
                && saved(symbol, asOf) != null;
    }

    public Map<String, Object> fundamentals(String rawSymbol, LocalDate asOf) {
        String symbol = DuckDbQueryGuard.requireSymbol(rawSymbol);
        var saved = saved(symbol, asOf);
        var fresh = store.recallFresh(key(symbol), MAP, TTL);
        if (fresh.filter(row -> valid(row, asOf)).isPresent()) return fresh.get();
        if (Instant.now().isBefore(cooldownUntil)) return saved;
        try {
            String encoded = URLEncoder.encode(symbol, StandardCharsets.UTF_8);
            URI listing = URI.create("https://www.nseindia.in/api/integrated-filing-results?index=equities&type=Integrated%20Filing-%20Financials&page=1&size=20&symbol=" + encoded);
            JsonNode entries = mapper.readTree(fetch.apply(listing)).path("data");
            if (!entries.isArray()) return saved;
            List<Filing> filings = new ArrayList<>();
            for (JsonNode entry : entries) {
                if (!symbol.equalsIgnoreCase(entry.path("symbol").asText())) continue;
                LocalDate period = date(entry.path("qe_Date").asText());
                LocalDate publication = date(entry.path("broadcast_Date").asText());
                LocalDate revision = date(entry.path("revised_Date").asText());
                if (revision != null && publication != null && revision.isAfter(publication)) publication = revision;
                String scope = entry.path("consolidated").asText();
                String url = entry.path("ixbrl").asText();
                if (period == null || publication == null || period.isAfter(publication) || publication.isAfter(asOf)
                        || !Set.of("Consolidated", "Standalone").contains(scope) || !archiveUrl(url)) continue;
                filings.add(new Filing(period, publication, scope, url));
            }
            Comparator<Filing> latest = Comparator.comparing(Filing::period).thenComparing(Filing::published);
            Filing current = filings.stream().filter(f -> f.scope().equals("Consolidated")).max(latest)
                    .orElseGet(() -> filings.stream().max(latest).orElse(null));
            if (current == null || current.period().isBefore(asOf.minusDays(200))) return saved;
            Statement now = readStatement(current, symbol);
            if (now == null) return saved;
            Filing prior = filings.stream().filter(f -> f.scope().equals(current.scope()) && f.period().equals(current.period().minusYears(1))).max(latest).orElse(null);
            LocalDate openingDate = now.fiscalStart() == null ? null : now.fiscalStart().minusDays(1);
            Filing opening = filings.stream().filter(f -> f.scope().equals(current.scope()) && f.period().equals(openingDate)).max(latest).orElse(null);
            Statement previous = optionalStatement(prior, symbol);
            Statement beginning = optionalStatement(opening, symbol);
            Map<String, Object> row = derive(current, now, prior, previous, opening, beginning);
            if (!valid(row, asOf)) return saved;
            store.remember(key(symbol), row);
            return row;
        } catch (Exception ex) {
            cooldownUntil = Instant.now().plus(Duration.ofMinutes(5));
            log.warn("NSE integrated financial filing unavailable for {}: {}", symbol, ex.getClass().getSimpleName());
            return saved;
        }
    }

    private static boolean valid(Map<String, Object> row, LocalDate asOf) {
        LocalDate period = row == null ? null : date(String.valueOf(row.get("as_of_date")));
        LocalDate published = row == null ? null : date(String.valueOf(row.get("published_at")));
        return period != null && published != null && !period.isAfter(published) && !published.isAfter(asOf)
                && !period.isBefore(asOf.minusDays(200)) && METRICS.stream().anyMatch(k -> row.get(k) instanceof Number);
    }

    static Map<String, Object> derive(Filing current, Statement now, Filing prior, Statement previous, Filing opening, Statement beginning) {
        Map<String, Object> row = new LinkedHashMap<>();
        Map<String, Object> evidence = new LinkedHashMap<>();
        row.put("source", "NSE Integrated Financial Filing (" + current.scope() + ")");
        row.put("as_of_date", current.period().toString());
        row.put("published_at", current.published().toString());
        if (now.revenue() != null && now.revenue() > 0) {
            if (previous != null && previous.revenue() != null && previous.revenue() > 0
                    && now.unit() == previous.unit() && prior != null) {
                add(row, evidence, "revenue_yoy_pct", (now.revenue()/previous.revenue()-1)*100, current, prior);
            }
            if (now.expenses() != null && now.financeCost() != null) {
                add(row, evidence, "opm_pct", (now.revenue() - now.expenses() + now.financeCost())/now.revenue()*100, current, null);
            }
        }
        // Compare the exact same quarterly line items, not year-to-date profit or
        // basic EPS. The prior filing's publication and comparison URL are retained.
        if (prior != null && previous != null && prior.scope().equals(current.scope())
                && prior.period().equals(current.period().minusYears(1))) {
            if (now.quarterProfit()!=null && previous.quarterProfit()!=null && previous.quarterProfit()>0
                    && now.unit()==previous.unit())
                add(row,evidence,"reported_profit_yoy_pct",(now.quarterProfit()/previous.quarterProfit()-1)*100,current,prior);
            if (now.dilutedEps()!=null && previous.dilutedEps()!=null && previous.dilutedEps()>0)
                add(row,evidence,"diluted_eps_yoy_pct",(now.dilutedEps()/previous.dilutedEps()-1)*100,current,prior);
        }
        if (now.equity() != null && now.equity() > 0 && beginning != null && beginning.equity() != null
                && beginning.equity() > 0 && now.unit() == beginning.unit() && now.ytdProfit() != null && now.fiscalStart() != null) {
            long months = ChronoUnit.MONTHS.between(now.fiscalStart(), current.period().plusDays(1));
            if (months >= 3 && months <= 12 && opening != null) {
                add(row, evidence, "roe_pct", now.ytdProfit() * 12 / months / ((now.equity()+beginning.equity())/2)*100, current, opening);
            }
        }
        row.put("metricEvidence", evidence);
        return row;
    }

    private static void add(Map<String, Object> row, Map<String, Object> evidence, String key, double value, Filing current, Filing secondary) {
        if (!Double.isFinite(value)) return;
        row.put(key, Math.round(value * 100.0)/100.0);
        Map<String, Object> field = new LinkedHashMap<>();
        field.put("period", current.period().toString());
        LocalDate publication = secondary != null && secondary.published().isAfter(current.published()) ? secondary.published() : current.published();
        field.put("publishedAt", publication.toString());
        field.put("source", row.get("source"));
        field.put("sourceUrl", current.url());
        if (secondary != null) field.put("comparisonSourceUrl", secondary.url());
        field.put("calculation", switch (key) {
            case "revenue_yoy_pct" -> "Quarterly operating revenue vs same quarter last year";
            case "opm_pct" -> "(Operating revenue - total expenses + finance cost) / operating revenue";
            case "reported_profit_yoy_pct" -> "Reported total quarterly profit vs same quarter last year";
            case "diluted_eps_yoy_pct" -> "Reported quarterly diluted EPS vs same quarter last year";
            default -> "Annualized fiscal-year-to-date total profit / average opening and closing total equity";
        });
        evidence.put(key, field);
    }

    private Statement optionalStatement(Filing filing, String symbol) {
        if (filing == null) return null;
        try { return readStatement(filing, symbol); } catch (RuntimeException ex) { return null; }
    }

    private Statement readStatement(Filing filing, String symbol) {
        return parseStatement(fetch.apply(URI.create(filing.url())), filing, symbol);
    }

    static Statement parseStatement(String html, Filing filing, String symbol) {
        if (html == null || html.isBlank()) return null;
        Document doc = Jsoup.parse(html);
        if (!symbol.equalsIgnoreCase(cell(doc, "NSE Symbol", 0))
                || !filing.scope().equalsIgnoreCase(cell(doc, "Nature of report standalone or consolidated", 0))
                || !filing.period().equals(date(cell(doc, "Date of end of reporting period", 0)))) return null;
        if (!"INR".equalsIgnoreCase(cell(doc, "Description of presentation currency", 0))) return null;
        String rounding = cell(doc, "Level of rounding used in financial results", 0).toLowerCase(Locale.ROOT);
        int unit = switch (rounding) { case "lakhs" -> 100000; case "crores" -> 10000000; case "rupees", "actual" -> 1; case "thousands" -> 1000; default -> 0; };
        if (unit == 0) return null;
        return new Statement(num(cell(doc, "Revenue from operations", 0)), num(cell(doc, "Total expenses", 0)),
                num(cell(doc, "Finance costs", 0)), num(cell(doc, "Total profit (loss) for period", 1)),
                num(cell(doc, "Total equity", 0)), date(cell(doc, "Date of start of financial year", 0)), unit,
                num(cell(doc, "Total profit (loss) for period", 0)),
                num(cell(doc, "Diluted earnings per share", 0)));
    }

    // Match a complete table-cell label, not a substring or table header.
    private static String cell(Document doc, String label, int offset) {
        for (Element tr : doc.select("tr")) {
            var cells = tr.children().stream().filter(el -> el.tagName().equals("td") || el.tagName().equals("th")).toList();
            for (int i = 0; i < cells.size(); i++) {
                Element c = cells.get(i);
                if (c.text().trim().equalsIgnoreCase(label) && i+1+offset < cells.size())
                    return cells.get(i+1+offset).text().trim();
            }
        }
        return "";
    }

    private static Double num(String text) {
        if (text == null || text.isBlank()) return null;
        try {
            String normalized = text.replace(",", "").trim();
            if (normalized.startsWith("(") && normalized.endsWith(")")) normalized = "-" + normalized.substring(1, normalized.length()-1);
            double value = Double.parseDouble(normalized);
            return Double.isFinite(value) ? value : null;
        } catch (NumberFormatException ex) { return null; }
    }

    private static LocalDate date(String raw) {
        if (raw == null || raw.length() < 10) return null;
        for (DateTimeFormatter format : List.of(DateTimeFormatter.ISO_LOCAL_DATE, NSE_DATE, DateTimeFormatter.ofPattern("dd-MM-uuuu"))) {
            try { return LocalDate.parse(raw.substring(0, format == NSE_DATE ? Math.min(11, raw.length()) : 10), format); }
            catch (RuntimeException ignored) { }
        }
        return null;
    }

    private static boolean archiveUrl(String value) {
        try {
            URI uri = URI.create(value);
            return "https".equals(uri.getScheme()) && Set.of("nsearchives.nseindia.com", "nsearchives.nseindia.in").contains(uri.getHost())
                    && uri.getPort() == -1 && uri.getUserInfo() == null && uri.getPath().startsWith("/corporate/ixbrl/");
        } catch (RuntimeException ex) { return false; }
    }

    private static Function<URI, String> httpFetcher() {
        HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).followRedirects(HttpClient.Redirect.NEVER).build();
        return uri -> {
            try {
                if (!("https".equals(uri.getScheme()) && ("www.nseindia.in".equals(uri.getHost()) || archiveUrl(uri.toString())))) throw new IllegalArgumentException("Unexpected NSE URL");
                UrlGuard.check(uri, InetAddress::getAllByName);
                var request = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(6))
                        .header("User-Agent", "GyanwireResearch/1.0").header("Accept", "application/json,text/html")
                        .header("Referer", "https://www.nseindia.in/companies-listing/corporate-integrated-filing").GET().build();
                var response = http.send(request, HttpResponse.BodyHandlers.ofString());
                if (response.statusCode() != 200 || response.body().length() > 2_000_000) throw new IllegalStateException("NSE response unavailable");
                return response.body();
            } catch (InterruptedException ex) { Thread.currentThread().interrupt(); throw new IllegalStateException(ex); }
            catch (Exception ex) { throw new IllegalStateException(ex); }
        };
    }

    record Filing(LocalDate period, LocalDate published, String scope, String url) {}
    record Statement(Double revenue, Double expenses, Double financeCost, Double ytdProfit, Double equity,
                     LocalDate fiscalStart, int unit, Double quarterProfit, Double dilutedEps) {
        Statement(Double revenue, Double expenses, Double financeCost, Double ytdProfit, Double equity, LocalDate fiscalStart, int unit) {
            this(revenue,expenses,financeCost,ytdProfit,equity,fiscalStart,unit,null,null);
        }
    }
}
