package com.gyanwire.analytics.api;

import com.gyanwire.analytics.backtest.BacktestEngineService;
import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.analytics.duckdb.LakeCatalogRepository;
import com.gyanwire.analytics.jobs.QuantJobDispatcher;
import com.gyanwire.analytics.jobs.ReadinessPollerService;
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

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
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
    private final MultiFactorScoringService scoringService;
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
            GyanwireRecommendationsService recommendations) {
        this.props = props;
        this.llmProps = llmProps;
        this.catalog = catalog;
        this.marketAnalytics = marketAnalytics;
        this.screener = screener;
        this.dailyReport = dailyReport;
        this.backtestEngine = backtestEngine;
        this.scoringService = scoringService;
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

    @GetMapping("/symbols")
    public ResponseEntity<StandardApiResponse<List<String>>> symbols() {
        requireAuthenticatedUser();
        return ResponseEntity.ok(StandardApiResponse.success("OK", marketAnalytics.listAvailableSymbols()));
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
        return ResponseEntity.ok(StandardApiResponse.success("OK", symbolResolve.resolve(query)));
    }

    @GetMapping("/stocks/{symbol}/10y")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> stock10Y(
            @PathVariable String symbol,
            @RequestParam(defaultValue = "10") int years) {
        requireAuthenticatedUser();
        return ResponseEntity.ok(StandardApiResponse.success("OK", marketAnalytics.analyze10YStock(symbol, years)));
    }

    @GetMapping("/aggregations/sectors")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> sectorAggregation() {
        requireAuthenticatedUser();
        return ResponseEntity.ok(StandardApiResponse.success("OK", marketAnalytics.aggregateBySectorAndCap()));
    }

    @PostMapping("/screener")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> screen(
            @RequestBody(required = false) StockScreenerService.ScreenerCriteria criteria) {
        requireAuthenticatedUser();
        StockScreenerService.ScreenerCriteria effective = criteria == null
                ? new StockScreenerService.ScreenerCriteria(20.0, 100.0, null, null, null, null, true, null, null, "revenue_yoy_pct", "desc", 100)
                : criteria;
        return ResponseEntity.ok(StandardApiResponse.success("OK", screener.screen(effective)));
    }

    @GetMapping("/recommendations")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> recommendations(
            @RequestParam(required = false) String riskStyle) {
        requireAuthenticatedUser();
        return ResponseEntity.ok(StandardApiResponse.success("OK", recommendations.recommend(riskStyle)));
    }

    @GetMapping("/reports/daily")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> dailyReport(
            @RequestParam(required = false) String date) {
        requireAuthenticatedUser();
        LocalDate d = (date == null || date.isBlank()) ? null : LocalDate.parse(date.trim());
        return ResponseEntity.ok(StandardApiResponse.success("OK", dailyReport.generateDailyReport(d)));
    }

    @GetMapping("/signals/scoreboard")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> scoreboard(
            @RequestParam(required = false) String asOfDate) {
        requireAuthenticatedUser();
        LocalDate d = (asOfDate == null || asOfDate.isBlank()) ? LocalDate.now() : LocalDate.parse(asOfDate.trim());
        return ResponseEntity.ok(StandardApiResponse.success("OK", scoringService.computeScoreboard(d, Set.of())));
    }

    @PostMapping("/backtest/run")
    public ResponseEntity<StandardApiResponse<BacktestEngineService.SimulationResult>> runBacktest(
            @RequestBody(required = false) BacktestEngineService.BacktestRequest req) {
        UUID userId = requireAuthenticatedUser();
        enforceQuotaIfAvailable(userId, "quant_backtest", 10, "Daily backtest quota reached. Upgrade your plan to run more simulations.");
        BacktestEngineService.BacktestRequest effective = req == null
                ? new BacktestEngineService.BacktestRequest("BASELINE_MOM_QUALITY", 1_000_000.0, "MONTHLY", 15.0, 60.0, 5, 1)
                : req;
        return ResponseEntity.ok(StandardApiResponse.success("OK", backtestEngine.runFromLake(userId, effective)));
    }

    @PostMapping("/rag/query")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> ragQuery(@RequestBody RagRequest req) {
        UUID userId = requireAuthenticatedUser();
        if (req == null || req.question() == null || req.question().isBlank()) {
            return ResponseEntity.badRequest().body(StandardApiResponse.error("Question is required.", "VALIDATION_ERROR"));
        }
        enforceQuotaIfAvailable(userId, "quant_rag", 25, "Daily quant RAG quota reached.");
        return ResponseEntity.ok(StandardApiResponse.success("OK", ragService.query(userId, req.question(), req.symbol())));
    }

    @PostMapping("/deep-memo")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> deepMemo(@RequestBody DeepMemoRequest req) {
        UUID userId = requireAuthenticatedUser();
        if (req == null || req.symbol() == null || req.symbol().isBlank()) {
            return ResponseEntity.badRequest().body(StandardApiResponse.error("Symbol is required.", "VALIDATION_ERROR"));
        }
        enforceQuotaIfAvailable(userId, "quant_deep_memo", 10, "Daily Deep Analysis Memo quota reached.");
        return ResponseEntity.ok(StandardApiResponse.success("OK",
                deepMemoService.synthesizeMemo(userId, req.symbol(), req.question())));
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
