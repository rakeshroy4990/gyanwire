package com.gyanwire.plans;

import com.gyanwire.auth.security.JwtAuthenticationFilter;
import com.gyanwire.config.ApiExceptionHandler;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.security.servlet.SecurityAutoConfiguration;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.Map;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = StoryBriefController.class, excludeAutoConfiguration = SecurityAutoConfiguration.class)
@AutoConfigureMockMvc(addFilters = false)
@Import(ApiExceptionHandler.class)
class StoryBriefControllerTest {

    @Autowired
    MockMvc mvc;

    @MockBean
    StoryBriefService briefs;

    @MockBean
    JwtAuthenticationFilter jwtAuthenticationFilter;

    @Test
    void rejectsABlankHeadline() throws Exception {
        mvc.perform(post("/api/story-briefs")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"headline\":\"\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("VALIDATION_ERROR"));
    }

    @Test
    void returnsTheSourcedBrief() throws Exception {
        when(briefs.open(isNull(), isNull(), eq("HPCL launches a prepaid fuel card"))).thenReturn(Map.of(
                "status", "ready",
                "headline", "HPCL launches a prepaid fuel card",
                "lines", List.of(Map.of(
                        "field", "whoPays",
                        "text", "Fleet buyers pay Rs 500 for the prepaid card.",
                        "url", "https://news.example/hpcl",
                        "sentence", "Fleet buyers pay Rs 500 for the prepaid card."))));

        mvc.perform(post("/api/story-briefs")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"headline\":\"HPCL launches a prepaid fuel card\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("ready"))
                .andExpect(jsonPath("$.data.lines[0].url").value("https://news.example/hpcl"));
    }

    @Test
    void reportsAnEmptyLookup() throws Exception {
        when(briefs.open(any(), any(), any())).thenReturn(Map.of(
                "status", "empty",
                "headline", "HPCL launches a prepaid fuel card",
                "lines", List.of()));

        mvc.perform(post("/api/story-briefs")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"headline\":\"HPCL launches a prepaid fuel card\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Couldn't find other pages for this headline."))
                .andExpect(jsonPath("$.data.lines").isEmpty());
    }
}
