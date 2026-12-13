package com.gyanwire.stocks;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.cache.MemoryWebResponseStore;
import com.gyanwire.cache.WebResponseStore;
import com.gyanwire.tickertape.BriefJsonClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class FundamentalsServiceTest {

    private final BriefJsonClient pages = mock(BriefJsonClient.class);
    private final MemoryWebResponseStore responses = new MemoryWebResponseStore();
    private FundamentalsService fundamentals;

    @BeforeEach
    void setUp() {
        fundamentals = new FundamentalsService(pages, new ObjectMapper(), responses);
    }

    @Test
    void savesALiveCopyAndServesItWhenTickertapeFails() {
        when(pages.get(anyString())).thenAnswer(invocation -> {
            String url = invocation.getArgument(0);
            if (url.contains("search?text=CAMS")) {
                return """
                        {"success":true,"data":{"searchResults":[{"sid":"CAMSsid","stock":{"info":{"ticker":"CAMS"}}}]}}
                        """;
            }
            if (url.contains("/stocks/info/")) {
                return """
                        {"success":true,"data":{"info":{"sector":"Finance","lastPrice":3200},"ratios":{"lastPrice":3200,"eps":50,"roe":18}}}
                        """;
            }
            return null;
        });

        Map<String, Object> live = fundamentals.fundamentals("cams");
        assertThat(live.get("fromCache")).isNull();
        assertThat(live.get("sector")).isEqualTo("Finance");
        assertThat(live.get("price")).isEqualTo(3200.0);

        Optional<Map<String, Object>> stored = responses.recall(
                WebResponseStore.fundamentals("CAMS"),
                new TypeReference<>() {});
        assertThat(stored).isPresent();
        assertThat(stored.get()).doesNotContainKey("fromCache");

        fundamentals.clearMemoryForTest();
        when(pages.get(anyString())).thenReturn(null);

        Map<String, Object> saved = fundamentals.fundamentals("CAMS");
        assertThat(saved.get("fromCache")).isEqualTo(true);
        assertThat(saved.get("sector")).isEqualTo("Finance");
        assertThat(saved.get("price")).isEqualTo(3200.0);
    }

    @Test
    void stillFailsWhenNothingHasBeenSaved() {
        when(pages.get(anyString())).thenReturn(null);
        assertThatThrownBy(() -> fundamentals.fundamentals("CAMS"))
                .isInstanceOf(IllegalStateException.class);
    }
}