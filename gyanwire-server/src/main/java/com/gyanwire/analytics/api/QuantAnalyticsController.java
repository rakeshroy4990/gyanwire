package com.gyanwire.analytics.api;

import com.gyanwire.analytics.backtest.BacktestEngineService;
import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.analytics.duckdb.LakeCatalogRepository;
import com.gyanwire.analytics.jobs.QuantJobDispatcher;
import com.gyanwire.analytics.jobs.ReadinessPollerService;
import com.gyanwire.analytics.jobs.TradingCalendarService;
import com.gyanwire.analytics.ledger.SignalLedgerService;
import com.gyanwire.analytics.market.DailyQuantReportService;
import com.gyanwire.analytics.market.GyanwireRecommendationsService;
import com.gyanwire.analytics.market.MarketAnalyticsService;
import com.gyanwire.analytics.market.StockScreenerService;
import com.gyanwire.analytics.market.SymbolResolveService;
import com.gyanwire.analytics.mcp.McpLakeIngestionService;
import com.gyanwire.analytics.mcp.TaxLotDiagnosticService;
import com.gyanwire.analytics.quant.MultiFactorScoringService;
import com.gyanwire.analytics.rag.DeepAnalysisMemoService;
import com.gyanwire.analytics.rag.MetricCatalog;
import com.gyanwire.analytics.rag.QuantRagService;
import com.gyanwire.auth.security.AuthUserPrincipal;
import com.gyanwire.controller.dto.StandardApiResponse;
import com.gyanwire.llm.LlmProperties;
import com.gyanwire.research.ResearchException;
import com.gyanwire.usage.UsageService;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Unified REST API for the DuckDB Analytical Lakehouse & Multi-Factor Quant Engine (`/api/analytics/**`).
 * Every endpoint requires an authenticated Gyanwire session (401 `AUTH_UNAUTHORIZED` otherwise).
 */
@RestController
@RequestMapping("/api/analytics")
public class QuantAnalyticsController {

    public record RagRequest(String question, String symbol) {}
    public record DeepMemoRequest(String symbol, String question) {}
    public record ConsentRequest(boolean analyticsConsent, boolean llmHoldingsConsent) {}

    private final AnalyticsProperties props;
    private final LlmProperties llmProps;
    private final LakeCatalogRepository catalog;
    private final MarketAnalyticsService marketAnalytics;
    private final StockScreenerService screener;
    private final DailyQuantReportService dailyReport;
    private final BacktestEngineService backtestEngine;
    private final QuantRagService ragService;
    private final DeepAnalysisMemoService deepMemoService;
    private final SignalLedgerService ledgerService;
    private final McpLakeIngestionService mcpLake;
    private final TaxLotDiagnosticService taxLotService;
    private final ReadinessPollerService readinessPoller;
    private final QuantJobDispatcher jobDispatcher;
    private final MetricCatalog metricCatalog;
    private final ObjectProvider<UsageService> usageProvider;
    private final SymbolResolveService symbolResolve;
    private final GyanwireRecommendationsService recommendations;
    private final TradingCalendarService tradingCalendar;

    public QuantAnalyticsController(
            AnalyticsProperties props,
            LlmProperties llmProps,
            LakeCatalogRepository catalog,
            MarketAnalyticsService marketAnalytics,
            StockScreenerService screener,
            DailyQuantReportService dailyReport,
            BacktestEngineService backtestEngine,
            MultiFactorScoringService scoringService,
            QuantRagService ragService,
            DeepAnalysisMemoService deepMemoService,
            SignalLedgerService ledgerService,
            McpLakeIngestionService mcpLake,
            TaxLotDiagnosticService taxLotService,
            ReadinessPollerService readinessPoller,
            QuantJobDispatcher jobDispatcher,
            MetricCatalog metricCatalog,
            ObjectProvider<UsageService> usageProvider,
            SymbolResolveService symbolResolve,
            GyanwireRecommendationsService recommendations,
            TradingCalendarService tradingCalendar) {
        this.props = props;
        this.llmProps = llmProps;
        this.catalog = catalog;
        this.marketAnalytics = marketAnalytics;
        this.screener = screener;
        this.dailyReport = dailyReport;
        this.backtestEngine = backtestEngine;
        this.ragService = ragService;
        this.deepMemoService = deepMemoService;
        this.ledgerService = ledgerService;
        this.mcpLake = mcpLake;
        this.taxLotService = taxLotService;
        this.readinessPoller = readinessPoller;
        this.jobDispatcher = jobDispatcher;
        this.metricCatalog = metricCatalog;
        this.usageProvider = usageProvider;
        this.symbolResolve = symbolResolve;
        this.recommendations = recommendations;
        this.tradingCalendar = tradingCalendar;
    }

