package com.gyanwire.analytics.market;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SymbolResolveServiceTest {

    @Test
    void catalogHitDoesNotCallTickertape() {
        FakeCatalog catalog = new FakeCatalog(List.of(
                new NseSymbolMatcher.CatalogRow("CUMMINSIND", "Cummins India Limited", "", ""),
                new NseSymbolMatcher.CatalogRow("COALINDIA", "Coal India Limited", "", "")
        ));
        FakeTickertape tickertape = new FakeTickertape();
        SymbolResolveService service = new SymbolResolveService(catalog, tickertape, new NseSymbolMatcher());

        Map<String, Object> result = service.resolve("CUMMINSINDIA");

        assertThat(result.get("unique")).isEqualTo(true);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> matches = (List<Map<String, Object>>) result.get("matches");
        assertThat(matches.get(0).get("symbol")).isEqualTo("CUMMINSIND");
        assertThat(tickertape.calls).isEmpty();
    }

    @Test
    void emptyCatalogRewritesCumminsIndiaBeforeTickertape() {
        FakeCatalog catalog = new FakeCatalog(List.of());
        FakeTickertape tickertape = new FakeTickertape();
        tickertape.next = List.of(new TickertapeSymbolSearch.Hit("CUMMINSIND", "Cummins India Ltd", "NSE"));
        SymbolResolveService service = new SymbolResolveService(catalog, tickertape, new NseSymbolMatcher());

        Map<String, Object> result = service.resolve("CUMMINSINDIA");

        assertThat(tickertape.calls).isNotEmpty();
        assertThat(tickertape.calls.get(0)).isEqualTo("CUMMINSINDIA");
        assertThat(tickertape.calls).contains("CUMMINS INDIA");
        assertThat(result.get("unique")).isEqualTo(true);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> matches = (List<Map<String, Object>>) result.get("matches");
        assertThat(matches.get(0).get("symbol")).isEqualTo("CUMMINSIND");
        assertThat(matches.get(0).get("reason")).isEqualTo("tickertape");
    }

    @Test
    void blankQueryIsRejected() {
        SymbolResolveService service = new SymbolResolveService(
                new FakeCatalog(List.of()), new FakeTickertape(), new NseSymbolMatcher());
        assertThatThrownBy(() -> service.resolve("  "))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("1 to 80");
    }

    private static final class FakeCatalog implements SymbolResolveService.Catalog {
        private final List<NseSymbolMatcher.CatalogRow> rows;

        private FakeCatalog(List<NseSymbolMatcher.CatalogRow> rows) {
            this.rows = rows;
        }

        @Override
        public List<NseSymbolMatcher.CatalogRow> currentRows() {
            return rows;
        }

        @Override
        public List<NseSymbolMatcher.CatalogRow> fullText(String query) {
            return List.of();
        }
    }

    private static final class FakeTickertape implements SymbolResolveService.Tickertape {
        private final java.util.ArrayList<String> calls = new java.util.ArrayList<>();
        private List<TickertapeSymbolSearch.Hit> next = List.of();

        @Override
        public List<TickertapeSymbolSearch.Hit> search(String text) {
            calls.add(text);
            if ("CUMMINS INDIA".equals(text) || "CUMMINS".equals(text)) {
                return next;
            }
            return List.of();
        }
    }
}
