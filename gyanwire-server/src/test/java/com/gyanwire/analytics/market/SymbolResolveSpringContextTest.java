package com.gyanwire.analytics.market;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.tickertape.BriefJsonClient;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

@SpringJUnitConfig(SymbolResolveSpringContextTest.Config.class)
@TestPropertySource(properties = {
        "app.analytics.nse-catalog-enabled=false"
})
class SymbolResolveSpringContextTest {

    @Configuration
    @Import({
            NseSymbolMatcher.class,
            NseEquityCatalogStore.class,
            NseEquityCatalogLoader.class,
            TickertapeSymbolSearch.class,
            SymbolResolveService.class
    })
    static class Config {
        @Bean
        JdbcTemplate jdbcTemplate() {
            return mock(JdbcTemplate.class);
        }

        @Bean
        BriefJsonClient briefJsonClient() {
            return mock(BriefJsonClient.class);
        }

        @Bean
        ObjectMapper objectMapper() {
            return new ObjectMapper();
        }
    }

    @Autowired NseEquityCatalogLoader loader;
    @Autowired SymbolResolveService resolveService;
    @Autowired NseSymbolMatcher matcher;

    @Test
    void resolveBeansConstruct() {
        assertThat(loader).isNotNull();
        assertThat(resolveService).isNotNull();
        assertThat(matcher).isNotNull();
    }
}
