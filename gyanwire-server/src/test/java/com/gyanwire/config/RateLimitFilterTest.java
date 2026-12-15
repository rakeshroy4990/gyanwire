package com.gyanwire.config;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class RateLimitFilterTest {

    @Test
    void quotePathIsSeparateFromStrictLlmPaths() {
        assertThat(RateLimitFilter.quotePath("/api/stocks/quote")).isTrue();
        assertThat(RateLimitFilter.quotePath("/api/stocks/quote?symbol=INFY")).isTrue();
        assertThat(RateLimitFilter.quotePath("/api/stocks/chart")).isFalse();
        assertThat(RateLimitFilter.strict("/api/stocks/quote")).isFalse();
    }
}
