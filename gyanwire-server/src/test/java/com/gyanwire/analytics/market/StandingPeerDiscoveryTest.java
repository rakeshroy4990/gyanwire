package com.gyanwire.analytics.market;

import com.gyanwire.analytics.duckdb.LakeCatalogRepository;
import com.gyanwire.stocks.YahooChartService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;

import java.time.LocalDate;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class StandingPeerDiscoveryTest {
    @Test
    void comparableMultiplesKeepProviderPeriodAndDoNotReplaceLocalProfitability() {
        var local = Map.<String,Object>of("roe_pct",14d,"as_of_date","2026-09-30",
                "published_at","2026-11-15","source","Filing");
        var provider = Map.<String,Object>of("trailing_pe",20d,"forward_pe",15d,"pb",2d,"roe_pct",99d,
                "as_of_date","2026-06-30","fetchedAt","2026-12-28T10:00:00Z","source","YAHOO_LIVE_FUNDAMENTALS");
        var merged = MarketAnalyticsService.mergeStandingFundamentals(local,provider,true);
        assertThat(merged).containsEntry("roe_pct",14d).containsEntry("as_of_date","2026-09-30")
                .containsEntry("trailing_pe",20d).containsEntry("forward_pe",15d);
        var evidence = (Map<?,?>) merged.get("metricEvidence");
        var trailing = (Map<?,?>) evidence.get("trailing_pe");
        assertThat(trailing.get("period")).isEqualTo("2026-06-30");
        assertThat(trailing.get("retrievedAt")).isEqualTo("2026-12-28T10:00:00Z");
        assertThat(((Map<?,?>) evidence.get("roe_pct")).get("publishedAt")).isEqualTo("2026-11-15");
        assertThat(((Map<?,?>) evidence.get("roe_pct")).get("source")).isEqualTo("Filing");
    }
    @Test
    @SuppressWarnings("unchecked")
    void findsSameSectorSavedCompaniesWithoutPriceHistoryOrLiveFundamentalsCalls() {
        var catalog = mock(LakeCatalogRepository.class);
        when(catalog.findActiveDataset(anyString())).thenReturn(Optional.empty());
        when(catalog.findVerifiedDataset(anyString())).thenReturn(Optional.empty());
        var provider = (ObjectProvider<YahooChartService>) mock(ObjectProvider.class);
        var yahoo = mock(YahooChartService.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);
        for (String symbol : List.of("SELF", "PEERA", "PEERB", "PEERC", "REFERENCE")) {
            when(yahoo.savedFundamentals(symbol)).thenReturn(fresh("Chemicals"));
        }
        when(yahoo.savedFundamentals("BANK")).thenReturn(Map.of("sector", "Financial Services", "source", "fixture"));
        var market = new MarketAnalyticsService(null, null, catalog, null, null, provider, null) {
            @Override public List<String> listVerifiedSymbols() {
                return List.of("SELF", "PEERA", "PEERB", "PEERC", "BANK");
            }
        };
        var result = market.discoverStandingPeers("SELF", "Chemicals", List.of("REFERENCE", "PEERA", "MISSING"));
        assertThat(result).extracting(row -> row.get("symbol")).containsExactlyInAnyOrder("PEERA", "PEERB", "PEERC", "REFERENCE");
        assertThat(result).allMatch(row -> Boolean.TRUE.equals(row.get("found")));
        verify(yahoo, never()).fundamentals(anyString());
        verify(yahoo, never()).bars(anyString(), anyInt());
    }
    @Test
    @SuppressWarnings("unchecked")
    void classifiedPeerCacheOnlyDoesNotFetchButBackgroundRefreshUsesProviders() {
        var catalog=mock(LakeCatalogRepository.class);
        when(catalog.findVerifiedDataset(anyString())).thenReturn(Optional.empty());
        var provider=(ObjectProvider<YahooChartService>) mock(ObjectProvider.class);
        var yahoo=mock(YahooChartService.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);
        var market=new MarketAnalyticsService(null,null,catalog,null,null,provider,null);
        var listing=Map.<String,Object>of("symbol","MISSING","venue","NSE","isin","INE123A01012");
        var date=LocalDate.now();
        assertThat(market.classifiedPeer(listing,date,false)).containsEntry("referenceOnly",true).containsEntry("peerRefreshNeeded",true);
        verify(yahoo,never()).fundamentals(anyString());
        when(yahoo.fundamentals("MISSING")).thenReturn(fresh("Chemicals"));
        assertThat(market.classifiedPeer(listing,date,true)).containsEntry("referenceOnly",false).containsEntry("peerRefreshNeeded",false);
        verify(yahoo).fundamentals("MISSING");
        verify(yahoo,never()).bars(anyString(),anyInt());
    }

    private static Map<String, Object> fresh(String sector) {
        return Map.of("sector", sector, "industry", "Specialty Chemicals", "source", "fixture", "financial_currency", "INR",
                "fundamentals_map_version", 5, "revenue_yoy_pct", 12.0, "pe", 20.0,
                "fetchedAt", Instant.now().toString());
    }

    @Test
    @SuppressWarnings("unchecked")
    void findsExactIndustryCachedPeersEvenWithoutAnyVerifiedPriceHistory() {
        var catalog=mock(LakeCatalogRepository.class);
        when(catalog.findVerifiedDataset(anyString())).thenReturn(Optional.empty());
        var provider=(ObjectProvider<YahooChartService>) mock(ObjectProvider.class);
        var yahoo=mock(YahooChartService.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);
        when(yahoo.savedComparableSymbols("chemicals","specialty chemicals")).thenReturn(List.of("SELF","A","B","C"));
        for(String symbol:List.of("SELF","A","B","C")) when(yahoo.savedFundamentals(symbol)).thenReturn(fresh("Chemicals"));
        var market=new MarketAnalyticsService(null,null,catalog,null,null,provider,null) {
            @Override public List<String> listVerifiedSymbols() { return List.of(); }
        };
        assertThat(market.discoverStandingPeers("SELF", "Chemicals", List.of()))
                .extracting(row->row.get("symbol")).containsExactlyInAnyOrder("A","B","C");
        verify(yahoo,never()).fundamentals(anyString());
        verify(yahoo,never()).bars(anyString(),anyInt());
    }

    @Test
    @SuppressWarnings("unchecked")
    void exactCachedIndustryMembershipIsNotTruncatedByBroadUniverseScan() {
        var catalog=mock(LakeCatalogRepository.class);
        when(catalog.findVerifiedDataset(anyString())).thenReturn(Optional.empty());
        var provider=(ObjectProvider<YahooChartService>) mock(ObjectProvider.class);
        var yahoo=mock(YahooChartService.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);
        var symbols=java.util.stream.IntStream.range(0,525).mapToObj(i->"PEER"+i).toList();
        when(yahoo.savedComparableSymbols("chemicals","specialty chemicals")).thenReturn(symbols);
        when(yahoo.savedFundamentals(anyString())).thenReturn(fresh("Chemicals"));
        var market=new MarketAnalyticsService(null,null,catalog,null,null,provider,null) {
            @Override public List<String> listVerifiedSymbols() { return List.of(); }
        };
        assertThat(market.discoverCachedStandingPeers("SELF","Chemicals",List.of()))
                .extracting(row->row.get("symbol")).containsAll(symbols).hasSize(525);
        verify(yahoo,never()).fundamentals(anyString());
    }

    @Test
    @SuppressWarnings("unchecked")
    void bseOnlySelectionUsesQualifiedCachedIdentityAndFindsComparableNseIssuers() {
        var catalog=mock(LakeCatalogRepository.class);
        when(catalog.findVerifiedDataset(anyString())).thenReturn(Optional.empty());
        var provider=(ObjectProvider<YahooChartService>) mock(ObjectProvider.class);
        var yahoo=mock(YahooChartService.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);
        when(yahoo.savedBseFundamentals("BSEONLY","500001","INE123A01012")).thenReturn(fresh("Chemicals"));
        when(yahoo.savedComparableSymbols("chemicals","specialty chemicals")).thenReturn(List.of("A","B","C","BSEONLY"));
        for(String symbol:List.of("A","B","C")) when(yahoo.savedFundamentals(symbol)).thenReturn(fresh("Chemicals"));
        var market=new MarketAnalyticsService(null,null,catalog,null,null,provider,null) {
            @Override public List<String> listVerifiedSymbols() { return List.of(); }
        };
        assertThat(market.discoverBseStandingPeers("BSEONLY","500001","INE123A01012"))
                .extracting(row->row.get("symbol")).containsExactlyInAnyOrder("A","B","C");
        verify(yahoo,never()).savedFundamentals("BSEONLY");
        verify(yahoo,never()).fundamentals(anyString());
    }

    @Test
    @SuppressWarnings("unchecked")
    void addsCachedBseOnlyComparatorsWithoutIssuerFallbackOrProviderCalls() {
        var catalog=mock(LakeCatalogRepository.class);
        when(catalog.findVerifiedDataset(anyString())).thenReturn(Optional.empty());
        var provider=(ObjectProvider<YahooChartService>) mock(ObjectProvider.class);
        var yahoo=mock(YahooChartService.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);
        var facts=new java.util.LinkedHashMap<>(fresh("Chemicals"));facts.put("isin","INE123A01012");
        when(yahoo.savedBseFundamentals("BSEONLY","500001","INE123A01012")).thenReturn(facts);
        var peer=Map.<String,Object>of("symbol","BSEPEER","isin","INE456A01012","issuerSymbol","BSEPEER.BO",
                "valuationOnly",true,"found",true,"fundamentals",fresh("Chemicals"));
        var self=Map.<String,Object>of("symbol","OTHER","isin","INE123A01012","valuationOnly",true,"found",true,"fundamentals",facts);
        when(yahoo.savedBseValuationPeers("chemicals","specialty chemicals")).thenReturn(List.of(peer,self));
        var market=new MarketAnalyticsService(null,null,catalog,null,null,provider,null) {
            @Override public List<String> listVerifiedSymbols() { return List.of(); }
        };
        assertThat(market.discoverBseStandingPeers("BSEONLY","500001","INE123A01012"))
                .extracting(row->row.get("symbol")).containsExactly("BSEPEER");
        verify(yahoo,never()).fundamentals(anyString());
        verify(yahoo,never()).savedFundamentals("BSEPEER");
    }

    @Test
    @SuppressWarnings("unchecked")
    void bseShortfallRefreshIsBoundedAndRejectsConflictingProviderIdentity() {
        var catalog=mock(LakeCatalogRepository.class);
        when(catalog.findVerifiedDataset(anyString())).thenReturn(Optional.empty());
        var provider=(ObjectProvider<YahooChartService>)mock(ObjectProvider.class);
        var yahoo=mock(YahooChartService.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);
        var facts=new java.util.LinkedHashMap<>(fresh("Chemicals"));
        facts.put("source","YAHOO_LIVE_FUNDAMENTALS");facts.put("isin","INE123A01012");
        facts.put("pb",2d);facts.put("as_of_date",LocalDate.now(java.time.ZoneOffset.UTC).minusDays(30).toString());
        when(yahoo.savedBseFundamentals("SELF","500001","INE123A01012")).thenReturn(facts);
        when(yahoo.bseValuationCandidates("chemicals","specialty chemicals")).thenReturn(List.of(
                Map.of("symbol","A","bseCode","500002","isin","INE456A01012"),
                Map.of("symbol","B","bseCode","500003","isin","INE789A01012"),
                Map.of("symbol","C","bseCode","500004","isin","INE111A01012")));
        var a=new java.util.LinkedHashMap<>(facts);a.put("symbol","A.BO");a.put("bseCode","500002");a.put("isin","INE456A01012");
        var wrong=new java.util.LinkedHashMap<>(facts);wrong.put("symbol","B.BO");wrong.put("bseCode","500003");
        when(yahoo.bseFundamentals("A","500002","INE456A01012")).thenReturn(a);
        when(yahoo.bseFundamentals("B","500003","INE789A01012")).thenReturn(wrong);
        var market=new MarketAnalyticsService(null,null,catalog,null,null,provider,null) {
            @Override public List<String> listVerifiedSymbols() {return List.of();}
        };
        assertThat(market.discoverBseStandingPeers("SELF","500001","INE123A01012"))
                .extracting(row->row.get("symbol")).containsExactly("A");
        market.discoverBseStandingPeers("SELF","500001","INE123A01012");
        verify(yahoo,times(1)).bseFundamentals("A","500002","INE456A01012");
        verify(yahoo,times(1)).bseFundamentals("B","500003","INE789A01012");
        verify(yahoo,never()).bseFundamentals(eq("C"),anyString(),anyString());
    }

    @Test
    @SuppressWarnings("unchecked")
    void fetchesOnlyMissingComparatorsAfterScanningSavedRowsAndKeepsFailures() {
        var catalog = mock(LakeCatalogRepository.class);
        when(catalog.findActiveDataset(anyString())).thenReturn(Optional.empty());
        when(catalog.findVerifiedDataset(anyString())).thenReturn(Optional.empty());
        var provider = (ObjectProvider<YahooChartService>) mock(ObjectProvider.class);
        var yahoo = mock(YahooChartService.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);
        when(yahoo.savedFundamentals("SAVED")).thenReturn(fresh("Chemicals"));
        when(yahoo.savedFundamentals("STALE")).thenReturn(Map.of("sector", "Chemicals", "pe", 18.0,
                "revenue_yoy_pct", 2.0, "fetchedAt", Instant.now().minusSeconds(90000).toString()));
        when(yahoo.fundamentals("STALE")).thenThrow(new IllegalStateException("unavailable"));
        when(yahoo.fundamentals("NEW1")).thenReturn(fresh("Chemicals"));
        when(yahoo.fundamentals("NEW2")).thenReturn(fresh("Chemicals"));
        var market = new MarketAnalyticsService(null, null, catalog, null, null, provider, null) {
            @Override public List<String> listVerifiedSymbols() { return List.of("UNRELATED"); }
        };
        var rows = market.discoverStandingPeers("SELF", "Chemicals", List.of("STALE", "NEW1", "NEW2", "EXTRA", "SAVED"));
        assertThat(rows).extracting(row -> row.get("symbol")).containsExactlyInAnyOrder("SAVED", "STALE", "NEW1", "NEW2");
        var stale = rows.stream().filter(row -> row.get("symbol").equals("STALE")).findFirst().orElseThrow();
        assertThat((Map<String, Object>) stale.get("fundamentals")).containsEntry("pe", 18.0);
        var order = inOrder(yahoo);
        order.verify(yahoo).savedFundamentals("SAVED");
        order.verify(yahoo).fundamentals("STALE");
        verify(yahoo).fundamentals("NEW1");
        verify(yahoo).fundamentals("NEW2");
        verify(yahoo, never()).fundamentals("EXTRA");
        verify(yahoo, never()).fundamentals("UNRELATED");
        verify(yahoo, never()).bars(anyString(), anyInt());
    }

    @Test
    @SuppressWarnings("unchecked")
    void limitsFailedProviderLookupsAndStopsInCooldown() {
        var catalog = mock(LakeCatalogRepository.class);
        when(catalog.findActiveDataset(anyString())).thenReturn(Optional.empty());
        when(catalog.findVerifiedDataset(anyString())).thenReturn(Optional.empty());
        var provider = (ObjectProvider<YahooChartService>) mock(ObjectProvider.class);
        var yahoo = mock(YahooChartService.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);
        when(yahoo.fundamentals(anyString())).thenThrow(new IllegalStateException("unavailable"));
        var market = new MarketAnalyticsService(null, null, catalog, null, null, provider, null) {
            @Override public List<String> listVerifiedSymbols() { return List.of(); }
        };
        var references = List.of("A", "B", "C", "D", "E", "F", "G");
        market.discoverStandingPeers("SELF", "Chemicals", references);
        verify(yahoo, times(5)).fundamentals(anyString());
        clearInvocations(yahoo);
        when(yahoo.isProviderCoolingDown()).thenReturn(true);
        market.discoverStandingPeers("SELF", "Chemicals", references);
        verify(yahoo, never()).fundamentals(anyString());
    }

    @Test
    @SuppressWarnings("unchecked")
    void fillsMissingBankValuationWithoutReplacingReportedQuality() {
        var catalog = mock(LakeCatalogRepository.class);
        when(catalog.findActiveDataset(anyString())).thenReturn(Optional.empty());
        when(catalog.findVerifiedDataset(anyString())).thenReturn(Optional.empty());
        var provider = (ObjectProvider<YahooChartService>) mock(ObjectProvider.class);
        var yahoo = mock(YahooChartService.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);
        var snapshot = new java.util.LinkedHashMap<>(fresh("Financial Services"));
        snapshot.put("pb", 2.1);
        snapshot.put("roa_pct", 99.0);
        when(yahoo.fundamentals(anyString())).thenReturn(snapshot);
        var market = new MarketAnalyticsService(null, null, catalog, null, null, provider, null) {
            @Override public List<String> listVerifiedSymbols() { return List.of(); }
        };
        var results = market.discoverStandingPeers("HDFCBANK", "", List.of("ICICIBANK", "KOTAKBANK", "AXISBANK"), LocalDate.parse("2026-12-27"));
        verify(yahoo, times(3)).fundamentals(anyString());
        var icici = results.stream().filter(row -> "ICICIBANK".equals(row.get("symbol"))).findFirst().orElseThrow();
        var f = (Map<String, Object>) icici.get("fundamentals");
        assertThat(f).containsEntry("pb", 2.1).containsEntry("roa_pct", 2.26);
        var evidence = (Map<String, Map<String, Object>>) f.get("metricEvidence");
        assertThat(evidence.get("pb")).containsKey("retrievedAt");
        assertThat(evidence.get("roa_pct")).containsKey("publishedAt");
    }

    @Test
    @SuppressWarnings("unchecked")
    void bankFilingsSupplyComparableMetricsAlongsideCachedValuationWithoutWebCalls() {
        var catalog = mock(LakeCatalogRepository.class);
        when(catalog.findActiveDataset(anyString())).thenReturn(Optional.empty());
        when(catalog.findVerifiedDataset(anyString())).thenReturn(Optional.empty());
        var provider = (ObjectProvider<YahooChartService>) mock(ObjectProvider.class);
        var yahoo = mock(YahooChartService.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);
        var market = new MarketAnalyticsService(null, null, catalog, null, null, provider, null) {
            @Override public List<String> listVerifiedSymbols() { return List.of(); }
        };
        for (String symbol : List.of("ICICIBANK", "AXISBANK", "KOTAKBANK", "IDFCFIRSTB")) {
            var snapshot = new java.util.LinkedHashMap<>(fresh("Financial Services"));
            snapshot.put("industry", "Banks - Regional");
            snapshot.put("pb", 2.5);
            snapshot.put("roa_pct", 99.0); // must not overwrite the verified filing
            when(yahoo.savedFundamentals(symbol)).thenReturn(snapshot);
        }
        var rows = market.discoverStandingPeers("HDFCBANK", "", List.of(), LocalDate.parse("2026-12-27"));
        assertThat(rows).extracting(row -> row.get("symbol"))
                .containsExactlyInAnyOrder("ICICIBANK", "AXISBANK", "KOTAKBANK", "IDFCFIRSTB");
        for (var row : rows) {
            var fundamentals = (Map<String, Object>) row.get("fundamentals");
            assertThat(fundamentals).containsEntry("industry", "Banks - Regional")
                    .containsKeys("nii_yoy_pct", "nim", "roa_pct", "gnpa_pct", "nnpa_pct", "cet1_pct");
            assertThat(fundamentals).containsEntry("pb", 2.5);
            assertThat(fundamentals.get("roa_pct")).isNotEqualTo(99.0);
            var evidence = (Map<String, Map<String, Object>>) fundamentals.get("metricEvidence");
            assertThat(evidence.get("nim")).containsEntry("period", "2026-09-30")
                    .containsKeys("publishedAt", "sourceUrl");
        }
        verify(yahoo, never()).fundamentals(anyString());
        assertThat(market.discoverStandingPeers("HDFCBANK", "Financial Services", List.of(), LocalDate.parse("2026-10-16"))).isEmpty();
        verify(yahoo, never()).fundamentals(anyString());
    }
}
