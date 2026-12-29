package com.gyanwire.analytics.history;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.analytics.duckdb.LakeStorage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

import java.net.URI;
import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ExchangeAccessGateTest {
    private JdbcTemplate jdbc;
    private TransactionTemplate transaction;
    private LakeStorage storage;
    private HistoryLake lake;
    private AnalyticsProperties props;
    private ExchangeSync sync;

    @BeforeEach
    void setup() {
        jdbc = mock(JdbcTemplate.class);
        transaction = mock(TransactionTemplate.class);
        storage = mock(LakeStorage.class);
        lake = mock(HistoryLake.class);
        props = new AnalyticsProperties();
        sync = new ExchangeSync(jdbc, transaction, storage, lake, props, new ObjectMapper());
    }

    @Test
    void unauthorizedSourceCannotQueueOrPublishEvenPilot() {
        assertThrows(IllegalStateException.class,
                () -> sync.run("pilot", LocalDate.of(2025, 12, 24), 2));
        verifyNoInteractions(jdbc, transaction, storage, lake);
    }

    @Test
    void apiModeCannotQueueOrPublishEvenWhenSourceIsAuthorized() {
        props.setRuntimeMode("api");
        sync.authorized = true;
        assertThrows(IllegalStateException.class,
                () -> sync.run("pilot", LocalDate.of(2025, 12, 24), 2));
        verifyNoInteractions(jdbc, transaction, storage, lake);
    }

    @Test
    void invalidInvocationCannotQueueOrPublish() {
        sync.authorized = true;
        LocalDate date = LocalDate.of(2025, 12, 24);
        assertThrows(IllegalArgumentException.class, () -> sync.run("unknown", date, 2));
        assertThrows(IllegalArgumentException.class, () -> sync.run("pilot", date, 0));
        assertThrows(IllegalArgumentException.class, () -> sync.run("pilot", date, 1001));
        assertThrows(IllegalArgumentException.class, () -> sync.run("pilot", LocalDate.of(9999, 1, 1), 2));
        verifyNoInteractions(jdbc, transaction, storage, lake);
    }

    @Test
    void backfillAndSyncRequirePublishedTwoVenuePilot() {
        sync.authorized = true;
        LocalDate date = LocalDate.of(2025, 12, 24);
        when(jdbc.queryForObject(anyString(), eq(Integer.class))).thenReturn(1);
        assertThrows(IllegalStateException.class, () -> sync.run("backfill", date, 10));
        assertThrows(IllegalStateException.class, () -> sync.run("sync", date, 10));
        verify(jdbc, times(2)).queryForObject(anyString(), eq(Integer.class));
        verifyNoMoreInteractions(jdbc);
        verifyNoInteractions(transaction, storage, lake);
    }

    @Test
    void modernCandidatesUseVenueSpecificArchiveNames() {
        LocalDate date = LocalDate.of(2025, 12, 24);
        var nse = BhavCopy.locations(BhavCopy.Venue.NSE, date);
        var bse = BhavCopy.locations(BhavCopy.Venue.BSE, date);
        assertEquals(1, nse.size());
        assertEquals(2, bse.size());
        assertEquals(URI.create("https://nsearchives.nseindia.com/content/cm/BhavCopy_NSE_CM_0_0_0_20251224_F_0000.csv.zip"), nse.get(0));
        assertEquals(URI.create("https://www.bseindia.com/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_20251224_F_0000.CSV"), bse.get(0));
    }

    @Test
    void legacyCandidatesUseExchangeSpecificDateFormats() {
        LocalDate date = LocalDate.of(2007, 1, 2);
        assertEquals(URI.create("https://nsearchives.nseindia.com/content/historical/EQUITIES/2007/JAN/cm02JAN2007bhav.csv.zip"),
                BhavCopy.locations(BhavCopy.Venue.NSE, date).get(0));
        assertEquals(URI.create("https://www.bseindia.com/download/BhavCopy/Equity/EQ020107_CSV.ZIP"),
                BhavCopy.locations(BhavCopy.Venue.BSE, date).get(0));
    }

    @Test
    void transitionPeriodIncludesBothFormats() {
        LocalDate date = LocalDate.of(2024, 7, 1);
        assertEquals(2, BhavCopy.locations(BhavCopy.Venue.NSE, date).size());
        assertEquals(3, BhavCopy.locations(BhavCopy.Venue.BSE, date).size());
    }
}
