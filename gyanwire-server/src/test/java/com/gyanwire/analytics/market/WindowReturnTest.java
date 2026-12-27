package com.gyanwire.analytics.market;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;

class WindowReturnTest {

    @Test
    void fiveYearReturnUsesTheFiveYearAdjustedPrices() {
        Double tenYear = WindowReturn.annualizedReturnPct(
                100.0, 250.0, LocalDate.parse("2016-12-26"), LocalDate.parse("2026-12-24"), 2471, 10);
        Double fiveYear = WindowReturn.annualizedReturnPct(
                180.0, 250.0, LocalDate.parse("2021-12-25"), LocalDate.parse("2026-12-24"), 1235, 5);

        assertThat(tenYear).isNotNull();
        assertThat(fiveYear).isNotNull();
        assertThat(fiveYear).isNotEqualTo(tenYear);
        double expected = (Math.pow(250.0 / 180.0, 252.0 / 1235.0) - 1.0) * 100.0;
        assertThat(fiveYear).isCloseTo(expected, within(1e-6));
    }

    @Test
    void missingHistoryOrMissingAdjustedPriceIsNull() {
        assertThat(WindowReturn.coversYears(
                LocalDate.parse("2026-04-24"), LocalDate.parse("2026-12-24"), 1)).isFalse();
        assertThat(WindowReturn.annualizedReturnPct(
                100.0, 140.0, LocalDate.parse("2026-04-24"), LocalDate.parse("2026-12-24"), 160, 1))
                .isNull();
        assertThat(WindowReturn.annualizedReturnPct(
                null, 140.0, LocalDate.parse("2021-12-25"), LocalDate.parse("2026-12-24"), 1235, 5))
                .isNull();
        assertThat(WindowReturn.sharpe(null, 20.0)).isNull();
    }

    @Test
    void reportsActualAvailableHistoryWithoutInventingRequestedTenYearReturn() {
        var start = LocalDate.parse("2020-10-01");
        var end = LocalDate.parse("2026-12-24");
        assertThat(WindowReturn.annualizedReturnPct(250.0, 875.0, start, end, 1537, 10)).isNull();
        assertThat(WindowReturn.availableHistoryReturnPct(250.0, 875.0, start, end, 1537))
                .isCloseTo(22.8, org.assertj.core.data.Offset.offset(0.1));
        assertThat(WindowReturn.availableHistoryReturnPct(250.0, 875.0, start, end, 120)).isNull();
        assertThat(WindowReturn.availableHistoryReturnPct(250.0, 875.0, start, end, 300)).isNull();
        assertThat(WindowReturn.availableHistoryReturnPct(null, 875.0, start, end, 1537)).isNull();
    }

    @Test
    void sameWindowBenchmarkRejectsALongerIndexHistory() {
        assertThat(WindowReturn.sameWindow(
                LocalDate.parse("2021-12-25"), LocalDate.parse("2026-12-24"),
                LocalDate.parse("2021-12-25"), LocalDate.parse("2026-12-24"),
                5)).isTrue();
        assertThat(WindowReturn.sameWindow(
                LocalDate.parse("2021-12-25"), LocalDate.parse("2026-12-24"),
                LocalDate.parse("2016-12-26"), LocalDate.parse("2026-12-24"),
                5)).isFalse();
    }
}
