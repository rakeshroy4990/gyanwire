package com.gyanwire.stocks;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.cache.WebResponseStore;
import com.gyanwire.tickertape.BriefJsonClient;
import org.springframework.stereotype.Service;

import java.net.URLEncoder;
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
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/**
 * Fundamentals fetch + map only (Tickertape). No scoring.
 */
@Service
public class FundamentalsService {

    private static final Pattern SYMBOL = Pattern.compile("^[A-Za-z0-9&-]{1,20}$");
    private static final Duration CACHE_TTL = Duration.ofHours(12);
    private static final Duration SAVED_TTL = Duration.ofMinutes(1);
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {};

    private final BriefJsonClient pages;
    private final ObjectMapper mapper;
    private final WebResponseStore responses;
    private final ConcurrentHashMap<String, Cached> cache = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Cached> statementCache = new ConcurrentHashMap<>();

    public FundamentalsService(BriefJsonClient pages, ObjectMapper mapper, WebResponseStore responses) {
        this.pages = pages;
        this.mapper = mapper;
        this.responses = responses;
    }

    public Map<String, Object> fundamentals(String rawSymbol) {
        String symbol = rawSymbol == null ? "" : rawSymbol.trim().toUpperCase(Locale.ROOT);
        if (symbol.endsWith(".NS") || symbol.endsWith(".BO")) {
            symbol = symbol.substring(0, symbol.length() - 3);
        }
        if (!SYMBOL.matcher(symbol).matches()) {
            throw new IllegalArgumentException("Enter a ticker such as INFY or HDFCBANK.");
        }
        Cached hit = cache.get(symbol);
        if (hit != null && hit.until().isAfter(Instant.now())) {
            return hit.row();
        }
        try {
            Map<String, Object> row = fetch(symbol);
            cache.put(symbol, new Cached(Instant.now().plus(CACHE_TTL), row));
            responses.remember(WebResponseStore.fundamentals(symbol), row);
            return row;
        } catch (RuntimeException ex) {
            Map<String, Object> saved = saved(symbol);
            if (saved != null) return saved;
            throw ex;
        }
    }

    void clearMemoryForTest() {
        cache.clear();
        statementCache.clear();
    }

    public Map<String, Object> statementFields(String rawSymbol) {
        String symbol = rawSymbol == null ? "" : rawSymbol.trim().toUpperCase(Locale.ROOT);
        if (symbol.endsWith(".NS") || symbol.endsWith(".BO")) {
            symbol = symbol.substring(0, symbol.length() - 3);
        }
        if (!SYMBOL.matcher(symbol).matches()) {
            throw new IllegalArgumentException("Enter a ticker such as INFY or HDFCBANK.");
        }
        Cached hit = statementCache.get(symbol);
        if (hit != null && hit.until().isAfter(Instant.now())) {
            return hit.row();
        }
        try {
            Map<String, Object> row = fetchStatements(symbol);
            statementCache.put(symbol, new Cached(Instant.now().plus(CACHE_TTL), row));
            return row;
        } catch (RuntimeException ex) {
            return Map.of();
        }
    }

    private Map<String, Object> fetchStatements(String symbol) {
        String sid = resolveSid(symbol);
        if (sid == null || sid.isBlank()) {
            throw new IllegalStateException("No Tickertape sid for " + symbol);
        }
        List<JsonNode> incomes = annualRows(readJson(
                "https://api.tickertape.in/stocks/financials/income/" + encode(sid) + "/annual/normal"));
        List<JsonNode> balances = annualRows(readJson(
                "https://api.tickertape.in/stocks/financials/balancesheet/" + encode(sid) + "/annual/normal"));
        List<JsonNode> cashflows = annualRows(readJson(
                "https://api.tickertape.in/stocks/financials/cashflow/" + encode(sid) + "/annual/normal"));
        Map<String, Object> out = new LinkedHashMap<>();
        if (!incomes.isEmpty()) {
            JsonNode latest = incomes.get(incomes.size() - 1);
            putCrore(out, "other_income", number(latest.path("incToi")));
            putCrore(out, "profit_before_tax", number(latest.path("incPbt")));
            putCrore(out, "net_income", number(latest.path("incNinc")));
            Double ebit = number(latest.path("incEbi"));
            Double interest = number(latest.path("incPfc"));
            if (ebit != null && interest != null && interest != 0) {
                out.put("interest_coverage", Math.round((ebit / Math.abs(interest)) * 100.0) / 100.0);
            }
            int lossYears = 0;
            int seen = 0;
            for (int i = incomes.size() - 1; i >= 0 && seen < 5; i--) {
                Double income = number(incomes.get(i).path("incNinc"));
                if (income == null) continue;
                seen += 1;
                if (income < 0) lossYears += 1;
            }
            if (seen > 0) out.put("loss_years_5y", lossYears);
            JsonNode prior = incomes.size() > 1 ? incomes.get(incomes.size() - 2) : null;
            JsonNode latestBalance = balances.isEmpty() ? null : balances.get(balances.size() - 1);
            JsonNode priorBalance = balances.size() > 1 ? balances.get(balances.size() - 2) : null;
            Double days = workingCapitalDays(latestBalance, latest);
            Double priorDays = workingCapitalDays(priorBalance, prior);
            if (days != null) out.put("working_capital_days", days);
            if (priorDays != null) out.put("working_capital_days_prior", priorDays);
            if (latestBalance != null) putCrore(out, "net_worth", number(latestBalance.path("balTeq")));
            if (!cashflows.isEmpty()) {
                Double cfo = number(cashflows.get(cashflows.size() - 1).path("cafCfoa"));
                Double pat = number(latest.path("incNinc"));
                if (cfo != null && pat != null && pat != 0) {
                    out.put("cfo_to_pat", Math.round((cfo / pat) * 100.0) / 100.0);
                }
                putCrore(out, "operating_cashflow", cfo);
            }
        } else if (!balances.isEmpty()) {
            putCrore(out, "net_worth", number(balances.get(balances.size() - 1).path("balTeq")));
        }
        fillHoldings(out, sid);
        return out;
    }

