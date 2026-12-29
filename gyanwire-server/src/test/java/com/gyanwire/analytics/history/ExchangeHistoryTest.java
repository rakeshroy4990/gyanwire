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
        org.mockito.Mockito.when(market.classifiedPeer(org.mockito.ArgumentMatchers.anyMap(),org.mockito.ArgumentMatchers.any(LocalDate.class)))
                .thenAnswer(inv->new LinkedHashMap<>(inv.<Map<String,Object>>getArgument(0)));
        var rows=new ExchangeHistory(jdbc,null,market).peers(1L,"Technology");
        assertEquals(List.of("KFINTECH","CDSL"),rows.stream().map(r->r.get("symbol")).toList());
        assertEquals(false,rows.get(0).get("relatedPeer"));
        assertEquals(true,rows.get(1).get("relatedPeer"));
        assertEquals("Registrar & transfer agency",((Map<?,?>)rows.get(0).get("peerClassification")).get("industry"));
        assertTrue(IssuerPeerGroups.classification("UNKNOWN").isEmpty());
        org.mockito.Mockito.verify(market,org.mockito.Mockito.never()).discoverStandingPeers(org.mockito.ArgumentMatchers.anyString(),org.mockito.ArgumentMatchers.anyString(),org.mockito.ArgumentMatchers.anyList());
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