    @GetMapping("/config")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> config() {
        requireAuthenticatedUser();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("runtimeMode", props.getRuntimeMode());
        out.put("lakeProvider", props.getLakeProvider());
        out.put("jobDispatcher", jobDispatcher.dispatcherMode());
        out.put("deepAnalysisModel", llmProps.getMainModel());
        out.put("deepAnalysisStageEnabled", llmProps.isRouterEnabled() && llmProps.stageEnabled("quant_deep_analysis"));
        out.put("licensingCleared", props.isLicensingCleared());
        out.put("gateAEnabled", props.isGateAEnabled());
        out.put("personalizedDiffsEnabled", props.isPersonalizedDiffsEnabled());
        out.put("hysteresisThresholds", Map.of("enterPct", 90, "holdPct", 60, "exitBelowPct", 60));
        out.put("maxBacktestSweepSets", BacktestEngineService.MAX_SWEEP_SETS);
        out.put("metrics", metricCatalog.definitions().keySet());
        return ResponseEntity.ok(StandardApiResponse.success("OK", out));
    }

    @org.springframework.beans.factory.annotation.Autowired(required=false)
    private com.gyanwire.analytics.history.ExchangeHistory history;

    @GetMapping("/history/status")
    public ResponseEntity<StandardApiResponse<Map<String,Object>>> historyStatus() {
        requireAuthenticatedUser();
        return ResponseEntity.ok(StandardApiResponse.success("OK",history.stats()));
    }

    @GetMapping("/symbols")
    public ResponseEntity<StandardApiResponse<List<String>>> symbols() {
        requireAuthenticatedUser();
        var local=history==null ? List.<String>of() : history.symbols();
        var all = new java.util.TreeSet<>(local);
        all.addAll(marketAnalytics.listVerifiedSymbols());
        return ResponseEntity.ok(StandardApiResponse.success("OK", List.copyOf(all)));
    }

    @GetMapping("/symbols/resolve")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> resolveSymbol(
            @RequestParam(required = false) String q) {
        requireAuthenticatedUser();
        String query = q == null ? "" : q.trim();
        if (query.isBlank() || query.length() > 80) {
            return ResponseEntity.badRequest().body(
                    StandardApiResponse.error("Search text must be 1 to 80 characters.", "VALIDATION_ERROR"));
        }
        List<Map<String,Object>> matches=history==null ? List.of() : history.search(query);
        if (!matches.isEmpty()) {
            // A partial BhavCopy archive must not hide the broader existing NSE directory.
            var merged = new java.util.ArrayList<Map<String,Object>>(matches);
            var existing = symbolResolve.resolveCatalog(query);
            if (existing != null && existing.get("matches") instanceof List<?> rows) {
                for (Object value : rows) {
                    if (!(value instanceof Map<?,?> row)) continue;
                    String symbol = java.util.Objects.toString(row.get("symbol"), "");
                    String exchange = java.util.Objects.toString(row.get("exchange"), "NSE");
                    if (symbol.isBlank()) continue;
                    // NSE catalog represents EQ: preserve other archive series as separate choices.
                    boolean duplicate = matches.stream().anyMatch(m -> symbol.equalsIgnoreCase(java.util.Objects.toString(m.get("symbol"), ""))
                            && exchange.equalsIgnoreCase(java.util.Objects.toString(m.get("exchange"), ""))
                            && (!"NSE".equalsIgnoreCase(exchange) || "EQ".equalsIgnoreCase(java.util.Objects.toString(m.get("series"), ""))));
                    if (!duplicate) {
                        var copy = new LinkedHashMap<String,Object>();
                        row.forEach((k,v) -> copy.put(String.valueOf(k),v));
                        merged.add(copy);
                    }
                }
            }
            merged.sort(java.util.Comparator.<Map<String,Object>>comparingInt(m ->
                    query.equalsIgnoreCase(java.util.Objects.toString(m.get("symbol"), "")) ? 0 :
                    m.get("priority") instanceof Number n && n.intValue()==0 ? 0 : 1));
            return ResponseEntity.ok(StandardApiResponse.success("OK",
                    Map.of("query",query,"unique",merged.size()==1,"matches",merged)));
        }
        return ResponseEntity.ok(StandardApiResponse.success("OK", symbolResolve.resolve(query)));
    }

