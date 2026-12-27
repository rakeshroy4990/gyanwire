package com.gyanwire.analytics.api;

import com.gyanwire.analytics.backtest.BacktestEngineService;
import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.analytics.duckdb.LakeCatalogRepository;
import com.gyanwire.analytics.jobs.QuantJobDispatcher;
import com.gyanwire.analytics.jobs.ReadinessPollerService;
import com.gyanwire.analytics.ledger.SignalLedgerService;
import com.gyanwire.analytics.market.DailyQuantReportService;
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
import com.gyanwire.research.ResearchException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class SymbolResolveControllerTest {

    @AfterEach
    void clearAuth() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void unauthenticatedResolveIsUnauthorized() {
        QuantAnalyticsController controller = controller(mock(SymbolResolveService.class));
        assertThatThrownBy(() -> controller.resolveSymbol("CUMMINSINDIA"))
                .isInstanceOf(ResearchException.class)
                .satisfies(ex -> assertThat(((ResearchException) ex).getStatus()).isEqualTo(401));
    }

    @Test
    void blankQueryIsBadRequest() {
        QuantAnalyticsController controller = controller(mock(SymbolResolveService.class));
        signIn();
        ResponseEntity<?> response = controller.resolveSymbol("  ");
        assertThat(response.getStatusCode().value()).isEqualTo(400);
    }

    @Test
    void signedInResolveReturnsMatches() {
        SymbolResolveService resolve = mock(SymbolResolveService.class);
        when(resolve.resolve("CUMMINSINDIA")).thenReturn(Map.of(
                "query", "CUMMINSINDIA",
                "unique", true,
                "matches", List.of(Map.of(
                        "symbol", "CUMMINSIND",
                        "companyName", "Cummins India Limited",
                        "exchange", "NSE",
                        "score", 90,
                        "reason", "name_prefix"))
        ));
        QuantAnalyticsController controller = controller(resolve);
        signIn();
        var response = controller.resolveSymbol("CUMMINSINDIA");
        assertThat(response.getStatusCode().is2xxSuccessful()).isTrue();
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().getData()).containsEntry("unique", true);
    }

    private static void signIn() {
        AuthUserPrincipal principal = new AuthUserPrincipal(UUID.randomUUID(), "user@example.com", "USER");
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, List.of()));
    }

    @SuppressWarnings("unchecked")
    private static QuantAnalyticsController controller(SymbolResolveService resolve) {
        return new QuantAnalyticsController(
                mock(AnalyticsProperties.class),
                mock(com.gyanwire.llm.LlmProperties.class),
                mock(LakeCatalogRepository.class),
                mock(MarketAnalyticsService.class),
                mock(StockScreenerService.class),
                mock(DailyQuantReportService.class),
                mock(BacktestEngineService.class),
                mock(MultiFactorScoringService.class),
                mock(QuantRagService.class),
                mock(DeepAnalysisMemoService.class),
                mock(SignalLedgerService.class),
                mock(McpLakeIngestionService.class),
                mock(TaxLotDiagnosticService.class),
                mock(ReadinessPollerService.class),
                mock(QuantJobDispatcher.class),
                mock(MetricCatalog.class),
                mock(ObjectProvider.class),
                resolve,
                mock(com.gyanwire.analytics.market.GyanwireRecommendationsService.class),
                mock(com.gyanwire.analytics.jobs.TradingCalendarService.class));
    }
}
