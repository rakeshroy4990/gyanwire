package com.gyanwire.analytics.history;

import com.gyanwire.analytics.duckdb.*;
import com.gyanwire.analytics.market.MarketAnalyticsService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.io.*;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.*;
import java.util.zip.*;
import static org.junit.jupiter.api.Assertions.*;
import static com.gyanwire.analytics.history.BhavCopy.Venue.*;

class ExchangeHistoryTest {
    final LocalDate day=LocalDate.of(2026,12,24);
    final String header="TradDt,FinInstrmTp,FinInstrmId,ISIN,TckrSymb,SctySrs,FinInstrmNm,OpnPric,HghPric,LwPric,ClsPric,TtlTradgVol\n";
    final String row="2026-12-24,STK,500001,INE000000001,NEW,SM,\"A, Limited\",10,12,9,11,150\n";

    @Test void portfolioDirectoryReturnsBothListingsAndDeduplicatesRequestedSymbols() {
        var jdbc = org.mockito.Mockito.mock(org.springframework.jdbc.core.JdbcTemplate.class);
        var nse = Map.<String,Object>of("symbol","A","exchange","NSE","isin","INE1","sector","Energy");
        var bse = Map.<String,Object>of("symbol","A","exchange","BSE","isin","INE2","sector","Technology");
        org.mockito.Mockito.when(jdbc.queryForList(org.mockito.ArgumentMatchers.contains("m.symbol IN (?,?)"),
                org.mockito.ArgumentMatchers.eq("A"),org.mockito.ArgumentMatchers.eq("B"))).thenReturn(List.of(nse,bse));
        var history = new ExchangeHistory(jdbc,null,null);
        assertEquals(List.of(nse,bse),history.portfolioDirectory(List.of(" a ","A","b")));
        assertEquals(List.of(),history.portfolioDirectory(List.of(" ")));
        org.mockito.Mockito.verify(jdbc).queryForList(org.mockito.ArgumentMatchers.contains("issuer_industry_master"),
                org.mockito.ArgumentMatchers.eq("A"),org.mockito.ArgumentMatchers.eq("B"));
    }

    @Test void missingNseListingAllowsExistingProviderButBseDoesNot() {
        var jdbc = org.mockito.Mockito.mock(org.springframework.jdbc.core.JdbcTemplate.class);
        var history = new ExchangeHistory(jdbc, null, null);
        assertNull(history.analyze("UNIMPORTED", null, "NSE", 10, day));
        assertNull(history.analyze("UNIMPORTED", null, "", 10, day));
        assertEquals(false, history.analyze("UNIMPORTED", null, "BSE", 10, day).get("found"));
        assertEquals(false, history.analyze("UNIMPORTED", 123L, "NSE", 10, day).get("found"));
    }

    @Test void verifiedIssuerGroupSeparatesDirectAndRelatedWithoutTickerGuessing() {
        var jdbc=org.mockito.Mockito.mock(org.springframework.jdbc.core.JdbcTemplate.class);
        var market=org.mockito.Mockito.mock(MarketAnalyticsService.class);
        var selected=Map.<String,Object>of("id",1L,"symbol","CAMS","isin","INE596I01020","venue","BSE");
        var direct=Map.<String,Object>of("id",2L,"symbol","KFINTECH","isin","INE138Y01010","venue","NSE");
        var related=Map.<String,Object>of("id",3L,"symbol","CDSL","isin","INE736A01011","venue","NSE");
        org.mockito.Mockito.when(jdbc.queryForList(org.mockito.ArgumentMatchers.contains("WHERE id=?"),org.mockito.ArgumentMatchers.eq(1L))).thenReturn(List.of(selected));
        org.mockito.Mockito.when(jdbc.queryForList(org.mockito.ArgumentMatchers.contains("WHERE isin=?"),org.mockito.ArgumentMatchers.eq("INE138Y01010"))).thenReturn(List.of(direct));
        org.mockito.Mockito.when(jdbc.queryForList(org.mockito.ArgumentMatchers.contains("WHERE isin=?"),org.mockito.ArgumentMatchers.eq("INE736A01011"))).thenReturn(List.of(related));
        org.mockito.Mockito.when(market.classifiedPeer(org.mockito.ArgumentMatchers.anyMap(),org.mockito.ArgumentMatchers.any(LocalDate.class),org.mockito.ArgumentMatchers.eq(false)))
                .thenAnswer(inv->new LinkedHashMap<>(inv.<Map<String,Object>>getArgument(0)));
        var queue=org.mockito.Mockito.mock(PeerFundamentalsRefresh.class);
        org.mockito.Mockito.when(queue.request(org.mockito.ArgumentMatchers.anyMap(),org.mockito.ArgumentMatchers.any(LocalDate.class))).thenReturn("queued");
        var rows=new ExchangeHistory(jdbc,null,market,queue).peers(1L,"Technology");
        assertEquals(List.of("KFINTECH","CDSL"),rows.stream().map(r->r.get("symbol")).toList());
        assertEquals(false,rows.get(0).get("relatedPeer"));
        assertEquals(true,rows.get(1).get("relatedPeer"));
        assertEquals("Registrar & transfer agency",((Map<?,?>)rows.get(0).get("peerClassification")).get("industry"));
        assertTrue(IssuerPeerGroups.classification("UNKNOWN").isEmpty());
        org.mockito.Mockito.verify(market,org.mockito.Mockito.never()).discoverStandingPeers(org.mockito.ArgumentMatchers.anyString(),org.mockito.ArgumentMatchers.anyString(),org.mockito.ArgumentMatchers.anyList());
    }