    static Map<String,Object> withoutDirectory(String symbol, Long listingId, String exchange) {
        if (listingId == null && (exchange.isBlank() || "NSE".equalsIgnoreCase(exchange))) return null;
        return Map.of("found",false,"symbol",symbol,"message","Listing directory unavailable. Retry this exchange later.");
    }

    public ResponseEntity<StandardApiResponse<Map<String,Object>>> stock10Y(String symbol,int years) {
        return stock10Y(symbol,years,null,"");
    }

    @GetMapping("/stocks/{symbol}/10y")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> stock10Y(
            @PathVariable String symbol,
            @RequestParam(defaultValue = "10") int years,
            @RequestParam(required=false) Long listingId, @RequestParam(defaultValue="") String exchange) {
        requireAuthenticatedUser();
        Instant observedAt = Instant.now();
        LocalDate completed = tradingCalendar.latestCompletedSession(observedAt).orElse(null);
        var local=history==null ? withoutDirectory(symbol,listingId,exchange) : history.analyze(symbol,listingId,exchange,years,
                completed==null ? tradingCalendar.todayIst() : completed);
        Map<String,Object> stock=new LinkedHashMap<>(local!=null ? local :
                marketAnalytics.analyzeVerifiedStock(symbol,years,completed));
        stock.put("currentQuote", marketAnalytics.currentWebQuote(stock, exchange, tradingCalendar));
        Map<String, Object> marketSession = new LinkedHashMap<>();
        // The response includes provider observations fetched during the request;
        // their retrieval timestamps must not appear to be after the snapshot.
        Instant responseAt = Instant.now();
        LocalDate completedAtResponse = tradingCalendar.latestCompletedSession(responseAt).orElse(completed);
        marketSession.put("asOf", responseAt.toString());
        marketSession.put("latestCompletedSession", completedAtResponse == null ? null : completedAtResponse.toString());
        stock.put("marketSession", marketSession);
        stock.put("research", ResearchCoverage.describe(stock, responseAt.toString()));
        var valuationHistory=marketAnalytics.valuationObservationHistory(stock,responseAt);
        if (valuationHistory!=null && !valuationHistory.isEmpty()) stock.put("valuationHistory",valuationHistory);
        return ResponseEntity.ok().header("Cache-Control", "no-store").body(StandardApiResponse.success("OK", stock));
    }

    @GetMapping("/stocks/{symbol}/current-quote")
    public ResponseEntity<StandardApiResponse<Map<String,Object>>> currentQuote(
            @PathVariable String symbol, @RequestParam(required=false) Long listingId,
            @RequestParam(defaultValue="") String exchange) {
        requireAuthenticatedUser();
        var identity = history == null
                ? (listingId == null && (exchange.isBlank() || "NSE".equals(exchange))
                    ? Map.<String,Object>of("symbol",symbol,"exchange","NSE","found",true)
                    : Map.<String,Object>of("found",false))
                : history.quoteIdentity(symbol, listingId, exchange);
        var quote = marketAnalytics.currentWebQuote(identity, exchange, tradingCalendar);
        return ResponseEntity.ok().header("Cache-Control", "no-store")
                .body(StandardApiResponse.success("OK", quote));
    }

    public record PortfolioDirectoryRequest(List<String> symbols) {}

    @PostMapping("/portfolio/directory")
    public ResponseEntity<StandardApiResponse<List<Map<String,Object>>>> portfolioDirectory(
            @RequestBody PortfolioDirectoryRequest request) {
        requireAuthenticatedUser();
        return ResponseEntity.ok(StandardApiResponse.success("OK",
                history == null ? List.of() : history.portfolioDirectory(request.symbols())));
    }

    @GetMapping("/aggregations/sectors")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> sectorAggregation() {
        requireAuthenticatedUser();
        return ResponseEntity.ok(StandardApiResponse.success("OK", marketAnalytics.aggregateVerifiedSectors()));
    }

