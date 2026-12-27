package com.gyanwire.analytics.jobs;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Optional;

/**
 * Authoritative NSE/BSE trading calendar (`trading_calendar` table) in `Asia/Kolkata`.
 * Handles weekday defaults, official NSE holidays, and special weekend sessions (e.g., Muhurat / Budget Day).
 */
@Service
public class TradingCalendarService {

    public static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final JdbcTemplate jdbc;

    public TradingCalendarService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public LocalDate todayIst() {
        return ZonedDateTime.now(IST).toLocalDate();
    }

    public boolean isTradingDay(LocalDate date) {
        if (date == null) return false;
        List<Boolean> rows = jdbc.query(
                "SELECT is_trading_day FROM trading_calendar WHERE trade_date = ?",
                (rs, i) -> rs.getBoolean("is_trading_day"),
                date);
        if (!rows.isEmpty()) {
            return Boolean.TRUE.equals(rows.get(0));
        }
        DayOfWeek dow = date.getDayOfWeek();
        return dow != DayOfWeek.SATURDAY && dow != DayOfWeek.SUNDAY;
    }

    public LocalDate nextTradingDay(LocalDate fromExclusive) {
        LocalDate cursor = fromExclusive.plusDays(1);
        for (int i = 0; i < 14; i++) {
            if (isTradingDay(cursor)) {
                return cursor;
            }
            cursor = cursor.plusDays(1);
        }
        return cursor;
    }

    public LocalDate previousTradingDay(LocalDate fromExclusive) {
        LocalDate cursor = fromExclusive.minusDays(1);
        for (int i = 0; i < 14; i++) {
            if (isTradingDay(cursor)) {
                return cursor;
            }
            cursor = cursor.minusDays(1);
        }
        return cursor;
    }

    public void upsertHoliday(LocalDate date, String description, boolean isSpecialSession) {
        jdbc.update("""
                INSERT INTO trading_calendar (trade_date, exchange, is_trading_day, session_type, description)
                VALUES (?, 'NSE', ?, ?, ?)
                ON CONFLICT (trade_date) DO UPDATE SET
                    is_trading_day = EXCLUDED.is_trading_day,
                    session_type = EXCLUDED.session_type,
                    description = EXCLUDED.description
                """,
                date,
                isSpecialSession,
                isSpecialSession ? "SPECIAL" : "HOLIDAY",
                description);
    }

    public Optional<LocalDate> latestTradingDayOnOrBefore(LocalDate date) {
        if (date == null) return Optional.empty();
        return isTradingDay(date) ? Optional.of(date) : Optional.of(previousTradingDay(date));
    }

    public Optional<LocalDate> latestCompletedSession(Instant observedAt) {
        if (observedAt == null) return Optional.empty();
        ZonedDateTime local = observedAt.atZone(IST);
        LocalDate day = local.toLocalDate();
        // Allow through the closing-session transition. Special days need their own schedule.
        if (local.toLocalTime().isBefore(LocalTime.of(16, 0)) || isSpecialSession(day)) {
            day = day.minusDays(1);
        }
        for (int i = 0; i < 14; i++, day = day.minusDays(1)) {
            if (isTradingDay(day)) return Optional.of(day);
        }
        return Optional.empty();
    }

    protected boolean isSpecialSession(LocalDate date) {
        return jdbc.query("SELECT session_type FROM trading_calendar WHERE trade_date = ?",
                (rs, index) -> rs.getString("session_type"), date).stream().anyMatch("SPECIAL"::equals);
    }
}
