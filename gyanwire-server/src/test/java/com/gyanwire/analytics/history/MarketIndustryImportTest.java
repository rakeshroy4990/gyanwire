package com.gyanwire.analytics.history;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class MarketIndustryImportTest {
    private static final String HEADER="isin,basic_industry_code,industry_group,basic_industry,source_url,observed_on\n";
    @Test void importsGenericIssuerWithoutListingOrProviderMetrics(@TempDir Path directory) throws Exception {
        var jdbc=mock(JdbcTemplate.class);
        Files.writeString(directory.resolve("industries.csv"),HEADER+
                "INE123A01012,IN010102002,Fertilizers & Agrochemicals,Pesticides & Agrochemicals,https://example.com/source,2025-01-01\n");
        new MarketReferenceImport(jdbc).load(directory);
        verify(jdbc).update(contains("excluded.observed_on>=issuer_industry_master.observed_on"),
                eq("INE123A01012"),eq("IN010102002"),eq("Fertilizers & Agrochemicals"),eq("Pesticides & Agrochemicals"),
                eq("https://example.com/source"),eq(LocalDate.of(2025,1,1)));
    }

    @Test void importsSymmetricBenchmarkWithoutChangingIndustryMembership(@TempDir Path directory) throws Exception {
        var jdbc=mock(JdbcTemplate.class);
        Files.writeString(directory.resolve("peer_benchmarks.csv"),"isin_a,isin_b,source_url,observed_on\n"+
                "INE858B01029,INE152A01029,https://example.com/benchmark,2025-01-01\n");
        new MarketReferenceImport(jdbc).load(directory);
        verify(jdbc).update(contains("issuer_peer_benchmarks"),eq("INE152A01029"),eq("INE858B01029"),
                eq("https://example.com/benchmark"),eq(LocalDate.of(2025,1,1)));
        verifyNoMoreInteractions(jdbc);
    }

    @Test void rejectsMalformedIndustryCodeWithoutWriting(@TempDir Path directory) throws Exception {
        var jdbc=mock(JdbcTemplate.class);
        Files.writeString(directory.resolve("industries.csv"),HEADER+
                "INE123A01012,INVALID,Group,Industry,https://example.com/source,2025-01-01\n");
        assertThrows(java.io.IOException.class,()->new MarketReferenceImport(jdbc).load(directory));
        verifyNoInteractions(jdbc);
    }
}
