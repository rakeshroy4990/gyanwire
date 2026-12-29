package com.gyanwire.analytics.market;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class MarketAnalyticsFundamentalsMergeTest {
    @Test
    void fillsOnlyUnknownTaxonomyWithoutReplacingKnownClassification() {
        var day=LocalDate.parse("2026-12-29");
        var provider=Map.<String,Object>of("sector","Basic Materials","industry","Steel");
        var result=FundamentalsMerge.overlayEvidence(Map.of("sector","NSE/BSE","industry","Unknown"),provider,day);
        assertThat(result).containsEntry("sector","Basic Materials").containsEntry("industry","Steel");
        var known=FundamentalsMerge.overlayEvidence(Map.of("sector","Technology","industry","Software"),provider,day);
        assertThat(known).containsEntry("sector","Technology").containsEntry("industry","Software");
    }

    @Test
    void preservesProviderTaxonomyAsASeparateCoherentPair() {
        var day=LocalDate.parse("2026-12-29");
        var provider=Map.<String,Object>of("sector","Basic Materials","industry","Specialty Chemicals","source","YAHOO_LIVE_FUNDAMENTALS");
        var result=FundamentalsMerge.overlayEvidence(Map.of("sector","Chemicals","industry","Other chemicals"),provider,day);
        assertThat(result).containsEntry("sector","Chemicals").containsEntry("industry","Other chemicals")
                .containsEntry("providerSector","Basic Materials").containsEntry("providerIndustry","Specialty Chemicals");
    }
    @Test
    @SuppressWarnings("unchecked")
    void usesPublishedDatabaseRevenueBeforeProviderObservationAndMergesAllOtherFields() throws Exception {
        var catalog = org.mockito.Mockito.mock(com.gyanwire.analytics.duckdb.LakeCatalogRepository.class);
        var storage = org.mockito.Mockito.mock(com.gyanwire.analytics.duckdb.LakeStorage.class);
        var duck = org.mockito.Mockito.mock(com.gyanwire.analytics.duckdb.DuckDbEngine.class);
        var yahoo = org.mockito.Mockito.mock(com.gyanwire.stocks.YahooChartService.class);
        var provider = (org.springframework.beans.factory.ObjectProvider<com.gyanwire.stocks.YahooChartService>)
                org.mockito.Mockito.mock(org.springframework.beans.factory.ObjectProvider.class);
        org.mockito.Mockito.when(provider.getIfAvailable()).thenReturn(yahoo);
        var now = java.time.Instant.now();
        var period = LocalDate.now().minusDays(75).toString();
        var dataset = new com.gyanwire.analytics.duckdb.LakeCatalogRepository.ActiveDataset(
                "silver_fundamentals_pit", "silver", 1, "fixture.parquet", 1, "test", "VERIFIED_MARKET", "verified fixture", now);
        org.mockito.Mockito.when(catalog.findVerifiedDataset("silver_fundamentals_pit")).thenReturn(java.util.Optional.of(dataset));
        var path = java.nio.file.Files.createTempFile("growth-pit-fixture", ".parquet");
        try {
            org.mockito.Mockito.when(storage.resolveReadablePath("fixture.parquet")).thenReturn(path);
            org.mockito.Mockito.when(duck.queryRows(org.mockito.ArgumentMatchers.contains("published_at <= "),
                    org.mockito.ArgumentMatchers.anyList(), org.mockito.ArgumentMatchers.eq(1)))
                    .thenReturn(java.util.List.of(Map.of("as_of_date", period, "published_at", LocalDate.now().minusDays(35).toString(),
                            "revenue_yoy_pct", 12.3)));
            var cached = Map.<String, Object>of("revenue_yoy_pct", 99.0, "roe_pct", 20.0,
                    "as_of_date", period, "source", "YAHOO_LIVE_FUNDAMENTALS",
                    "fetchedAt", now.toString(), "financial_currency", "INR", "fundamentals_map_version", 5);
            org.mockito.Mockito.when(yahoo.savedFundamentals("CAMS")).thenReturn(cached);
            var market = new MarketAnalyticsService(duck, storage, catalog, null, null, provider, null);
            var stock = Map.<String, Object>of("symbol", "CAMS", "found", true);
            var result = (Map<String, Object>) market.attachSelectedFundamentals(stock).get("fundamentals");
            assertThat(result).containsEntry("revenue_yoy_pct", 12.3).containsEntry("roe_pct", 20.0);
            var evidence = (Map<String, Map<String, Object>>) result.get("metricEvidence");
            assertThat(evidence.get("revenue_yoy_pct")).containsKey("publishedAt").containsEntry("source", "verified fixture");
            assertThat(evidence.get("roe_pct")).containsKey("retrievedAt").doesNotContainKey("publishedAt");
            org.mockito.Mockito.verify(yahoo, org.mockito.Mockito.never()).fundamentals(org.mockito.ArgumentMatchers.anyString());
        } finally {
            java.nio.file.Files.deleteIfExists(path);
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void selectedStockUsesProviderForMissingDataAndRetainsSavedDataOnFailure() {
        var catalog = org.mockito.Mockito.mock(com.gyanwire.analytics.duckdb.LakeCatalogRepository.class);
        org.mockito.Mockito.when(catalog.findVerifiedDataset(org.mockito.ArgumentMatchers.anyString())).thenReturn(java.util.Optional.empty());
        var yahoo = org.mockito.Mockito.mock(com.gyanwire.stocks.YahooChartService.class);
        var provider = (org.springframework.beans.factory.ObjectProvider<com.gyanwire.stocks.YahooChartService>)
                org.mockito.Mockito.mock(org.springframework.beans.factory.ObjectProvider.class);
        org.mockito.Mockito.when(provider.getIfAvailable()).thenReturn(yahoo);
        var market = new MarketAnalyticsService(null, null, catalog, null, null, provider, null);
        var live = Map.<String, Object>of("revenue_yoy_pct", 14.0, "opm_pct", 30.0, "source", "YAHOO_LIVE_FUNDAMENTALS",
                "fetchedAt", java.time.Instant.now().toString(), "financial_currency", "INR", "fundamentals_map_version", 5);
        org.mockito.Mockito.when(yahoo.fundamentals("CAMS")).thenReturn(live);
        var result = (Map<String, Object>) market.attachSelectedFundamentals(Map.of("symbol", "CAMS", "found", true)).get("fundamentals");
        assertThat(result).containsEntry("revenue_yoy_pct", 14.0).containsEntry("opm_pct", 30.0);
        org.mockito.Mockito.verify(yahoo).fundamentals("CAMS");

        var stale = new LinkedHashMap<>(live);
        stale.put("fetchedAt", java.time.Instant.now().minusSeconds(200000).toString());
        org.mockito.Mockito.when(yahoo.savedFundamentals("NEWSTOCK")).thenReturn(stale);
        org.mockito.Mockito.when(yahoo.fundamentals("NEWSTOCK")).thenThrow(new IllegalStateException("unavailable"));
        var fallback = (Map<String, Object>) market.attachSelectedFundamentals(Map.of("symbol", "NEWSTOCK", "found", true)).get("fundamentals");
        assertThat(fallback).containsEntry("revenue_yoy_pct", 14.0);
    }

    @Test
    void hdfcBankFilingSuppliesMissingFinanceMetricsWithoutDatingOtherProviderValues() {
        var stock = Map.<String, Object>of("symbol", "HDFCBANK", "found", true, "fundamentals",
                FundamentalsMerge.merge(null, Map.of("roa_pct", 1.66, "pb", 2.18,
                        "as_of_date", "2026-09-30", "source", "Yahoo"), null));
        assertThat(IssuerFilings.attach(stock, LocalDate.parse("2026-10-16"))).isSameAs(stock);

        var result = IssuerFilings.attach(stock, LocalDate.parse("2026-12-27"));
        var fundamentals = (Map<?, ?>) result.get("fundamentals");
        assertThat(fundamentals.get("roa_pct")).isEqualTo(1.78);
        assertThat(fundamentals.get("nim")).isEqualTo(3.16);
        assertThat(fundamentals.get("nii_yoy_pct")).isEqualTo(9.7);
        assertThat(fundamentals.get("book_value_per_share")).isEqualTo(379.0);
        assertThat(fundamentals.get("roe_pct")).isEqualTo(13.5);
        assertThat(fundamentals.get("gnpa_pct")).isEqualTo(1.11);
        assertThat(fundamentals.get("nnpa_pct")).isEqualTo(0.37);
        assertThat(fundamentals.get("cet1_pct")).isEqualTo(17.1);
        assertThat(fundamentals.get("casa_pct")).isEqualTo(31.6);
        assertThat(fundamentals.get("cost_to_income_pct")).isEqualTo(39.1);
        var evidence = (Map<?, ?>) fundamentals.get("metricEvidence");
        assertThat(((Map<?, ?>) evidence.get("roa_pct")).get("publishedAt")).isEqualTo("2026-10-17");
        assertThat(((Map<?, ?>) evidence.get("roa_pct")).get("sourceUrl").toString()).contains("earnings-presentation.pdf");
        assertThat(((Map<?, ?>) evidence.get("pb")).get("publishedAt")).isNull();
    }

    @Test
    void publicationOfAnotherMetricDoesNotRefreshAnOlderFiling() {
        var oldFiling = Map.<String, Object>of("roe_pct", 18d, "as_of_date", "2025-12-31",
                "published_at", "2026-02-14T11:00:00Z", "source", "Fixture Filing");
        var fetchedToday = Map.<String, Object>of("pb", 2d, "as_of_date", "2026-09-30",
                "fetchedAt", "2026-12-26T06:00:00Z", "source", "Fixture Feed");
        var merged = FundamentalsMerge.merge(oldFiling, fetchedToday, null);
        var evidence = (Map<?, ?>) merged.get("metricEvidence");
        assertThat(((Map<?, ?>) evidence.get("roe_pct")).get("publishedAt")).isEqualTo("2026-02-14T11:00:00Z");
        assertThat(((Map<?, ?>) evidence.get("pb")).get("publishedAt")).isNull();
    }

    @Test
    void lakeRowWithoutPriceToBookReceivesYahooPriceToBook() {
        Map<String, Object> lake = new LinkedHashMap<>();
        lake.put("symbol", "INFY");
        lake.put("roe_pct", 24.0);
        lake.put("revenue_yoy_pct", 12.0);
        Map<String, Object> yahoo = new LinkedHashMap<>();
        yahoo.put("pb", 6.2);
        yahoo.put("pe", 22.4);
        yahoo.put("roe_pct", 25.0);

        Map<String, Object> merged = FundamentalsMerge.merge(lake, yahoo, null);

        assertThat(merged.get("pb")).isEqualTo(6.2);
        assertThat(merged.get("pe")).isEqualTo(22.4);
        assertThat(merged.get("roe_pct")).isEqualTo(25.0);
        assertThat(merged.get("revenue_yoy_pct")).isEqualTo(12.0);
    }

    @Test
    void tickertapeFillsPeAndPbWhenYahooOmitsThem() {
        Map<String, Object> lake = Map.of("symbol", "INFY", "roe_pct", 24.0);
        Map<String, Object> tickertape = Map.of("pe", 21.0, "pb", 5.5, "bookValue", 250.0, "sector_pe_median", 24.0);

        Map<String, Object> merged = FundamentalsMerge.merge(lake, Map.of("roe_pct", 24.0), tickertape);

        assertThat(merged.get("pe")).isEqualTo(21.0);
        assertThat(merged.get("pb")).isEqualTo(5.5);
        assertThat(merged.get("bookValue")).isEqualTo(250.0);
        assertThat(merged.get("sector_pe_median")).isEqualTo(24.0);
    }

    @Test
    void tickertapeFillsOnlyTheMissingMultiple() {
        Map<String, Object> yahoo = new LinkedHashMap<>();
        yahoo.put("pe", 20.0);
        Map<String, Object> tickertape = Map.of("pe", 21.0, "pb", 3.02, "bookValue", 530.0);

        Map<String, Object> merged = FundamentalsMerge.merge(Map.of("symbol", "ICICIBANK"), yahoo, tickertape);

        assertThat(merged.get("pe")).isEqualTo(20.0);
        assertThat(merged.get("pb")).isEqualTo(3.02);
        assertThat(merged.get("bookValue")).isEqualTo(530.0);
    }

    @Test
    void tickertapeStatementsFillMissingBuyFieldsWithoutOverwritingYahoo() {
        Map<String, Object> yahoo = new LinkedHashMap<>();
        yahoo.put("pe", 20.0);
        yahoo.put("pb", 3.0);
        yahoo.put("net_income", 501466400000d);
        Map<String, Object> statements = new LinkedHashMap<>();
        statements.put("other_income", 22849.62);
        statements.put("profit_before_tax", 77057.32);
        statements.put("cfo_to_pat", 1.24);
        statements.put("net_worth", 379571.37);
        statements.put("working_capital_days", 40.0);

        Map<String, Object> merged = FundamentalsMerge.merge(
                Map.of("symbol", "ICICIBANK"), yahoo, null, statements);

        assertThat(merged.get("other_income")).isEqualTo(22849.62);
        assertThat(merged.get("profit_before_tax")).isEqualTo(77057.32);
        assertThat(merged.get("cfo_to_pat")).isEqualTo(1.24);
        assertThat(merged.get("net_worth")).isEqualTo(379571.37);
        assertThat(merged.get("working_capital_days")).isEqualTo(40.0);
        assertThat((Double) merged.get("net_income")).isCloseTo(50146.64, org.assertj.core.data.Offset.offset(0.01));
    }

    @Test
    void mixedRupeeAndCroreIncomeFieldsAreNormalizedBeforeRatios() {
        Map<String, Object> yahoo = new LinkedHashMap<>();
        yahoo.put("other_income", 228496200000d);
        yahoo.put("net_income", 501466400000d);
        Map<String, Object> statements = new LinkedHashMap<>();
        statements.put("profit_before_tax", 77057.32);
        statements.put("other_income", 22849.62);

        Map<String, Object> merged = FundamentalsMerge.merge(
                Map.of("symbol", "ICICIBANK"), yahoo, null, statements);

        assertThat((Double) merged.get("other_income")).isCloseTo(22849.62, org.assertj.core.data.Offset.offset(0.01));
        assertThat(merged.get("profit_before_tax")).isEqualTo(77057.32);
        assertThat((Double) merged.get("net_income")).isCloseTo(50146.64, org.assertj.core.data.Offset.offset(0.01));
    }

    @Test
    void lakeMergerFlagSurvivesYahooOverlayWhenYahooDoesNotKnowTheFlag() {
        Map<String, Object> lake = new LinkedHashMap<>();
        lake.put("symbol", "HDFCBANK");
        lake.put("inorganic_ma_flag", true);
        lake.put("revenue_yoy_pct", 22.8);
        Map<String, Object> yahoo = new LinkedHashMap<>();
        yahoo.put("revenue_yoy_pct", 80.8);
        yahoo.put("pe", 18.8);
        yahoo.put("pb", 2.18);

        Map<String, Object> merged = FundamentalsMerge.merge(lake, yahoo, null);

        assertThat(merged.get("inorganic_ma_flag")).isEqualTo(true);
        assertThat(merged.get("revenue_yoy_pct")).isEqualTo(80.8);
    }

    @Test
    void tickertapeBuyFieldsFillInterestCoverageAndPledgeWhenYahooOmitsThem() {
        Map<String, Object> yahoo = new LinkedHashMap<>();
        yahoo.put("pe", 14.4);
        yahoo.put("pb", 4.5);
        Map<String, Object> statements = new LinkedHashMap<>();
        statements.put("interest_coverage", 203.2);
        statements.put("promoter_pledge_pct", 0.0);
        statements.put("promoter_holding_change_1y", -0.4);

        Map<String, Object> merged = FundamentalsMerge.merge(
                Map.of("symbol", "INFY"), yahoo, null, statements);

        assertThat(merged.get("interest_coverage")).isEqualTo(203.2);
        assertThat(merged.get("promoter_pledge_pct")).isEqualTo(0.0);
        assertThat(merged.get("promoter_holding_change_1y")).isEqualTo(-0.4);
    }
}