    @Test void importedIndustryReturnsEveryMemberWithoutFinancialCoverage() {
        var jdbc=org.mockito.Mockito.mock(org.springframework.jdbc.core.JdbcTemplate.class);
        var market=org.mockito.Mockito.mock(MarketAnalyticsService.class);
        var selected=Map.<String,Object>of("id",1L,"symbol","SHARDACROP","isin","INE221J01015","venue","NSE");
        var classification=Map.<String,Object>of("industryCode","IN010102002","group","Fertilizers & Agrochemicals",
                "industry","Pesticides & Agrochemicals","sourceUrl","https://example.com", "observedOn",day);
        var peers=new ArrayList<Map<String,Object>>();
        for(String symbol:List.of("UPL","PIIND","SUMICHEM","NACLIND","IPL","HERANBA","RALLIS")) {
            var row=new HashMap<String,Object>();
            row.put("symbol",symbol);row.put("isin","ISIN-"+symbol);row.put("venue","NSE");
            row.put("industryCode",classification.get("industryCode"));row.put("group",classification.get("group"));
            row.put("basicIndustry",classification.get("industry"));row.put("industrySourceUrl",classification.get("sourceUrl"));
            row.put("industryObservedOn",day);peers.add(row);
        }
        org.mockito.Mockito.when(jdbc.queryForList(org.mockito.ArgumentMatchers.contains("WHERE id=?"),org.mockito.ArgumentMatchers.eq(1L))).thenReturn(List.of(selected));
        org.mockito.Mockito.when(jdbc.queryForList(org.mockito.ArgumentMatchers.contains("FROM issuer_industry_master WHERE isin=?"),org.mockito.ArgumentMatchers.eq("INE221J01015"))).thenReturn(List.of(classification));
        org.mockito.Mockito.when(jdbc.queryForList(org.mockito.ArgumentMatchers.eq(ExchangeHistory.INDUSTRY_PEERS_SQL),org.mockito.ArgumentMatchers.eq("IN010102002"),org.mockito.ArgumentMatchers.eq("INE221J01015"))).thenReturn(peers);
        org.mockito.Mockito.when(market.classifiedPeer(org.mockito.ArgumentMatchers.anyMap(),org.mockito.ArgumentMatchers.any(LocalDate.class),org.mockito.ArgumentMatchers.anyBoolean()))
                .thenAnswer(inv->Map.of("symbol",inv.<Map<String,Object>>getArgument(0).get("symbol"),"found",true,"referenceOnly",true));
        var queue=org.mockito.Mockito.mock(PeerFundamentalsRefresh.class);
        org.mockito.Mockito.when(queue.request(org.mockito.ArgumentMatchers.anyMap(),org.mockito.ArgumentMatchers.any(LocalDate.class))).thenReturn("queued");
        var rows=new ExchangeHistory(jdbc,null,market,queue).peers(1L,"Technology");
        assertEquals(7,rows.size());
        assertTrue(rows.stream().allMatch(r->"queued".equals(r.get("peerRefreshStatus"))));
        org.mockito.Mockito.verify(queue,org.mockito.Mockito.times(7)).request(org.mockito.ArgumentMatchers.anyMap(),org.mockito.ArgumentMatchers.any(LocalDate.class));
        assertTrue(rows.stream().allMatch(r->Boolean.TRUE.equals(r.get("industryMember"))&&Boolean.TRUE.equals(r.get("referenceOnly"))));
        org.mockito.Mockito.verify(market,org.mockito.Mockito.never()).classifiedPeer(org.mockito.ArgumentMatchers.anyMap(),org.mockito.ArgumentMatchers.any(LocalDate.class),org.mockito.ArgumentMatchers.eq(true));
        org.mockito.Mockito.verify(market,org.mockito.Mockito.times(7)).classifiedPeer(org.mockito.ArgumentMatchers.anyMap(),org.mockito.ArgumentMatchers.any(LocalDate.class),org.mockito.ArgumentMatchers.eq(false));
        org.mockito.Mockito.verify(market,org.mockito.Mockito.never()).discoverStandingPeers(org.mockito.ArgumentMatchers.anyString(),org.mockito.ArgumentMatchers.anyString(),org.mockito.ArgumentMatchers.anyList());
    }

