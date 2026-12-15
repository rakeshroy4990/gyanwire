package com.gyanwire.analytics;

import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.analytics.duckdb.DuckDbEngine;
import com.gyanwire.analytics.duckdb.LakeCatalogRepository;
import com.gyanwire.analytics.duckdb.LakeStorage;
import com.gyanwire.analytics.duckdb.LocalLakeStorage;
import com.gyanwire.analytics.jobs.LocalQuantJobDispatcher;
import com.gyanwire.analytics.jobs.QuantJobDispatcher;
import com.gyanwire.analytics.jobs.ReadinessPollerService;
import com.gyanwire.analytics.jobs.TradingCalendarService;
import com.gyanwire.analytics.ledger.LedgerAnchorPublisher;
import com.gyanwire.analytics.ledger.LedgerSigner;
import com.gyanwire.analytics.ledger.LocalEcdsaLedgerSigner;
import com.gyanwire.analytics.ledger.LocalLedgerAnchorPublisher;
import com.gyanwire.analytics.security.HmacPepperProvider;
import com.gyanwire.analytics.security.KeyEnvelopeProvider;
import com.gyanwire.analytics.security.LocalKeyEnvelopeProvider;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

/**
 * Local (`APP_RUNTIME_MODE=combined`) Spring context smoke test for Phase 1a analytics beans.
 */
@SpringJUnitConfig(AnalyticsLocalWiringSpringContextTest.Config.class)
@TestPropertySource(properties = {
        "app.analytics.runtime-mode=combined",
        "app.analytics.lake-provider=local",
        "app.analytics.job-dispatcher=local",
        "app.analytics.kms-provider=local",
        "app.analytics.ledger-signer-provider=local",
        "app.analytics.ledger-anchor-provider=local",
        "app.analytics.local-dir=./build/tmp/test-lake",
        "app.analytics.spill-dir=./build/tmp/test-spill"
})
class AnalyticsLocalWiringSpringContextTest {

    @Configuration
    @EnableConfigurationProperties
    @Import({
            AnalyticsProperties.class,
            DuckDbEngine.class,
            LocalLakeStorage.class,
            LakeCatalogRepository.class,
            HmacPepperProvider.class,
            LocalKeyEnvelopeProvider.class,
            LocalEcdsaLedgerSigner.class,
            LocalLedgerAnchorPublisher.class,
            LocalQuantJobDispatcher.class,
            TradingCalendarService.class,
            ReadinessPollerService.class
    })
    static class Config {
        @Bean
        JdbcTemplate jdbcTemplate() {
            return mock(JdbcTemplate.class);
        }
    }

    @Autowired AnalyticsProperties props;
    @Autowired DuckDbEngine duckDbEngine;
    @Autowired LakeStorage lakeStorage;
    @Autowired QuantJobDispatcher jobDispatcher;
    @Autowired KeyEnvelopeProvider keyEnvelopeProvider;
    @Autowired HmacPepperProvider hmacPepperProvider;
    @Autowired LedgerSigner ledgerSigner;
    @Autowired LedgerAnchorPublisher anchorPublisher;
    @Autowired ReadinessPollerService readinessPollerService;

    @Test
    void localAnalyticsStackWiresInSpring() {
        assertThat(props.resolvedRuntimeMode()).isEqualTo(AnalyticsProperties.RuntimeMode.COMBINED);
        assertThat(duckDbEngine).isNotNull();
        assertThat(lakeStorage).isInstanceOf(LocalLakeStorage.class);
        assertThat(jobDispatcher).isInstanceOf(LocalQuantJobDispatcher.class);
        assertThat(keyEnvelopeProvider).isInstanceOf(LocalKeyEnvelopeProvider.class);
        assertThat(hmacPepperProvider).isNotNull();
        assertThat(ledgerSigner).isInstanceOf(LocalEcdsaLedgerSigner.class);
        assertThat(anchorPublisher).isInstanceOf(LocalLedgerAnchorPublisher.class);
        assertThat(readinessPollerService).isNotNull();
    }
}
