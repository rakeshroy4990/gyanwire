package com.gyanwire.analytics;

import com.gyanwire.analytics.jobs.TradingCalendarService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class TradingCalendarSnapshotTest {
    @Test
    @DisplayName("05-B uses the last completed exchange session across a weekend and a holiday")
    void latestCompletedSession() {
        var calendar = new TradingCalendarService(new JdbcTemplate()) {
            @Override
            public boolean isTradingDay(LocalDate date) {
                return List.of(LocalDate.parse("2026-12-24"), LocalDate.parse("2026-12-28")).contains(date);
            }

            @Override
            protected boolean isSpecialSession(LocalDate date) {
                return false;
            }
        };

        LocalDate thursday = LocalDate.parse("2026-12-24");
        assertThat(calendar.latestCompletedSession(Instant.parse("2026-12-25T12:00:00Z"))).contains(thursday);
        assertThat(calendar.latestCompletedSession(Instant.parse("2026-12-26T06:30:00Z"))).contains(thursday);
        assertThat(calendar.latestCompletedSession(Instant.parse("2026-12-28T06:30:00Z"))).contains(thursday);
        assertThat(calendar.latestCompletedSession(Instant.parse("2026-12-28T10:30:00Z")))
                .contains(LocalDate.parse("2026-12-28"));
    }

    @Test
    @DisplayName("05-B regular Friday close remains current on a normal weekend")
    void regularWeekend() {
        var calendar = new TradingCalendarService(new JdbcTemplate()) {
            @Override
            public boolean isTradingDay(LocalDate date) {
                return date.equals(LocalDate.parse("2026-12-18"));
            }

            @Override
            protected boolean isSpecialSession(LocalDate date) {
                return false;
            }
        };
        assertThat(calendar.latestCompletedSession(Instant.parse("2026-12-19T06:30:00Z")))
                .contains(LocalDate.parse("2026-12-18"));
    }
}