    @Test void incompleteIndustryRetainsContextAndDoesNotPromoteBenchmarksToDirectPeers() {
        var jdbc=org.mockito.Mockito.mock(org.springframework.jdbc.core.JdbcTemplate.class);
        var market=org.mockito.Mockito.mock(MarketAnalyticsService.class);
        var queue=org.mockito.Mockito.mock(PeerFundamentalsRefresh.class);
        var classification=Map.<String,Object>of("industryCode","IN070203001","group","Electrical Equipment","industry","Heavy Electrical Equipment","sourceUrl","https://example.com","observedOn",day);
        var self=Map.<String,Object>of("id",1L,"symbol","SYNTHETIC","isin","INE123A01012","venue","NSE");
        var direct=new HashMap<String,Object>(Map.of("symbol","DIRECT","isin","INE123A01013","venue","NSE"));
        direct.putAll(Map.of("industryCode",classification.get("industryCode"),"group",classification.get("group"),"basicIndustry",classification.get("industry"),"industrySourceUrl",classification.get("sourceUrl"),"industryObservedOn",day));
        var related=Map.<String,Object>of("symbol","RELATED","isin","INE123A01014","venue","NSE","benchmarkSourceUrl","https://example.com/bench","benchmarkObservedOn",day);
        var candidate=Map.<String,Object>of("symbol","CANDIDATE","isin","INE123A01015","venue","NSE");
        org.mockito.Mockito.when(jdbc.queryForList(org.mockito.ArgumentMatchers.contains("WHERE id=?"),org.mockito.ArgumentMatchers.eq(1L))).thenReturn(List.of(self));
        org.mockito.Mockito.when(jdbc.queryForList(org.mockito.ArgumentMatchers.contains("FROM issuer_industry_master WHERE isin=?"),org.mockito.ArgumentMatchers.eq("INE123A01012"))).thenReturn(List.of(classification));
        org.mockito.Mockito.when(jdbc.queryForList(ExchangeHistory.INDUSTRY_PEERS_SQL,"IN070203001","INE123A01012")).thenReturn(List.of(direct));
        org.mockito.Mockito.when(jdbc.queryForList(ExchangeHistory.BENCHMARK_PEERS_SQL,"INE123A01012","INE123A01012","INE123A01012")).thenReturn(List.of(related));
        org.mockito.Mockito.when(jdbc.queryForList(ExchangeHistory.INDUSTRY_CANDIDATES_SQL,"INE123A01012","Heavy Electrical Equipment","Electrical Equipment")).thenReturn(List.of(candidate));
        org.mockito.Mockito.when(queue.request(org.mockito.ArgumentMatchers.anyMap(),org.mockito.ArgumentMatchers.any(LocalDate.class))).thenReturn("queued");
        var rows=new ExchangeHistory(jdbc,null,market,queue).peers(1L);
        assertEquals(List.of("DIRECT","RELATED","CANDIDATE"),rows.stream().map(r->r.get("symbol")).toList());
        assertEquals(false,rows.get(0).get("relatedPeer"));
        assertEquals(true,rows.get(1).get("benchmarkPeer"));
        assertEquals(true,rows.get(2).get("candidatePeer"));
        assertTrue(rows.subList(1,3).stream().allMatch(r->Boolean.TRUE.equals(r.get("relatedPeer"))));
        assertTrue(rows.stream().allMatch(r->"queued".equals(r.get("peerRefreshStatus"))));
    }

