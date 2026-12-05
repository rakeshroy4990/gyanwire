package com.gyanwire.tickertape;

import com.gyanwire.auth.security.JwtAuthenticationFilter;
import com.gyanwire.config.ApiExceptionHandler;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.security.servlet.SecurityAutoConfiguration;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.Map;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = KiteMcpController.class, excludeAutoConfiguration = SecurityAutoConfiguration.class)
@AutoConfigureMockMvc(addFilters = false)
@Import(ApiExceptionHandler.class)
class KiteMcpControllerTest {

    @Autowired
    MockMvc mvc;

    @MockBean
    KiteMcpService kite;

    @MockBean
    JwtAuthenticationFilter jwtAuthenticationFilter;

    @Test
    void readingDataUsesTheSavedCopy() throws Exception {
        when(kite.saved(org.mockito.ArgumentMatchers.isNull())).thenReturn(Map.of(
                "connected", true,
                "saved", true,
                "results", List.of()));

        mvc.perform(get("/api/integrations/kite/data"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.saved").value(true));

        verify(kite).saved(org.mockito.ArgumentMatchers.isNull());
        verify(kite, never()).data(any());
    }

    @Test
    void refreshAsksKiteForTheAccountCopy() throws Exception {
        when(kite.data(org.mockito.ArgumentMatchers.isNull())).thenReturn(Map.of(
                "connected", true,
                "stale", false,
                "results", List.of(Map.of("name", "get_holdings"))));

        mvc.perform(post("/api/integrations/kite/refresh"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.stale").value(false));

        verify(kite).data(org.mockito.ArgumentMatchers.isNull());
        verify(kite, never()).saved(any());
    }
}
