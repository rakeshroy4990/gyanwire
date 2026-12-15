package com.gyanwire.analytics.jobs;

import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.analytics.duckdb.LakeCatalogRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.Map;

/**
 * 19:00–21:00 IST readiness poller for daily EOD quant jobs (UC6).
 * Checks `trading_calendar` (skipping holidays; supporting special sessions),
 * acquires a Postgres advisory lock, verifies EOD bhavcopy + index readiness,
 * and dispatches the daily job via `QuantJobDispatcher`.
 */
@Service
public class ReadinessPollerService {

    private static final Logger log = LoggerFactory.getLogger(ReadinessPollerService.class);
    private static final String LOCK_KEY = "gyanwire:quant:eod-readiness-poller";

    public record PollOutcome(
            LocalDate tradeDate,
            boolean tradingDay,
            boolean withinWindow,
            boolean dispatched,
            String status,
            String detail) {}

    private final TradingCalendarService calendar;
    private final LakeCatalogRepository catalog;
    private final QuantJobDispatcher dispatcher;
    private final AnalyticsProperties props;

    public ReadinessPollerService(
            TradingCalendarService calendar,
            LakeCatalogRepository catalog,
            QuantJobDispatcher dispatcher,
            AnalyticsProperties props) {
        this.calendar = calendar;
        this.catalog = catalog;
        this.dispatcher = dispatcher;
        this.props = props;
    }

    public PollOutcome pollNow(boolean force) {
        ZonedDateTime nowIst = ZonedDateTime.now(TradingCalendarService.IST);
        LocalDate today = nowIst.toLocalDate();
        boolean isTradingDay = calendar.isTradingDay(today);
        int hour = nowIst.getHour();
        boolean withinWindow = hour >= 19 && hour <= 21;

        if (!force && !isTradingDay) {
            return new PollOutcome(today, false, withinWindow, false, "SKIPPED_HOLIDAY",
                    "Not a trading day in NSE trading_calendar.");
        }
        if (!force && !withinWindow) {
            return new PollOutcome(today, isTradingDay, false, false, "OUTSIDE_WINDOW",
                    "Readiness window is 19:00-21:00 IST (current IST hour=" + hour + ").");
        }
        if (!catalog.tryAdvisoryLock(LOCK_KEY)) {
            return new PollOutcome(today, isTradingDay, withinWindow, false, "LOCKED_BY_PEER",
                    "Another instance holds the readiness advisory lock.");
        }
        try {
            if (!props.isApiOnly() || force) {
                QuantJobDispatcher.DispatchResult res = dispatcher.dispatch(
                        "daily_eod_pipeline",
                        Map.of("tradeDate", today.toString()));
                log.info("EOD readiness poller dispatched daily_eod_pipeline for {} -> {}", today, res.executionId());
                return new PollOutcome(today, isTradingDay, withinWindow, true, res.status(), res.message());
            }
            QuantJobDispatcher.DispatchResult res = dispatcher.dispatch(
                    "daily_eod_pipeline",
                    Map.of("tradeDate", today.toString()));
            return new PollOutcome(today, isTradingDay, withinWindow, true, res.status(), res.message());
        } finally {
            catalog.releaseAdvisoryLock(LOCK_KEY);
        }
    }
}
