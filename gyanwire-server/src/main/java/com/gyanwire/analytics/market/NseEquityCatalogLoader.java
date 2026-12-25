package com.gyanwire.analytics.market;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeFormatterBuilder;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Downloads the NSE equity master and keeps the local symbol catalog current. */
@Component
public class NseEquityCatalogLoader {

    private static final Logger log = LoggerFactory.getLogger(NseEquityCatalogLoader.class);
    private static final DateTimeFormatter NSE_DATE = new DateTimeFormatterBuilder()
            .parseCaseInsensitive()
            .appendPattern("dd-MMM-yyyy")
            .toFormatter(Locale.ENGLISH);
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    public record EquityRow(String symbol, String companyName, String isin, String listedDate) {}

    private final NseEquityCatalogStore store;
    private final boolean enabled;
    private final String catalogUrl;
    private final HttpClient http;
    private volatile boolean loadedThisProcess;
    private volatile boolean forceReload;

    public NseEquityCatalogLoader(
            NseEquityCatalogStore store,
            @Value("${app.analytics.nse-catalog-enabled:true}") boolean enabled,
            @Value("${app.analytics.nse-catalog-url:https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv}") String catalogUrl) {
        this.store = store;
        this.enabled = enabled;
        this.catalogUrl = catalogUrl;
        this.http = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NORMAL)
                .connectTimeout(Duration.ofSeconds(8))
                .build();
    }

    @EventListener(ApplicationReadyEvent.class)
    public void loadOnStartup() {
        ensureLoaded();
    }

    @Scheduled(cron = "0 15 6 * * *", zone = "Asia/Kolkata")
    public void loadDaily() {
        loadedThisProcess = false;
        forceReload = true;
        ensureLoaded();
    }

    public synchronized void ensureLoaded() {
        if (!enabled) {
            return;
        }
        if (!forceReload && catalogComplete()) {
            loadedThisProcess = true;
            return;
        }
        if (!forceReload && loadedThisProcess && store.currentCount() > 0) {
            return;
        }
        try {
            String csv = download();
            List<EquityRow> rows = parse(csv);
            if (rows.isEmpty()) {
                log.warn("NSE equity catalog download returned no EQ rows");
                loadedThisProcess = store.currentCount() > 0;
                return;
            }
            LocalDate today = LocalDate.now(IST);
            store.upsertAll(rows, today);
            List<String> symbols = new ArrayList<>();
            for (EquityRow row : rows) {
                symbols.add(row.symbol());
            }
            store.closeMissing(symbols, today);
            loadedThisProcess = true;
            forceReload = false;
            log.info("NSE equity catalog loaded rows={}", rows.size());
        } catch (Exception ex) {
            log.warn("NSE equity catalog load failed: {}", ex.getMessage());
            loadedThisProcess = store.currentCount() > 0;
        }
    }

    private boolean catalogComplete() {
        return store.currentCount() >= 2000 && store.incompleteSearchCount() == 0;
    }

    String download() throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create(catalogUrl))
                .timeout(Duration.ofSeconds(20))
                .header("User-Agent", "Mozilla/5.0 (compatible; GyanwireResearch/1.0)")
                .header("Accept", "text/csv,text/plain,*/*")
                .GET()
                .build();
        HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new IllegalStateException("NSE catalog HTTP " + response.statusCode());
        }
        return response.body() == null ? "" : response.body();
    }

    public static List<EquityRow> parse(String csv) {
        List<EquityRow> rows = new ArrayList<>();
        if (csv == null || csv.isBlank()) {
            return rows;
        }
        String[] lines = csv.split("\\R");
        if (lines.length < 2) {
            return rows;
        }
        for (int i = 1; i < lines.length; i++) {
            List<String> cols = splitCsv(lines[i]);
            if (cols.size() < 7) {
                continue;
            }
            String series = cols.get(2).trim();
            if (!"EQ".equalsIgnoreCase(series)) {
                continue;
            }
            String symbol = cols.get(0).trim().toUpperCase(Locale.ROOT);
            String name = cols.get(1).trim();
            String listed = parseListed(cols.get(3).trim());
            String isin = cols.get(6).trim();
            if (symbol.isBlank() || name.isBlank() || isin.isBlank()) {
                continue;
            }
            rows.add(new EquityRow(symbol, name, isin, listed));
        }
        return rows;
    }

    private static String parseListed(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        try {
            return LocalDate.parse(raw, NSE_DATE).toString();
        } catch (Exception ex) {
            return "";
        }
    }

    static List<String> splitCsv(String line) {
        List<String> cols = new ArrayList<>();
        if (line == null) {
            return cols;
        }
        StringBuilder cur = new StringBuilder();
        boolean quoted = false;
        for (int i = 0; i < line.length(); i++) {
            char c = line.charAt(i);
            if (c == '"') {
                quoted = !quoted;
            } else if (c == ',' && !quoted) {
                cols.add(cur.toString());
                cur.setLength(0);
            } else {
                cur.append(c);
            }
        }
        cols.add(cur.toString());
        return cols;
    }
}
