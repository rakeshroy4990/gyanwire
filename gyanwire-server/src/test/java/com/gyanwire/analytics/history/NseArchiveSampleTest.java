package com.gyanwire.analytics.history;

import org.apache.commons.csv.CSVFormat;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.*;
import java.util.zip.ZipFile;

import static org.junit.jupiter.api.Assertions.*;

/** Opt-in source reconciliation for the local, original NSE 2026-12-23 archive. */
@EnabledIfEnvironmentVariable(named = "NSE_ARCHIVE_SAMPLE", matches = ".+")
class NseArchiveSampleTest {
    private static final LocalDate DATE = LocalDate.of(2026, 12, 23);
    private static final Set<String> SERIES = Set.of("EQ","BE","BZ","SM","ST","SZ","BL","IL","IT","T","Z");
    private static Path sample() { return Path.of(System.getenv("NSE_ARCHIVE_SAMPLE")); }

    @Test void reconcileEverySourceRowAndZip() throws Exception {
        var bars = BhavCopy.parse(BhavCopy.Venue.NSE, DATE, Files.readAllBytes(sample()));
        Map<String,BhavCopy.Bar> byKey = new HashMap<>();
        for (var bar : bars) assertNull(byKey.put(bar.instrument(), bar));
        int total = 0, excludedSeries = 0, excludedIsin = 0, eligible = 0;
        Set<String> sourceIds = new HashSet<>();
        var format = CSVFormat.DEFAULT.builder().setHeader().setSkipHeaderRecord(true).build();
        try (var zip = new ZipFile(sample().toFile())) {
            assertEquals(1, zip.size());
            var entry = zip.entries().nextElement();
            assertEquals("BhavCopy_NSE_CM_0_0_0_20261223_F_0000.csv", entry.getName());
            try (var reader = new java.io.InputStreamReader(zip.getInputStream(entry), StandardCharsets.UTF_8);
                 var records = format.parse(reader)) {
                for (var row : records) {
                    total++;
                    assertTrue(row.isConsistent());
                    assertEquals(DATE.toString(), row.get("TradDt"));
                    assertEquals(DATE.toString(), row.get("BizDt"));
                    assertEquals("NSE", row.get("Src"));
                    assertEquals("CM", row.get("Sgmt"));
                    assertEquals("STK", row.get("FinInstrmTp"));
                    assertTrue(sourceIds.add(row.get("FinInstrmId")));
                    if (!SERIES.contains(row.get("SctySrs"))) { excludedSeries++; continue; }
                    if (!row.get("ISIN").startsWith("INE")) { excludedIsin++; continue; }
                    eligible++;
                    String key = "ISIN:"+row.get("ISIN")+":"+row.get("SctySrs");
                    var bar = byKey.remove(key);
                    assertNotNull(bar, key);
                    assertEquals(row.get("ISIN"), bar.isin());
                    assertEquals(row.get("TckrSymb").trim().toUpperCase(Locale.ROOT), bar.symbol());
                    assertEquals(row.get("SctySrs"), bar.series());
                    assertEquals(Double.parseDouble(row.get("OpnPric")), bar.open());
                    assertEquals(Double.parseDouble(row.get("HghPric")), bar.high());
                    assertEquals(Double.parseDouble(row.get("LwPric")), bar.low());
                    assertEquals(Double.parseDouble(row.get("ClsPric")), bar.close());
                    assertEquals(Long.parseLong(row.get("TtlTradgVol")), bar.volume());
                    assertTrue(bar.volume()>0 && bar.low()>0 && bar.low()<=Math.min(bar.open(),bar.close())
                            && bar.high()>=Math.max(bar.open(),bar.close()));
                }
            }
        }
        assertEquals(3765,total);
        assertEquals(285,excludedSeries);
        assertEquals(368,excludedIsin);
        assertEquals(3112,eligible);
        assertEquals(eligible,bars.size());
        assertTrue(byKey.isEmpty());
    }

    @Test void rejectWrongSessionAndVenueAndVerifyListings() throws Exception {
        byte[] bytes=Files.readAllBytes(sample());
        assertThrows(IOException.class,()->BhavCopy.parse(BhavCopy.Venue.NSE, DATE.minusDays(1), bytes));
        assertThrows(IOException.class,()->BhavCopy.parse(BhavCopy.Venue.BSE, DATE, bytes));
        var bars=BhavCopy.parse(BhavCopy.Venue.NSE,DATE,bytes);
        Set<String> symbols=new HashSet<>();
        for (var bar:bars) symbols.add(bar.symbol());
        assertTrue(symbols.containsAll(Set.of("HDFCBANK","CAMS","IDFCFIRSTB","YESBANK","OLECTRA",
                "CUMMINSIND","THERMAX","HAL","KPITTECH")));
        assertFalse(symbols.contains("NSDL"));
        assertEquals(380,bars.stream().filter(b->b.series().equals("SM")).count());
        assertEquals(84,bars.stream().filter(b->b.series().equals("ST")).count());
    }

    @Test @EnabledIfEnvironmentVariable(named = "BSE_ARCHIVE_SAMPLE",matches=".+")
    void sharedIsinDoesNotMergeExchangePrices() throws Exception {
        var ns=BhavCopy.parse(BhavCopy.Venue.NSE,DATE,Files.readAllBytes(sample()));
        var bs=BhavCopy.parse(BhavCopy.Venue.BSE,DATE,Files.readAllBytes(Path.of(System.getenv("BSE_ARCHIVE_SAMPLE"))));
        var n=ns.stream().filter(b->b.symbol().equals("HDFCBANK") && b.series().equals("EQ")).findFirst().orElseThrow();
        var b=bs.stream().filter(x->x.symbol().equals("HDFCBANK")).findFirst().orElseThrow();
        assertEquals(n.isin(),b.isin());
        assertNotEquals(n.instrument(),b.instrument());
        assertNotEquals(n.close(),b.close());
        Set<String> nKeys=new HashSet<>(); ns.forEach(x->nKeys.add(x.instrument()));
        assertTrue(bs.stream().noneMatch(x->nKeys.contains(x.instrument())));
        var nIsins=new HashSet<String>(); ns.forEach(x->nIsins.add(x.isin()));
        var bIsins=new HashSet<String>(); bs.forEach(x->bIsins.add(x.isin()));
        nIsins.retainAll(bIsins);
        assertEquals(2449,nIsins.size());
        assertTrue(bs.stream().anyMatch(x->x.symbol().equals("NSDL")));
    }
}
