package com.gyanwire.analytics.market;

import com.gyanwire.stocks.YahooChartService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;

import java.time.LocalDate;
import java.util.*;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ListingHistoryRestorationTest {
    private static final LocalDate DAY = LocalDate.of(2026,12,23);
    private static Map<String,Object> candle(double close) {
        return Map.of("date",DAY.toString(),"rawClose",close,"high",close+2,"low",close-3,"volume",1000L);
    }
    private static Map<String,Object> archive(String venue,double close) {
        return Map.of("symbol","TEST","exchange",venue,"listingId",42L,"status","UNKNOWN","found",true,
                "trading_days",1,"last_raw_close",close,"end_date",DAY.toString(),"ohlcv",List.of(candle(close)),
                "coverage",Map.of("basis","RAW_UNVERIFIED_ACTIONS","missingArchives",500));
    }
    private static Map<String,Object> saved(double close) {
        var row = new LinkedHashMap<String,Object>(Map.of("symbol","TEST","source","DUCKDB_YAHOO_CACHE","found",true,
                "trading_days",100,"start_date",DAY.minusDays(150).toString(),"end_date",DAY.toString(),"last_raw_close",close,
                "rsi14",48.0,"sma50",100.0));
        row.put("recentSeries",List.of(Map.of("trade_date",DAY.toString(),"raw_close",close,"raw_high",close+2,"raw_low",close-3,"volume",1000L)));
        return row;
    }
    private static MarketAnalyticsService service(Map<String,Object> cached,ObjectProvider<YahooChartService> provider) {
        return new MarketAnalyticsService(null,null,null,null,null,provider,null) {
            @Override public Map<String,Object> analyzeSavedStock(String symbol,int years) {
                return new LinkedHashMap<>(cached);
            }
        };
    }
    @Test void oneDayArchiveDoesNotErasePreviouslyVerifiedAnalysis() {
        var result = service(saved(865),null).restoreListingAnalysis(archive("NSE",865),"EQ","",null,10,DAY);
        assertEquals("VERIFIED_HISTORY",result.get("analysisBasis"));
        assertEquals(48.0,result.get("rsi14"));
        assertEquals(100,result.get("trading_days"));
        assertEquals(42L,result.get("listingId"));
        assertEquals(archive("NSE",865),result.get("exchangeSnapshot"));
        assertFalse(result.containsKey("coverage"));
    }
    @Test void mismatchedExchangeCacheCannotBeReused() {
        var result = service(saved(865),null).restoreListingAnalysis(archive("BSE",864),"A","500001",null,10,DAY);
        assertFalse(result.containsKey("analysisBasis"));
        assertEquals(864.0,result.get("last_raw_close"));
        assertEquals(1,result.get("trading_days"));
    }
    @Test void qualifiedBseDataRestoresHistoryWithoutMixingNsePrices() {
        @SuppressWarnings("unchecked") var provider = (ObjectProvider<YahooChartService>) mock(ObjectProvider.class);
        var yahoo = mock(YahooChartService.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);
        List<Map<String,Object>> bars = IntStream.range(0,250).mapToObj(i -> {
            var row = new LinkedHashMap<String,Object>(candle(864));
            row.put("date",DAY.minusDays(249-i).toString());
            row.put("close",864d); row.put("splitAdjustedClose",864d);
            return (Map<String,Object>)row;
        }).toList();
        when(yahoo.bars("500001.BO",3650)).thenReturn(new YahooChartService.ChartRead(bars,true));
        var result = service(saved(865),provider).restoreListingAnalysis(archive("BSE",864),"A","500001",null,10,DAY);
        assertEquals(250,result.get("trading_days"));
        assertEquals("BSE",result.get("exchange"));
        assertEquals(864d,result.get("last_raw_close"));
        assertTrue(result.get("provenance").toString().contains("500001.BO"));
        verify(yahoo,never()).bars("TEST.NS",3650);
    }
    @Test void longerRecentHistoryWinsOverOneMonthWithSlightlyNewerClose() {
        var recentShort = saved(864);
        recentShort.put("trading_days", 22);
        var recentLong = saved(864);
        recentLong.put("trading_days", 1000);
        recentLong.put("end_date", DAY.minusDays(1).toString());
        assertTrue(MarketAnalyticsService.preferListingHistory(recentLong,recentShort,DAY));
        assertFalse(MarketAnalyticsService.preferListingHistory(recentShort,recentLong,DAY));
        recentLong.put("end_date", DAY.minusDays(8).toString());
        assertFalse(MarketAnalyticsService.preferListingHistory(recentLong,recentShort,DAY));
    }
    @Test void verifiedButShortArchiveStillRequestsLongerQualifiedHistory() {
        @SuppressWarnings("unchecked") var provider = (ObjectProvider<YahooChartService>) mock(ObjectProvider.class);
        var yahoo = mock(YahooChartService.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);
        var input = new LinkedHashMap<>(archive("BSE",864));
        input.put("trading_days",32);
        input.put("start_date",DAY.minusDays(47).toString());
        input.put("coverage",Map.of("basis","TOTAL_RETURN","missingArchives",0));
        var bars = IntStream.range(0,250).mapToObj(i -> {
            var row = new LinkedHashMap<String,Object>(candle(864));
            row.put("date",DAY.minusDays((249-i)*2L).toString());
            row.put("close",864d); row.put("splitAdjustedClose",864d);
            return (Map<String,Object>)row;
        }).toList();
        when(yahoo.bars("500001.BO",3650)).thenReturn(new YahooChartService.ChartRead(bars,false));
        var result = service(saved(865),provider).restoreListingAnalysis(input,"A","500001",null,10,DAY);
        assertEquals(250,result.get("trading_days"));
        assertEquals("BSE",result.get("exchange"));
        assertFalse(MarketAnalyticsService.insufficientMarketHistory(result,10));
    }

    @Test void incompleteOrConflictingQualifiedSeriesCannotReplaceArchive() {
        assertFalse(MarketAnalyticsService.matchesQualifiedArchive(List.of(candle(865)),List.of(candle(864)),false));
        assertFalse(MarketAnalyticsService.matchesArchive(List.of(),List.of(candle(864)),true));
    }
    @Test void currentQuoteRequiresTheLatestSessionAndRecentIntradayTrade() {
        var now = java.time.Instant.parse("2026-12-28T06:30:00Z"); // noon IST
        var prior = LocalDate.parse("2026-12-24");
        assertTrue(MarketAnalyticsService.isCurrentQuote(now.minusSeconds(900), now, prior, true));
        assertFalse(MarketAnalyticsService.isCurrentQuote(now.minusSeconds(3600), now, prior, true));
        assertFalse(MarketAnalyticsService.isCurrentQuote(java.time.Instant.parse("2026-12-24T10:00:00Z"), now, prior, true));
        assertFalse(MarketAnalyticsService.isCurrentQuote(now.plusSeconds(1), now, prior, true));
        var holiday = java.time.Instant.parse("2026-12-26T06:30:00Z");
        assertTrue(MarketAnalyticsService.isCurrentQuote(java.time.Instant.parse("2026-12-24T10:00:00Z"), holiday, prior, false));
        assertFalse(MarketAnalyticsService.isCurrentQuote(java.time.Instant.parse("2026-12-23T10:00:00Z"), holiday, prior, false));
    }

    @Test void matchingIssuerDoesNotAuthorizeOtherExchangePrices() {
        var other = saved(865);
        other.put("start_date", DAY.minusYears(10).toString());
        var result = service(other,null).restoreListingAnalysis(archive("BSE",864),"A","500001","OTHER",10,DAY);
        assertEquals(864d,result.get("last_raw_close"));
        assertFalse(result.containsKey("analysisBasis"));
    }
    @Test void bseOnlyRestoresCompanyDataAndLongerQualifiedWindow() {
        @SuppressWarnings("unchecked") var provider = (ObjectProvider<YahooChartService>) mock(ObjectProvider.class);
        var yahoo = mock(YahooChartService.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);
        var input = new LinkedHashMap<>(archive("BSE",864));
        input.put("isin","INE123A01012");
        var bars = IntStream.range(0,210).mapToObj(i -> {
            var row = new LinkedHashMap<>(candle(864));
            row.put("date",DAY.minusDays(209-i).toString());
            row.put("close",864d); row.put("splitAdjustedClose",864d);
            return (Map<String,Object>)row;
        }).toList();
        when(yahoo.bars("500001.BO",3650)).thenReturn(new YahooChartService.ChartRead(bars.subList(180,210),true));
        when(yahoo.bars("TEST.BO",3650)).thenReturn(new YahooChartService.ChartRead(bars,true));
        when(yahoo.bseFundamentals("TEST","500001","INE123A01012")).thenReturn(
                Map.of("symbol","TEST.BO","isin","INE123A01012","bseCode","500001","roe_pct",22d));
        var result = service(saved(865),provider).restoreListingAnalysis(input,"A","500001",null,10,DAY);
        assertEquals(210,result.get("trading_days"));
        assertEquals("TEST.BO",result.get("issuerSymbol"));
        assertEquals(22d,((Map<?,?>)result.get("fundamentals")).get("roe_pct"));
        verify(yahoo,never()).fundamentals(anyString());
    }
}
