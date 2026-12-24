package com.gyanwire.tickertape;

import com.gyanwire.auth.security.JwtAuthenticationFilter;
import com.gyanwire.config.ApiExceptionHandler;
import com.gyanwire.research.ResearchException;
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
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = ShareHistoryController.class, excludeAutoConfiguration = SecurityAutoConfiguration.class)
@AutoConfigureMockMvc(addFilters = false)
@Import(ApiExceptionHandler.class)
class ShareHistoryControllerTest {

    @Autowired
    MockMvc mvc;

    @MockBean
    ShareHistoryService history;

    @MockBean
    JwtAuthenticationFilter jwtAuthenticationFilter;

    @Test
    void kiteHistoryReturnsSavedEvents() throws Exception {
        when(history.list(isNull(), org.mockito.ArgumentMatchers.eq("kite"), isNull())).thenReturn(List.of(
                Map.of("symbol", "INFY", "side", "buy", "quantity", 5)
        ));

        mvc.perform(get("/api/integrations/kite/history"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.events[0].symbol").value("INFY"));

        verify(history).list(isNull(), org.mockito.ArgumentMatchers.eq("kite"), isNull());
    }

    @Test
    void kiteHistoryCanFilterOneShare() throws Exception {
        when(history.list(isNull(), org.mockito.ArgumentMatchers.eq("kite"), org.mockito.ArgumentMatchers.eq("INFY")))
                .thenReturn(List.of(Map.of("symbol", "INFY", "side", "sell")));

        mvc.perform(get("/api/integrations/kite/history/INFY"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.events[0].side").value("sell"));
    }

    @Test
    void tickertapeHistoryReturnsSavedEvents() throws Exception {
        when(history.list(isNull(), org.mockito.ArgumentMatchers.eq("tickertape"), isNull())).thenReturn(List.of());

        mvc.perform(get("/api/integrations/tickertape/history"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.events").isArray());
    }

    @Test
    void signedOutHistoryIsRejected() throws Exception {
        when(history.list(isNull(), org.mockito.ArgumentMatchers.eq("kite"), isNull()))
                .thenThrow(new ResearchException("Sign in to see share history.", "AUTH_UNAUTHORIZED", 401));

        mvc.perform(get("/api/integrations/kite/history"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.errorCode").value("AUTH_UNAUTHORIZED"));
    }

    @Test
    void badShareSymbolIsRejected() throws Exception {
        mvc.perform(get("/api/integrations/kite/history/NOPE!!"))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/integrations/tickertape/history/NOPE!!"))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/integrations/kite/history/ABCDEFGHIJKLMNOP"))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/integrations/kite/history/INFY;DROP"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("VALIDATION_ERROR"));

        verify(history, never()).list(any(), any(), any());
    }
}