    @GetMapping("/stocks/peers")
    public ResponseEntity<StandardApiResponse<List<Map<String, Object>>>> savedPeers(
            @RequestParam(required = false) List<String> symbols, @RequestParam(defaultValue = "10") int years,
            @RequestParam(required=false) Long listingId, @RequestParam(required = false) String selectedSymbol, @RequestParam(required = false) String sector) {
        requireAuthenticatedUser();
        if (listingId!=null) return ResponseEntity.ok().header("Cache-Control", "no-store").body(StandardApiResponse.success("OK",history.peers(listingId,sector)));
        if (selectedSymbol != null && !selectedSymbol.isBlank()) {
            Long resolved=history==null?null:history.peerListingId(selectedSymbol);
            if(resolved!=null) return ResponseEntity.ok().header("Cache-Control", "no-store").body(StandardApiResponse.success("OK",history.peers(resolved,sector)));
            if(history!=null) return ResponseEntity.ok().header("Cache-Control", "no-store").body(StandardApiResponse.success("OK",history.cachedPeersForSymbol(selectedSymbol,sector)));
            return ResponseEntity.ok(StandardApiResponse.success("OK",
                    marketAnalytics.discoverStandingPeers(selectedSymbol, sector, symbols == null ? List.of() : symbols)));
        }
        List<Map<String, Object>> peers = (symbols == null ? List.<String>of() : symbols).stream().distinct().limit(12)
                .map(symbol -> marketAnalytics.analyzeSavedStock(symbol, years))
                .filter(stock -> Boolean.TRUE.equals(stock.get("found")))
                .toList();
        return ResponseEntity.ok(StandardApiResponse.success("OK", peers));
    }

    @PostMapping("/screener")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> screen(
            @RequestBody(required = false) StockScreenerService.ScreenerCriteria criteria) {
        requireAuthenticatedUser();
        StockScreenerService.ScreenerCriteria effective = criteria == null
                ? new StockScreenerService.ScreenerCriteria(20.0, 100.0, null, null, null, null, true, null, null, "revenue_yoy_pct", "desc", 100)
                : criteria;
        return ResponseEntity.ok(StandardApiResponse.success("OK", screener.screenVerified(effective)));
    }

    @GetMapping("/recommendations")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> recommendations(
            @RequestParam(required = false) String riskStyle,
            @RequestParam(required = false) Integer limit,
            @RequestParam(required = false) List<String> exclude) {
        requireAuthenticatedUser();
        return ResponseEntity.ok(StandardApiResponse.success("OK", limit == null && exclude == null
                ? recommendations.recommendVerified(riskStyle)
                : recommendations.recommendVerified(riskStyle, limit == null ? 10 : limit, exclude)));
    }

    public ResponseEntity<StandardApiResponse<Map<String, Object>>> recommendations(String riskStyle) {
        return recommendations(riskStyle, null, null);
    }

    @GetMapping("/reports/daily")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> dailyReport(
            @RequestParam(required = false) String date) {
        requireAuthenticatedUser();
        LocalDate d = (date == null || date.isBlank()) ? null : LocalDate.parse(date.trim());
        return ResponseEntity.ok(StandardApiResponse.success("OK", dailyReport.generateVerifiedReport(d)));
    }

    @GetMapping("/signals/scoreboard")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> scoreboard(
            @RequestParam(required = false) String asOfDate) {
        requireAuthenticatedUser();
        LocalDate d = (asOfDate == null || asOfDate.isBlank()) ? LocalDate.now() : LocalDate.parse(asOfDate.trim());
        return ResponseEntity.ok(StandardApiResponse.success("OK",
                MarketAnalyticsService.unavailableVerifiedData("Market strength rankings")));
    }

    @PostMapping("/backtest/run")
    public ResponseEntity<StandardApiResponse<BacktestEngineService.SimulationResult>> runBacktest(
            @RequestBody(required = false) BacktestEngineService.BacktestRequest req) {
        UUID userId = requireAuthenticatedUser();
        if (!backtestEngine.hasVerifiedReplayInputs()) {
            return ResponseEntity.status(503).body(StandardApiResponse.error(
                    "This simulation needs verified price history and publication-dated fundamentals.", "MARKET_DATA_UNAVAILABLE"));
        }
        enforceQuotaIfAvailable(userId, "quant_backtest", 10, "Daily backtest quota reached. Upgrade your plan to run more simulations.");
        BacktestEngineService.BacktestRequest effective = req == null
                ? new BacktestEngineService.BacktestRequest("BASELINE_MOM_QUALITY", 1_000_000.0, "MONTHLY", 15.0, 60.0, 5, 1)
                : req;
        return ResponseEntity.ok(StandardApiResponse.success("OK", backtestEngine.runFromVerifiedLake(userId, effective)));
    }

