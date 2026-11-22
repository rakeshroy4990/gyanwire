package com.gyanwire.research.engine;

import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class PublishedDatesTest {

    @Test
    void parsesRssPubDate() {
        Instant instant = PublishedDates.parse("Fri, 09 Oct 2026 10:00:00 GMT");
        assertThat(instant).isNotNull();
        assertThat(PublishedDates.label(instant.toString())).isEqualTo("9 Oct 2026");
    }

    @Test
    void parsesRssPubDateWithUsZoneAbbreviation() {
        assertThat(PublishedDates.parse("Sat, 21 Nov 2026 15:00:01 EST"))
                .isEqualTo(Instant.parse("2026-11-21T20:00:01Z"));
        assertThat(PublishedDates.parse("Tue, 07 Jul 2026 09:30:00 EDT"))
                .isEqualTo(Instant.parse("2026-07-07T13:30:00Z"));
        assertThat(PublishedDates.parse("Mon, 2 Mar 2026 08:00:00 PST"))
                .isEqualTo(Instant.parse("2026-03-02T16:00:00Z"));
        assertThat(PublishedDates.parse("Mon, 02 Mar 2026 08:00:00 UT"))
                .isEqualTo(Instant.parse("2026-03-02T08:00:00Z"));
        assertThat(PublishedDates.parse("Sat, 10 Oct 2026 07:49:45 Z"))
                .isEqualTo(Instant.parse("2026-10-10T07:49:45Z"));
    }

    @Test
    void parsesRssPubDateWithoutWeekday() {
        assertThat(PublishedDates.parse("22 Nov 2026 10:00:06 +0530"))
                .isEqualTo(Instant.parse("2026-11-22T04:30:06Z"));
    }

    @Test
    void rejectsUnknownZoneAbbreviation() {
        assertThat(PublishedDates.parse("Sat, 21 Nov 2026 15:00:01 XYZ")).isNull();
    }

    @Test
    void appliesAgeDays() {
        Map<String, Object> row = new HashMap<>();
        PublishedDates.apply(row, Instant.parse("2026-10-08T00:00:00Z"));
        assertThat(row.get("publishedLabel")).isEqualTo("8 Oct 2026");
        assertThat(((Number) row.get("ageDays")).intValue()).isGreaterThanOrEqualTo(0);
    }
}