    private void fillHoldings(Map<String, Object> out, String sid) {
        JsonNode root = readJson("https://api.tickertape.in/stocks/holdings/" + encode(sid));
        if (root == null || !root.path("success").asBoolean(false) || !root.path("data").isArray()) {
            return;
        }
        List<HoldingQuarter> quarters = new ArrayList<>();
        for (JsonNode row : root.path("data")) {
            LocalDate date = holdingDate(row.path("date"));
            if (date == null) continue;
            JsonNode data = row.path("data");
            quarters.add(new HoldingQuarter(date, number(data.path("pmPctT")), number(data.path("pmPctP"))));
        }
        if (quarters.isEmpty()) return;
        quarters.sort((a, b) -> a.date().compareTo(b.date()));
        HoldingQuarter latest = quarters.get(quarters.size() - 1);
        if (latest.pledgePct() != null) {
            out.put("promoter_pledge_pct", latest.pledgePct());
        }
        if (latest.promoterPct() == null) return;
        LocalDate target = latest.date().minusYears(1);
        HoldingQuarter prior = null;
        long bestGap = Long.MAX_VALUE;
        for (HoldingQuarter quarter : quarters) {
            long days = Math.abs(quarter.date().toEpochDay() - target.toEpochDay());
            long age = latest.date().toEpochDay() - quarter.date().toEpochDay();
            if (age < 270 || age > 450) continue;
            if (days < bestGap && quarter.promoterPct() != null) {
                bestGap = days;
                prior = quarter;
            }
        }
        if (prior != null) {
            double change = latest.promoterPct() - prior.promoterPct();
            out.put("promoter_holding_change_1y", Math.round(change * 100.0) / 100.0);
        }
    }

    private static LocalDate holdingDate(JsonNode node) {
        String raw = text(node);
        if (raw == null || raw.length() < 10) return null;
        try {
            return LocalDate.parse(raw.substring(0, 10));
        } catch (RuntimeException ex) {
            return null;
        }
    }

    private static List<JsonNode> annualRows(JsonNode root) {
        List<JsonNode> rows = new ArrayList<>();
        if (root == null || !root.path("success").asBoolean(false)) return rows;
        JsonNode data = root.path("data");
        if (!data.isArray()) return rows;
        for (JsonNode row : data) {
            String period = text(row.path("displayPeriod"));
            if (period != null && period.toUpperCase(Locale.ROOT).startsWith("FY")) {
                rows.add(row);
            }
        }
        return rows;
    }

    private static Double workingCapitalDays(JsonNode balance, JsonNode income) {
        if (balance == null || income == null) return null;
        Double revenue = number(income.path("incTrev"));
        if (revenue == null || revenue == 0) return null;
        Double receivables = number(balance.path("balTrec"));
        Double inventory = number(balance.path("balTinv"));
        Double payables = number(balance.path("balAccp"));
        if (receivables == null && inventory == null && payables == null) return null;
        double days = 0;
        if (receivables != null) days += receivables / revenue * 365.0;
        if (inventory != null) days += inventory / revenue * 365.0;
        if (payables != null) days -= payables / revenue * 365.0;
        return Math.round(days * 100.0) / 100.0;
    }

