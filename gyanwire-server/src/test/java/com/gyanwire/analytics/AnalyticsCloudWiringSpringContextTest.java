package com.gyanwire.analytics;

import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.analytics.duckdb.DuckDbEngine;
import com.gyanwire.analytics.duckdb.GcsLakeStorage;
import com.gyanwire.analytics.duckdb.LakeCatalogRepository;
import com.gyanwire.analytics.duckdb.LakeStorage;
import com.gyanwire.analytics.jobs.CloudRunQuantJobDispatcher;
import com.gyanwire.analytics.jobs.QuantJobDispatcher;
import com.gyanwire.analytics.jobs.ReadinessPollerService;
import com.gyanwire.analytics.jobs.TradingCalendarService;
import com.gyanwire.analytics.ledger.GcpKmsLedgerSigner;
import com.gyanwire.analytics.ledger.GcsWormLedgerAnchorPublisher;
import com.gyanwire.analytics.ledger.LedgerAnchorPublisher;
import com.gyanwire.analytics.ledger.LedgerSigner;
import com.gyanwire.analytics.security.GcpKmsKeyEnvelopeProvider;
import com.gyanwire.analytics.security.HmacPepperProvider;
import com.gyanwire.analytics.security.KeyEnvelopeProvider;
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
 * Cloud (`APP_RUNTIME_MODE=api`) Spring context smoke test verifying all GCP parity beans wire cleanly.
 */
@SpringJUnitConfig(AnalyticsCloudWiringSpringContextTest.Config.class)
@TestPropertySource(properties = {
        "app.analytics.runtime-mode=api",
        "app.analytics.lake-provider=gcs",
        "app.analytics.gcs-bucket=gyanwire-quant-lake-test",
        "app.analytics.gcs-endpoint=http://localhost:4443",
        "app.analytics.gcs-mount-dir=./build/tmp/test-mnt-lake",
        "app.analytics.job-dispatcher=cloud_run_jobs",
        "app.analytics.kms-provider=gcp_kms",
        "app.analytics.ledger-signer-provider=gcp_kms",
        "app.analytics.ledger-anchor-provider=gcs_worm",
        "app.analytics.memory-limit=320MB",
        "app.analytics.spill-dir=./build/tmp/test-spill"
})
class AnalyticsCloudWiringSpringContextTest {

    @Configuration
    @EnableConfigurationProperties
    @Import({
            AnalyticsProperties.class,
            DuckDbEngine.class,
            GcsLakeStorage.class,
            LakeCatalogRepository.class,
            HmacPepperProvider.class,
            GcpKmsKeyEnvelopeProvider.class,
            GcpKmsLedgerSigner.class,
            GcsWormLedgerAnchorPublisher.class,
            CloudRunQuantJobDispatcher.class,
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
    @Autowired LedgerSigner ledgerSigner;
    @Autowired LedgerAnchorPublisher anchorPublisher;

    @Test
    void cloudApiAnalyticsStackWiresInSpring() {
        assertThat(props.isApiOnly()).isTrue();
        assertThat(props.getMemoryLimit()).isEqualTo("320MB");
        assertThat(duckDbEngine).isNotNull();
        assertThat(lakeStorage).isInstanceOf(GcsLakeStorage.class);
        assertThat(jobDispatcher).isInstanceOf(CloudRunQuantJobDispatcher.class);
        assertThat(keyEnvelopeProvider).isInstanceOf(GcpKmsKeyEnvelopeProvider.class);
        assertThat(ledgerSigner).isInstanceOf(GcpKmsLedgerSigner.class);
        assertThat(anchorPublisher).isInstanceOf(GcsWormLedgerAnchorPublisher.class);
    }
}
