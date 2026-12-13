package com.gyanwire.stocks;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.cache.MemoryWebResponseStore;
import com.gyanwire.cache.WebResponseStore;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import static org.assertj.core.api.Assertions.assertThat;

@SpringJUnitConfig(YahooChartWiringSpringContextTest.Config.class)
class YahooChartWiringSpringContextTest {

    @Configuration
    @Import({YahooChartService.class, YahooChartController.class})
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

    @Autowired YahooChartService service;
    @Autowired YahooChartController controller;

    @Test
    void constructsTheYahooChartBeans() {
        assertThat(service).isNotNull();
        assertThat(controller).isNotNull();
    }
}