    private static void putCrore(Map<String, Object> out, String key, Double crore) {
        if (crore != null) out.put(key, crore);
    }

    private Map<String, Object> saved(String symbol) {
        Optional<Map<String, Object>> row = responses.recall(WebResponseStore.fundamentals(symbol), MAP);
        if (row.isEmpty() || row.get().get("price") == null) return null;
        Map<String, Object> copy = new LinkedHashMap<>(row.get());
        copy.put("fromCache", true);
        cache.put(symbol, new Cached(Instant.now().plus(SAVED_TTL), copy));
        return copy;
    }

    private Map<String, Object> fetch(String symbol) {
        String sid = resolveSid(symbol);
        if (sid == null || sid.isBlank()) {
            throw new IllegalStateException("No Tickertape sid for " + symbol);
        }
        JsonNode root = readJson("https://api.tickertape.in/stocks/info/" + encode(sid));
        if (root == null || !root.path("success").asBoolean(false)) {
            throw new IllegalStateException("Tickertape info failed for " + symbol);
        }
        JsonNode data = root.path("data");
        JsonNode info = data.path("info");
        JsonNode ratios = data.path("ratios");
        String sector = text(info.path("sector"));
        boolean financial = sector != null && sector.toLowerCase(Locale.ROOT)
                .matches(".*(bank|nbfc|insurance|finance|amc).*");

        Double price = number(ratios.path("lastPrice"));
        if (price == null) price = number(info.path("lastPrice"));
        if (price == null) {
            throw new IllegalStateException("No price for " + symbol);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("asOf", LocalDate.now(ZoneOffset.UTC).toString());
        out.put("source", "tickertape");
        out.put("sector", sector == null ? "Unknown" : sector);
        out.put("isFinancial", financial);
        out.put("price", price);
        out.put("eps_ttm", number(ratios.path("eps")));
        out.put("bookValue", number(ratios.path("bps")));
        out.put("pe", firstNumber(ratios, "ttmPe", "pe", "apef"));
        out.put("pb", firstNumber(ratios, "pb", "pbr"));
        out.put("roe", number(ratios.path("roe")));
        out.put("roce", null);
        out.put("roa", null);
        out.put("pe_median_5y", null);
        out.put("pe_median_10y", null);
        out.put("pb_median_5y", null);
        out.put("sector_pe_median", number(ratios.path("indpe")));
        out.put("sales_cagr_5y", null);
        out.put("profit_cagr_5y", null);
        out.put("debt_to_equity", null);
        out.put("interest_coverage", null);
        out.put("cfo_to_pat_3y", null);
        out.put("loss_years_5y", null);
        out.put("promoter_holding", null);
        out.put("promoter_holding_change_1y", null);
        out.put("promoter_pledge", null);
        out.put("gnpa", null);
        out.put("nim", null);
        return out;
    }

    private String resolveSid(String symbol) {
        JsonNode root = readJson("https://api.tickertape.in/stocks/search?text=" + encode(symbol));
        if (root == null || !root.path("success").asBoolean(false)) return null;
        JsonNode results = root.path("data").path("searchResults");
        if (!results.isArray()) return null;
        for (JsonNode row : results) {
            String ticker = text(row.path("stock").path("info").path("ticker"));
            if (ticker != null && ticker.equalsIgnoreCase(symbol)) {
                String sid = text(row.path("sid"));
                if (sid != null) return sid;
            }
        }
        if (!results.isEmpty()) {
            return text(results.get(0).path("sid"));
        }
        return null;
    }

    private JsonNode readJson(String url) {
        try {
            String body = pages.get(url);
            if (body == null || body.isBlank()) return null;
            return mapper.readTree(body);
        } catch (Exception ex) {
            return null;
        }
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    private static String text(JsonNode node) {
        if (node == null || node.isNull() || node.isMissingNode()) return null;
        String value = node.asText("").trim();
        return value.isEmpty() ? null : value;
    }

    private static Double number(JsonNode node) {
        if (node == null || node.isNull() || node.isMissingNode()) return null;
        if (node.isNumber()) {
            double value = node.asDouble();
            return Double.isFinite(value) ? value : null;
        }
        try {
            double value = Double.parseDouble(node.asText("").replace(",", "").trim());
            return Double.isFinite(value) ? value : null;
        } catch (Exception ex) {
            return null;
        }
    }

    private static Double firstNumber(JsonNode ratios, String... keys) {
        for (String key : keys) {
            Double value = number(ratios.path(key));
            if (value != null) return value;
        }
        return null;
    }

    private record Cached(Instant until, Map<String, Object> row) {}

    private record HoldingQuarter(LocalDate date, Double promoterPct, Double pledgePct) {}
}
