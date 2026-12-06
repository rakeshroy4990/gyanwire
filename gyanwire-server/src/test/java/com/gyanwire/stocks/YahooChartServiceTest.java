package com.gyanwire.stocks;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class YahooChartServiceTest {

    private final YahooChartService service = new YahooChartService(new ObjectMapper());

    @Test
    void normalizesNseSuffixAndRejectsBlank() {
        assertThat(service.normalizeSymbol("hdfcbank")).isEqualTo("HDFCBANK.NS");
        assertThat(service.normalizeSymbol("^NSEI")).isEqualTo("^NSEI");
        assertThatThrownBy(() -> service.normalizeSymbol(" "))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void mapsYahooChartPayloadToBars() throws Exception {
        var node = new ObjectMapper().readTree("""
                {
                  "timestamp": [1704067200, 1704153600],
                  "indicators": {
                    "quote": [{
                      "open": [100, 101],
                      "high": [102, 103],
                      "low": [99, 100],
                      "close": [101, 102],
                      "volume": [1000, 1100]
                    }],
                    "adjclose": [{ "adjclose": [101, 102] }]
                  }
                }
                """);
        List<Map<String, Object>> bars = service.mapBars(node);
        assertThat(bars).hasSize(2);
        assertThat(bars.get(0).get("close")).isEqualTo(101.0);
        assertThat(bars.get(1).get("date")).isEqualTo("2024-01-02");
    }
}