    @Test void industrySqlDeduplicatesListingsAndExcludesInactiveAndUnrelatedIssuers() throws Exception {
        try(var conn=java.sql.DriverManager.getConnection("jdbc:duckdb:")) {
            try(var stmt=conn.createStatement()) {
                stmt.execute("CREATE TABLE issuer_industry_master(isin VARCHAR,basic_industry_code VARCHAR,industry_group VARCHAR,basic_industry VARCHAR,source_url VARCHAR,observed_on DATE)");
                stmt.execute("CREATE TABLE market_directory(id BIGINT,isin VARCHAR,symbol VARCHAR,venue VARCHAR,series VARCHAR,status VARCHAR,delisted_on DATE,last_seen DATE)");
                stmt.execute("INSERT INTO issuer_industry_master SELECT 'ID'||i,'CODE','Group','Industry','https://example.com',DATE '2026-12-30' FROM range(1,9) t(i)");
                stmt.execute("INSERT INTO issuer_industry_master VALUES ('WRONG','OTHER','Group','Other','https://example.com',DATE '2026-12-30')");
                stmt.execute("INSERT INTO market_directory SELECT i,'ID'||i,'SYM'||i,'NSE','EQ','ACTIVE',NULL,DATE '2026-12-30' FROM range(1,9) t(i)");
                stmt.execute("INSERT INTO market_directory VALUES (99,'ID2','SYM2B','BSE','A','ACTIVE',NULL,DATE '2026-12-30'),(100,'WRONG','WRONG','NSE','EQ','ACTIVE',NULL,DATE '2026-12-30')");
                stmt.execute("UPDATE market_directory SET status='SUSPENDED' WHERE isin='ID7'");
                stmt.execute("UPDATE market_directory SET delisted_on=DATE '2026-12-29' WHERE isin='ID8'");
            }
            try(var ps=conn.prepareStatement(ExchangeHistory.INDUSTRY_PEERS_SQL)) {
                ps.setString(1,"CODE");ps.setString(2,"ID1");
                var symbols=new ArrayList<String>();
                try(var rs=ps.executeQuery()) {while(rs.next())symbols.add(rs.getString("symbol"));}
                assertEquals(List.of("SYM2","SYM3","SYM4","SYM5","SYM6"),symbols);
            }
        }
    }

    @Test void formatsAndRenames() throws Exception {
        var n=BhavCopy.parse(NSE,day,(header+row).getBytes()).get(0);
        var b=BhavCopy.parse(BSE,day,(header+row).getBytes()).get(0);
        assertNotEquals(b.instrument(),n.instrument());
        assertEquals("A, LIMITED",n.company());
        String legacy="SYMBOL,SERIES,OPEN,HIGH,LOW,CLOSE,TOTTRDQTY,TIMESTAMP,ISIN,\nOLD,SM,10,12,9,11,100,24-DEC-2026,INE000000001,\n";
        var data=new ByteArrayOutputStream();
        try (var zip=new ZipOutputStream(data)) {
            zip.putNextEntry(new ZipEntry("file.csv")); zip.write(legacy.getBytes()); zip.closeEntry();
        }
        assertEquals(n.instrument(),BhavCopy.parse(NSE,day,data.toByteArray()).get(0).instrument());
        String old="SC_CODE,SC_TYPE,SC_NAME,SC_GROUP,OPEN,HIGH,LOW,CLOSE,NO_OF_SHRS\n500001,Q,Old,A,10,12,9,11,250\n";
        assertEquals(b.instrument(),BhavCopy.parse(BSE,day,old.getBytes()).get(0).instrument());
    }

