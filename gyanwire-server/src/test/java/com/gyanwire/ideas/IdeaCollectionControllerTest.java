package com.gyanwire.ideas;

import com.gyanwire.auth.security.AuthUserPrincipal;
import com.gyanwire.auth.security.JwtAuthenticationFilter;
import com.gyanwire.config.ApiExceptionHandler;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.security.servlet.SecurityAutoConfiguration;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Map;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = IdeaCollectionController.class, excludeAutoConfiguration = SecurityAutoConfiguration.class)
@AutoConfigureMockMvc(addFilters = false)
@Import(ApiExceptionHandler.class)
class IdeaCollectionControllerTest {

    @Autowired
    MockMvc mvc;

    @MockBean
    IdeaCollectionService collections;

    @MockBean
    JwtAuthenticationFilter jwtAuthenticationFilter;

    @AfterEach
    void clearAuth() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void createRejectsAMissingUrl() throws Exception {
        signIn();
        mvc.perform(post("/api/idea-collections")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"FDA\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void createRejectsANonHttpUrl() throws Exception {
        signIn();
        when(collections.create(any(), eq("javascript:alert(1)"), eq("FDA"), isNull(), isNull(), isNull(), isNull()))
                .thenThrow(new com.gyanwire.research.ResearchException("Send a news url.", "VALIDATION_ERROR", 400));
        mvc.perform(post("/api/idea-collections")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"url\":\"javascript:alert(1)\",\"title\":\"FDA\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void anonymousListIsUnauthorized() throws Exception {
        mvc.perform(get("/api/idea-collections"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void createStartsACollectionForTheSignedInUser() throws Exception {
        UUID userId = signIn();
        when(collections.create(eq(userId), eq("https://fda.gov/rule"), eq("FDA rule"), isNull(), isNull(), isNull(), isNull()))
                .thenReturn(Map.of(
                        "created", true,
                        "collection", Map.of("id", "col-1", "title", "FDA rule", "stage", "kept", "statusLine", "Story only")));
        mvc.perform(post("/api/idea-collections")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"url\":\"https://fda.gov/rule\",\"title\":\"FDA rule\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.created").value(true))
                .andExpect(jsonPath("$.data.collection.statusLine").value("Story only"));
    }

    @Test
    void deleteRequiresTheOwner() throws Exception {
        UUID userId = signIn();
        UUID id = UUID.randomUUID();
        when(collections.delete(userId, id)).thenReturn(Map.of("deleted", true, "id", id.toString()));
        mvc.perform(delete("/api/idea-collections/" + id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.deleted").value(true));
        verify(collections).delete(userId, id);
    }

    private UUID signIn() {
        UUID id = UUID.randomUUID();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new AuthUserPrincipal(id, "a@gyanwire.com", "user"), null));
        return id;
    }
}