    @PostMapping("/backtest/sandbox")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> sandboxBacktest(
            @RequestBody BacktestEngineService.BacktestRequest request) {
        UUID userId = requireAuthenticatedUser();
        enforceQuotaIfAvailable(userId, "quant_backtest", 10, "Daily simulation quota reached.");
        var result = backtestEngine.runSampleSandbox(request);
        if (result.isEmpty()) {
            return ResponseEntity.status(503).body(StandardApiResponse.error(
                    "The synthetic example dataset is unavailable.", "DEMO_DATA_UNAVAILABLE"));
        }
        return ResponseEntity.ok(StandardApiResponse.success("OK", Map.of(
                "origin", LakeCatalogRepository.DEMO_ORIGIN,
                "result", result.get())));
    }

    @PostMapping("/rag/query")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> ragQuery(@RequestBody RagRequest req) {
        UUID userId = requireAuthenticatedUser();
        if (req == null || req.question() == null || req.question().isBlank()) {
            return ResponseEntity.badRequest().body(StandardApiResponse.error("Question is required.", "VALIDATION_ERROR"));
        }
        enforceQuotaIfAvailable(userId, "quant_rag", 25, "Daily quant RAG quota reached.");
        return ResponseEntity.ok(StandardApiResponse.success("OK", ragService.queryVerified(userId, req.question(), req.symbol())));
    }

    @PostMapping("/deep-memo")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> deepMemo(@RequestBody DeepMemoRequest req) {
        UUID userId = requireAuthenticatedUser();
        if (req == null || req.symbol() == null || req.symbol().isBlank()) {
            return ResponseEntity.badRequest().body(StandardApiResponse.error("Symbol is required.", "VALIDATION_ERROR"));
        }
        enforceQuotaIfAvailable(userId, "quant_deep_memo", 10, "Daily Deep Analysis Memo quota reached.");
        return ResponseEntity.ok(StandardApiResponse.success("OK",
                deepMemoService.synthesizeVerifiedMemo(userId, req.symbol(), req.question())));
    }

    @GetMapping("/ledger")
    public ResponseEntity<StandardApiResponse<List<Map<String, Object>>>> ledger(
            @RequestParam(defaultValue = "50") int limit) {
        requireAuthenticatedUser();
        return ResponseEntity.ok(StandardApiResponse.success("OK", ledgerService.recentSignals(limit)));
    }

    @GetMapping("/tax-lots")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> taxLots() {
        UUID userId = requireAuthenticatedUser();
        return ResponseEntity.ok(StandardApiResponse.success("OK", taxLotService.inspectUserLots(userId)));
    }

    @GetMapping("/privacy/consent")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> getConsent() {
        UUID userId = requireAuthenticatedUser();
        return ResponseEntity.ok(StandardApiResponse.success("OK", mcpLake.getConsentStatus(userId)));
    }

    @PostMapping("/privacy/consent")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> updateConsent(@RequestBody ConsentRequest req) {
        UUID userId = requireAuthenticatedUser();
        return ResponseEntity.ok(StandardApiResponse.success("Consent updated.",
                mcpLake.setConsent(userId, req.analyticsConsent(), req.llmHoldingsConsent())));
    }

    @DeleteMapping("/privacy/erase")
    public ResponseEntity<StandardApiResponse<McpLakeIngestionService.ErasureReport>> eraseDpdp() {
        UUID userId = requireAuthenticatedUser();
        return ResponseEntity.ok(StandardApiResponse.success("DPDP erasure completed.", mcpLake.eraseUserDataDpdp(userId)));
    }

    @PostMapping("/jobs/poll-readiness")
    public ResponseEntity<StandardApiResponse<ReadinessPollerService.PollOutcome>> pollReadiness(
            @RequestParam(defaultValue = "false") boolean force) {
        requireAuthenticatedUser();
        return ResponseEntity.ok(StandardApiResponse.success("OK", readinessPoller.pollNow(force)));
    }

    @GetMapping("/catalog/datasets")
    public ResponseEntity<StandardApiResponse<List<LakeCatalogRepository.ActiveDataset>>> datasets() {
        requireAuthenticatedUser();
        return ResponseEntity.ok(StandardApiResponse.success("OK", catalog.listActiveDatasets()));
    }

    private void enforceQuotaIfAvailable(UUID userId, String kind, int dailyLimit, String message) {
        UsageService u = usageProvider == null ? null : usageProvider.getIfAvailable();
        if (u != null) {
            u.reserveOrThrow(userId, null, kind, dailyLimit, message);
        }
    }

    private static UUID requireAuthenticatedUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AuthUserPrincipal principal && principal.id() != null) {
            return principal.id();
        }
        throw new ResearchException("Sign in to use Deep Analysis.", "AUTH_UNAUTHORIZED", 401);
    }
}
