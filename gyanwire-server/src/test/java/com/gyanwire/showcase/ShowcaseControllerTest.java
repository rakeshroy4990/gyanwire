package com.gyanwire.showcase;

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

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = ShowcaseController.class, excludeAutoConfiguration = SecurityAutoConfiguration.class)
@AutoConfigureMockMvc(addFilters = false)
@Import(ApiExceptionHandler.class)
class ShowcaseControllerTest {

    @Autowired
    MockMvc mvc;

    @MockBean
    ShowcaseService showcase;

    @MockBean
    JwtAuthenticationFilter jwtAuthenticationFilter;

    @Test
    void returnsItemsWithPublicCache() throws Exception {
        when(showcase.showcase(3)).thenReturn(List.of(Map.of(
                "story", Map.of("title", "Labs told to file logs"),
                "idea", Map.of("title", "File logs for labs"),
                "steps", List.of("Call 10 labs"))));
        mvc.perform(get("/api/public/showcase"))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("public")))
                .andExpect(jsonPath("$.data.items[0].story.title").value("Labs told to file logs"))
                .andExpect(jsonPath("$.data.items[0].steps[0]").value("Call 10 labs"));
    }

    @Test
    void validatesLimit() throws Exception {
        mvc.perform(get("/api/public/showcase").param("limit", "0"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("VALIDATION_ERROR"));
        mvc.perform(get("/api/public/showcase").param("limit", "4"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("VALIDATION_ERROR"));
    }
}