    @Test void rejectInvalidSessions() {
        for (String body:List.of(header+row+row,header+row.replace(",12,",",8,"),header+row.replace("24,","23,"),"<html>Blocked</html>"))
            assertThrows(IOException.class,()->BhavCopy.parse(NSE,day,body.getBytes()));
    }

    @Test void rejectsWrongExchangeAndSegmentWhenPresent() throws Exception {
        String modernHeader = "Src,Sgmt," + header;
        assertEquals(1,BhavCopy.parse(NSE,day,(modernHeader+"NSE,CM,"+row).getBytes()).size());
        assertThrows(IOException.class,()->BhavCopy.parse(BSE,day,(modernHeader+"NSE,CM,"+row).getBytes()));
        assertThrows(IOException.class,()->BhavCopy.parse(NSE,day,(modernHeader+"NSE,FO,"+row).getBytes()));
        assertThrows(IOException.class,()->BhavCopy.parse(NSE,day,(modernHeader+",CM,"+row).getBytes()));
    }

    @Test void splitAndDividend() {
        var bars=new ArrayList<Map<String,Object>>();
        bars.add(new HashMap<>(Map.of("date",day.minusDays(1),"rawClose",102d)));
        bars.add(new HashMap<>(Map.of("date",day,"rawClose",50d)));
        assertTrue(ExchangeHistory.adjust(bars,Map.of(day,new ExchangeHistory.Event(2,2))));
        assertEquals(102d,bars.get(0).get("rawClose"));
        assertEquals(51d,bars.get(0).get("splitAdjustedClose"));
        assertEquals(50d,(double)bars.get(0).get("close"),1e-8);
        assertFalse(ExchangeHistory.adjust(bars,Map.of(day.minusDays(4),new ExchangeHistory.Event(2,0))));
    }

    @Test void randomizedParquetRoundTrip(@TempDir Path temp) throws Exception {
        var props=new AnalyticsProperties(); props.setLocalDir(temp.toString()); props.setSpillDir(temp.resolve("spill").toString());
        var engine=new DuckDbEngine(props);
        var lake=new HistoryLake(engine,new LocalLakeStorage(props));
        List<String> symbols=new ArrayList<>(List.of("HDFCBANK","CAMS","IDFCFIRSTB","YESBANK","OLECTRA","CUMMINSIND","THERMAX","HAL","NSDL","KPITTECH","BSEONLY","SME","DELISTED"));
        var rng=new Random(291);
        for (int i=0;i<100;i++) symbols.add("FIX"+rng.nextInt(10000000));
        try {
            List<String> paths=new ArrayList<>();
            for (int i=0;i<2;i++) {
                var rows=new ArrayList<BhavCopy.Bar>();
                for (int j=0;j<symbols.size();j++) rows.add(new BhavCopy.Bar(symbols.get(j),symbols.get(j),"EQ","","","",10,500,8,10+j+i,100));
                paths.add(lake.publish("NSE",day.plusDays(i),rows).path());
            }
            var compact=lake.compact("NSE",day.withDayOfMonth(1),paths);
            engine.shutdown();
            engine=new DuckDbEngine(props);
            lake=new HistoryLake(engine,new LocalLakeStorage(props));
            for (String key:symbols) {
                var rows=lake.read(List.of(compact.path()),key,day,day.plusDays(1));
                assertEquals(2,rows.size());
                assertEquals(11d+symbols.indexOf(key),rows.get(1).get("rawClose"));
            }
        } finally {engine.shutdown();}
    }

    @Test void offlineAnalytics() {
        var service=new MarketAnalyticsService(null,null,null,null,null,null,null);
        List<Map<String,Object>> bars=new ArrayList<>();
        for(int i=0;i<260;i++) bars.add(new HashMap<>(Map.of("date",day.minusDays(259-i).toString(),
                "rawClose",10d+i,"high",11d+i,"low",9d+i,"volume",100L)));
        ExchangeHistory.adjust(bars,Map.of());
        var result=service.exchangeAnalytics("TEST",bars,1,day.minusYears(1),true,true);
        assertEquals(244.5,result.get("sma50"));
        assertEquals(100d,result.get("rsi14"));
        assertNull(result.get("cagrPct"));
        assertNull(service.exchangeAnalytics("TEST",bars,1,day.minusYears(1),true,false).get("rsi14"));
    }
}
