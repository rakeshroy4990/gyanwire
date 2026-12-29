package com.gyanwire.analytics.history;

import org.apache.commons.csv.CSVFormat;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

import java.io.StringReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

/** Opt-in validation of the original, locally supplied BSE 2026-12-23 file. */
@EnabledIfEnvironmentVariable(named = "BSE_ARCHIVE_SAMPLE", matches = ".+")
class BseArchiveSampleTest {
    private static final LocalDate DATE = LocalDate.of(2026, 12, 23);

    @Test void reconcileEverySourceRow() throws Exception {
        byte[] bytes = Files.readAllBytes(Path.of(System.getenv("BSE_ARCHIVE_SAMPLE")));
        var bars = BhavCopy.parse(BhavCopy.Venue.BSE, DATE, bytes);
        Map<String, BhavCopy.Bar> byCode = new HashMap<>();
        for (var bar : bars) assertNull(byCode.put(bar.code(), bar), "duplicate parsed code");
        var format = CSVFormat.DEFAULT.builder().setHeader().setSkipHeaderRecord(true).build();
        int total = 0, excluded = 0, eligible = 0;
        Set<String> codes = new java.util.HashSet<>();
        try (var records = format.parse(new StringReader(new String(bytes, StandardCharsets.UTF_8)))) {
            for (var row : records) {
                total++;
                assertTrue(row.isConsistent(), "inconsistent record " + total);
                assertEquals(DATE.toString(), row.get("TradDt"));
                assertEquals("BSE", row.get("Src"));
                assertEquals("CM", row.get("Sgmt"));
                assertEquals("STK", row.get("FinInstrmTp"));
                String code = row.get("FinInstrmId");
                assertTrue(codes.add(code), "duplicate source code " + code);
                if (!row.get("ISIN").startsWith("INE")) {
                    excluded++;
                    assertFalse(byCode.containsKey(code));
                    continue;
                }
                eligible++;
                var bar = byCode.remove(code);
                assertNotNull(bar, code);
                assertEquals("CODE:" + code, bar.instrument());
                assertEquals(row.get("ISIN"), bar.isin());
                assertEquals(row.get("TckrSymb").trim().toUpperCase(Locale.ROOT), bar.symbol());
                assertEquals(row.get("SctySrs"), bar.series());
                assertEquals(Double.parseDouble(row.get("OpnPric")), bar.open());
                assertEquals(Double.parseDouble(row.get("HghPric")), bar.high());
                assertEquals(Double.parseDouble(row.get("LwPric")), bar.low());
                assertEquals(Double.parseDouble(row.get("ClsPric")), bar.close());
                assertEquals(Long.parseLong(row.get("TtlTradgVol")), bar.volume());
                assertTrue(bar.volume() > 0 && bar.low() > 0 && bar.low() <= Math.min(bar.open(), bar.close())
                        && bar.high() >= Math.max(bar.open(), bar.close()));
            }
        }
        assertEquals(5011, total);
        assertEquals(342, excluded);
        assertEquals(4669, eligible);
        assertEquals(eligible, bars.size());
        assertTrue(byCode.isEmpty());
    }

    @Test void rejectWrongDateAndVerifyRequestedStocks() throws Exception {
        byte[] bytes = Files.readAllBytes(Path.of(System.getenv("BSE_ARCHIVE_SAMPLE")));
        assertThrows(java.io.IOException.class, () -> BhavCopy.parse(BhavCopy.Venue.BSE, DATE.minusDays(1), bytes));
        var bars = BhavCopy.parse(BhavCopy.Venue.BSE, DATE, bytes);
        var symbols = new java.util.HashSet<String>();
        for (var bar : bars) symbols.add(bar.symbol());
        assertTrue(symbols.containsAll(Set.of("HDFCBANK", "CAMS", "IDFCFIRSTB", "YESBANK", "OLECTRA",
                "CUMMINSIND", "THERMAX", "HAL", "NSDL", "KPITTECH")));
        assertTrue(bars.stream().anyMatch(bar -> bar.series().equals("M")));
        assertTrue(bars.stream().anyMatch(bar -> bar.series().equals("MT")));
    }
}
