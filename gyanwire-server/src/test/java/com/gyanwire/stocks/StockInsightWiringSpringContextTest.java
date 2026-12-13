package com.gyanwire.stocks;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.cache.MemoryWebResponseStore;
import com.gyanwire.cache.WebResponseStore;
import com.gyanwire.tickertape.BriefJsonClient;
import com.gyanwire.tickertape.HttpBriefJsonClient;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import static org.assertj.core.api.Assertions.assertThat;

@SpringJUnitConfig(StockInsightWiringSpringContextTest.Config.class)
class StockInsightWiringSpringContextTest {

    @Configuration
    @Import({
            StockInsightService.class,
            StockInsightController.class,
            YahooChartService.class,
            HttpBriefJsonClient.class
    })
    static class Config {
        @Bean
        ObjectMapper objectMapper() {
            return new ObjectMapper();
        }

        @Bean
        WebResponseStore webResponseStore() {
            return new MemoryWebResponseStore();
        }
    }

    @Autowired StockInsightService service;
    @Autowired StockInsightController controller;
    @Autowired BriefJsonClient pages;

    @Test
    void constructsTheStockInsightBeans() {
        assertThat(service).isNotNull();
        assertThat(controller).isNotNull();
        assertThat(pages).isNotNull();
    }
}
