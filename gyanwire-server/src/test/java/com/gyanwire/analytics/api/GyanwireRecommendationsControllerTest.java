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
import com.gyanwire.research.ResearchException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class GyanwireRecommendationsControllerTest {

    @AfterEach
    void clearAuth() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void unauthenticatedRecommendationsAreUnauthorized() {
        QuantAnalyticsController controller = controller(mock(GyanwireRecommendationsService.class));
        assertThatThrownBy(() -> controller.recommendations(null))
                .isInstanceOf(ResearchException.class)
                .satisfies(ex -> assertThat(((ResearchException) ex).getStatus()).isEqualTo(401));
    }

    @Test
    void signedInRecommendationsReturnServicePayload() {
        GyanwireRecommendationsService recommendations = mock(GyanwireRecommendationsService.class);
        when(recommendations.recommendVerified("careful")).thenReturn(Map.of(
                "minRatingExclusive", 70,
                "limit", 10,
                "years", 10,
                "riskStyle", "careful",
                "count", 1,
                "results", List.of(Map.of(
                        "symbol", "INFY",
                        "companyName", "Infosys Ltd",
                        "sector", "IT",
                        "overallRating", 86
                ))
        ));
        QuantAnalyticsController controller = controller(recommendations);
        signIn();
        var response = controller.recommendations("careful");
        assertThat(response.getStatusCode().is2xxSuccessful()).isTrue();
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().getData()).containsEntry("minRatingExclusive", 70);
        assertThat(response.getBody().getData()).containsEntry("count", 1);
    }

    private static void signIn() {
        AuthUserPrincipal principal = new AuthUserPrincipal(UUID.randomUUID(), "user@example.com", "USER");
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, List.of()));
    }

    @SuppressWarnings("unchecked")
    private static QuantAnalyticsController controller(GyanwireRecommendationsService recommendations) {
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
                mock(SymbolResolveService.class),
                recommendations,
                mock(com.gyanwire.analytics.jobs.TradingCalendarService.class));
    }
}
