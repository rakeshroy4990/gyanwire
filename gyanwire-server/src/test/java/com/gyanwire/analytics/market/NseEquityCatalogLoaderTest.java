package com.gyanwire.analytics.market;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class NseEquityCatalogLoaderTest {

    @Test
    void parseKeepsEqRowsAndDropsOtherSeries() {
        String csv = """
                SYMBOL,NAME OF COMPANY, SERIES, DATE OF LISTING, PAID UP VALUE, MARKET LOT, ISIN NUMBER, FACE VALUE
                CUMMINSIND,Cummins India Limited,EQ,29-MAR-1995,2,1,INE298A01020,2
                COALINDIA,Coal India Limited,EQ,04-NOV-2010,10,1,INE522F01014,10
                SOMETHING,Something Ltd,BE,01-JAN-2020,10,1,INE000000000,10
                """;
        List<NseEquityCatalogLoader.EquityRow> rows = NseEquityCatalogLoader.parse(csv);
        assertThat(rows).extracting(NseEquityCatalogLoader.EquityRow::symbol)
                .containsExactly("CUMMINSIND", "COALINDIA");
        assertThat(rows.get(0).companyName()).isEqualTo("Cummins India Limited");
        assertThat(rows.get(0).isin()).isEqualTo("INE298A01020");
        assertThat(rows.get(0).listedDate()).isEqualTo("1995-03-29");
    }

    @Test
    void startupKeepsACompleteCatalogWithoutDownloadingAgain() throws Exception {
        NseEquityCatalogStore store = mock(NseEquityCatalogStore.class);
        when(store.currentCount()).thenReturn(2459);
        when(store.incompleteSearchCount()).thenReturn(0);
        NseEquityCatalogLoader loader = spy(new NseEquityCatalogLoader(
                store, true, "https://example.invalid/EQUITY_L.csv"));
        doThrow(new IllegalStateException("download should not run")).when(loader).download();

        loader.ensureLoaded();

        verify(store, never()).upsert(any(), any());
        verify(store, never()).upsertAll(any(), any());
    }

    @Test
    void incompleteCatalogStillDownloadsAndSavesRows() throws Exception {
        NseEquityCatalogStore store = mock(NseEquityCatalogStore.class);
        when(store.currentCount()).thenReturn(400);
        when(store.incompleteSearchCount()).thenReturn(0);
        NseEquityCatalogLoader loader = spy(new NseEquityCatalogLoader(
                store, true, "https://example.invalid/EQUITY_L.csv"));
        doReturn("""
                SYMBOL,NAME OF COMPANY, SERIES, DATE OF LISTING, PAID UP VALUE, MARKET LOT, ISIN NUMBER, FACE VALUE
                CUMMINSIND,Cummins India Limited,EQ,29-MAR-1995,2,1,INE298A01020,2
                """).when(loader).download();

        loader.ensureLoaded();

        verify(store).upsertAll(any(), any(LocalDate.class));
    }
}
