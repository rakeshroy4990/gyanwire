package com.gyanwire.analytics.market;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

/**
 * N-year return from adjusted prices. Missing history or a missing price stays null.
 */
public final class WindowReturn {

    /** Same lookback the price window uses: N * 365 days. */
    static final int LOOKBACK_DAYS_PER_YEAR = 365;
    static final double TRADING_DAYS_PER_YEAR = 252.0;
    /** Existing Sharpe risk-free rate used by sharpeVsRf65. */
    public static final double RISK_FREE_RATE = 0.065;

    private WindowReturn() {}

    public static boolean coversYears(LocalDate start, LocalDate end, int yearsRequested) {
        if (start == null || end == null || yearsRequested < 1 || !end.isAfter(start)) {
            return false;
        }
        long spanDays = ChronoUnit.DAYS.between(start, end);
        return spanDays >= (long) yearsRequested * LOOKBACK_DAYS_PER_YEAR;
    }

    public static Double annualizedReturnPct(
            Double firstAdjClose,
            Double lastAdjClose,
            LocalDate start,
            LocalDate end,
            long tradingDays,
            int yearsRequested) {
        if (!coversYears(start, end, yearsRequested)) {
            return null;
        }
        if (firstAdjClose == null || lastAdjClose == null || firstAdjClose <= 0 || lastAdjClose <= 0 || tradingDays <= 0) {
            return null;
        }
        double years = tradingDays / TRADING_DAYS_PER_YEAR;
        if (!(years > 0)) {
            return null;
        }
        double pct = (Math.pow(lastAdjClose / firstAdjClose, 1.0 / years) - 1.0) * 100.0;
        return Double.isFinite(pct) ? pct : null;
    }

    /** Annualized growth over the actual available window, not the requested N-year return. */
    public static Double availableHistoryReturnPct(Double firstAdjClose, Double lastAdjClose,
                                                   LocalDate start, LocalDate end, long tradingDays) {
        // Avoid annualizing a brief listing or a sparse series as long-term growth.
        if (!coversYears(start, end, 1)) return null;
        long span = ChronoUnit.DAYS.between(start, end);
        long minObservations = Math.max(200, (long) Math.floor(span * 200.0 / LOOKBACK_DAYS_PER_YEAR));
        return tradingDays >= minObservations
                ? annualizedReturnPct(firstAdjClose, lastAdjClose, start, end, tradingDays, 1)
                : null;
    }

    public static Double sharpe(Double cagrDecimal, Double annualizedVolDecimal) {
        if (cagrDecimal == null || annualizedVolDecimal == null || !(annualizedVolDecimal > 1e-6)) {
            return null;
        }
        double value = (cagrDecimal - RISK_FREE_RATE) / annualizedVolDecimal;
        return Double.isFinite(value) ? value : null;
    }

    public static boolean sameWindow(
            LocalDate stockStart,
            LocalDate stockEnd,
            LocalDate otherStart,
            LocalDate otherEnd,
            int yearsRequested) {
        if (stockStart == null || stockEnd == null || otherStart == null || otherEnd == null) {
            return false;
        }
        if (!stockStart.equals(otherStart) || !stockEnd.equals(otherEnd)) {
            return false;
        }
        return coversYears(stockStart, stockEnd, yearsRequested)
                && coversYears(otherStart, otherEnd, yearsRequested);
    }
}
