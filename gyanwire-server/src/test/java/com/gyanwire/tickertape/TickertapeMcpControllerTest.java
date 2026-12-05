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
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = TickertapeMcpController.class, excludeAutoConfiguration = SecurityAutoConfiguration.class)
@AutoConfigureMockMvc(addFilters = false)
@Import(ApiExceptionHandler.class)
class TickertapeMcpControllerTest {

    @Autowired
    MockMvc mvc;

    @MockBean
    TickertapeMcpService tickertape;

    @MockBean
    HoldingBriefService briefs;

    @MockBean
    JwtAuthenticationFilter jwtAuthenticationFilter;

    @Test
    void readingDataUsesTheSavedCopy() throws Exception {
        when(tickertape.saved(isNull())).thenReturn(Map.of(
                "connected", true,
                "saved", true,
                "results", List.of()));

        mvc.perform(get("/api/integrations/tickertape/data"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.saved").value(true));

        verify(tickertape).saved(isNull());
        verify(tickertape, never()).data(any(), any());
    }

    @Test
    void refreshAsksTickertapeForTheAccountCopy() throws Exception {
        when(tickertape.data(isNull(), isNull())).thenReturn(Map.of(
                "connected", true,
                "stale", false,
                "results", List.of(Map.of("name", "get_portfolio"))));

        mvc.perform(post("/api/integrations/tickertape/refresh"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.stale").value(false));

        verify(tickertape).data(isNull(), isNull());
    }

    @Test
    void briefAsksForPublishedTargets() throws Exception {
        when(briefs.lookup(isNull(), eq(List.of("INFY")))).thenReturn(Map.of("holdings", List.of()));

        mvc.perform(post("/api/integrations/tickertape/brief")
                        .contentType(APPLICATION_JSON)
                        .content("{\"symbols\":[\"INFY\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.holdings").isArray());

        verify(briefs).lookup(isNull(), eq(List.of("INFY")));
    }

    @Test
    void briefRejectsAnEmptySymbolList() throws Exception {
        mvc.perform(post("/api/integrations/tickertape/brief")
                        .contentType(APPLICATION_JSON)
                        .content("{\"symbols\":[]}"))
                .andExpect(status().isBadRequest());

        verify(briefs, never()).lookup(any(), any());
    }
}
