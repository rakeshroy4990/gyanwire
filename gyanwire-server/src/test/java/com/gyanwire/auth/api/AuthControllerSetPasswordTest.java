package com.gyanwire.auth.api;

import com.gyanwire.auth.AuthCookieService;
import com.gyanwire.auth.AuthException;
import com.gyanwire.auth.AuthService;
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

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = AuthController.class, excludeAutoConfiguration = SecurityAutoConfiguration.class)
@AutoConfigureMockMvc(addFilters = false)
@Import(ApiExceptionHandler.class)
class AuthControllerSetPasswordTest {

    @Autowired
    MockMvc mvc;

    @MockBean
    AuthService authService;

    @MockBean
    AuthCookieService cookieService;

    @MockBean
    JwtAuthenticationFilter jwtAuthenticationFilter;

    @Test
    void setPasswordRequiresSignedInUser() throws Exception {
        when(cookieService.readAccessToken(any())).thenReturn("");
        when(authService.getCurrentUser(""))
                .thenThrow(new AuthException("Not authenticated.", "AUTH_UNAUTHORIZED", 401));

        mvc.perform(post("/api/auth/password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"password\":\"Secret123\",\"confirmPassword\":\"Secret123\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.errorCode").value("AUTH_UNAUTHORIZED"));

        verify(authService, never()).setPassword(any(), any(), any());
    }

    @Test
    void setPasswordSavesForSignedInUser() throws Exception {
        UUID userId = UUID.randomUUID();
        when(cookieService.readAccessToken(any())).thenReturn("access-jwt");
        when(authService.getCurrentUser("access-jwt")).thenReturn(publicUser(userId, false));
        when(authService.setPassword(eq(userId), eq("Secret123"), eq("Secret123")))
                .thenReturn(publicUser(userId, true));

        mvc.perform(post("/api/auth/password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"password\":\"Secret123\",\"confirmPassword\":\"Secret123\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.hasPassword").value(true))
                .andExpect(jsonPath("$.data.email").value("g@example.com"))
                .andExpect(jsonPath("$.message").value("Password saved. You can sign in with email and password."))
                .andExpect(jsonPath("$.data.password").doesNotExist())
                .andExpect(jsonPath("$.data.passwordHash").doesNotExist())
                .andExpect(jsonPath("$.data.confirmPassword").doesNotExist());

        verify(authService).setPassword(eq(userId), eq("Secret123"), eq("Secret123"));
    }

    @Test
    void setPasswordRequiresConfirmPassword() throws Exception {
        UUID userId = UUID.randomUUID();
        when(cookieService.readAccessToken(any())).thenReturn("access-jwt");
        when(authService.getCurrentUser("access-jwt")).thenReturn(publicUser(userId, false));
        when(authService.setPassword(eq(userId), eq("Secret123"), eq("")))
                .thenThrow(new AuthException("Confirm password is required.", "AUTH_VALIDATION_FAILED", 400));

        mvc.perform(post("/api/auth/password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"password\":\"Secret123\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("AUTH_VALIDATION_FAILED"));

        verify(authService).setPassword(eq(userId), eq("Secret123"), eq(""));
    }

    @Test
    void setPasswordRequiresPassword() throws Exception {
        UUID userId = UUID.randomUUID();
        when(cookieService.readAccessToken(any())).thenReturn("access-jwt");
        when(authService.getCurrentUser("access-jwt")).thenReturn(publicUser(userId, false));
        when(authService.setPassword(eq(userId), eq(""), eq("Secret123")))
                .thenThrow(new AuthException("Password is required.", "AUTH_VALIDATION_FAILED", 400));

        mvc.perform(post("/api/auth/password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"confirmPassword\":\"Secret123\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("AUTH_VALIDATION_FAILED"));
    }

    @Test
    void setPasswordMapsMismatchPolicyAndAlreadySet() throws Exception {
        UUID userId = UUID.randomUUID();
        when(cookieService.readAccessToken(any())).thenReturn("access-jwt");
        when(authService.getCurrentUser("access-jwt")).thenReturn(publicUser(userId, false));
        when(authService.setPassword(eq(userId), eq("Secret123"), eq("Other123")))
                .thenThrow(new AuthException("Passwords do not match.", "AUTH_PASSWORD_MISMATCH", 400));
        when(authService.setPassword(eq(userId), eq("password"), eq("password")))
                .thenThrow(new AuthException(
                        "Password must include at least one letter and one number.",
                        "AUTH_PASSWORD_POLICY",
                        400));
        when(authService.setPassword(eq(userId), eq("Secret123"), eq("Secret123")))
                .thenThrow(new AuthException("This account already has a password.", "AUTH_PASSWORD_ALREADY_SET", 409));

        mvc.perform(post("/api/auth/password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"password\":\"Secret123\",\"confirmPassword\":\"Other123\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("AUTH_PASSWORD_MISMATCH"));

        mvc.perform(post("/api/auth/password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"password\":\"password\",\"confirmPassword\":\"password\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("AUTH_PASSWORD_POLICY"));

        mvc.perform(post("/api/auth/password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"password\":\"Secret123\",\"confirmPassword\":\"Secret123\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("AUTH_PASSWORD_ALREADY_SET"));
    }

    @Test
    void setPasswordAcceptsConfirmAliasAndEmptyBody() throws Exception {
        UUID userId = UUID.randomUUID();
        when(cookieService.readAccessToken(any())).thenReturn("access-jwt");
        when(authService.getCurrentUser("access-jwt")).thenReturn(publicUser(userId, false));
        when(authService.setPassword(eq(userId), eq("Secret123"), eq("Secret123")))
                .thenReturn(publicUser(userId, true));
        when(authService.setPassword(eq(userId), eq(""), eq("")))
                .thenThrow(new AuthException("Password is required.", "AUTH_VALIDATION_FAILED", 400));

        mvc.perform(post("/api/auth/password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"password\":\"Secret123\",\"confirm\":\"Secret123\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.hasPassword").value(true));

        mvc.perform(post("/api/auth/password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("AUTH_VALIDATION_FAILED"));
    }

    @Test
    void meReturnsHasPasswordForSignedInUser() throws Exception {
        UUID userId = UUID.randomUUID();
        when(cookieService.readAccessToken(any())).thenReturn("access-jwt");
        when(authService.getCurrentUser("access-jwt")).thenReturn(publicUser(userId, false));

        mvc.perform(get("/api/auth/me"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.hasPassword").value(false))
                .andExpect(jsonPath("$.data.email").value("g@example.com"))
                .andExpect(jsonPath("$.data.passwordHash").doesNotExist());
    }

    @Test
    void loginWithPasswordReturnsHasPasswordWithoutSecrets() throws Exception {
        UUID userId = UUID.randomUUID();
        Map<String, Object> session = publicUser(userId, true);
        session.put("accessToken", "access-jwt");
        session.put("refreshToken", "refresh-jwt");
        session.put("expiresInSeconds", 3600L);
        session.put("refreshExpiresInSeconds", 86400L);
        when(authService.loginWithPassword("g@example.com", "Secret123")).thenReturn(session);

        mvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"EmailId\":\"g@example.com\",\"Password\":\"Secret123\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.hasPassword").value(true))
                .andExpect(jsonPath("$.data.email").value("g@example.com"))
                .andExpect(jsonPath("$.data.accessToken").doesNotExist())
                .andExpect(jsonPath("$.data.refreshToken").doesNotExist())
                .andExpect(jsonPath("$.data.password").doesNotExist())
                .andExpect(jsonPath("$.data.passwordHash").doesNotExist());
    }

    @Test
    void setPasswordAcceptsPascalCaseFields() throws Exception {
        UUID userId = UUID.randomUUID();
        when(cookieService.readAccessToken(any())).thenReturn("access-jwt");
        when(authService.getCurrentUser("access-jwt")).thenReturn(publicUser(userId, false));
        when(authService.setPassword(eq(userId), eq("Secret123"), eq("Secret123")))
                .thenReturn(publicUser(userId, true));

        mvc.perform(post("/api/auth/password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"Password\":\"Secret123\",\"ConfirmPassword\":\"Secret123\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.hasPassword").value(true));
    }

    private static Map<String, Object> publicUser(UUID userId, boolean hasPassword) {
        Map<String, Object> out = new HashMap<>();
        out.put("userId", userId);
        out.put("email", "g@example.com");
        out.put("firstName", "G");
        out.put("lastName", "User");
        out.put("username", "G User");
        out.put("role", "user");
        out.put("profilePic", "");
        out.put("hasPassword", hasPassword);
        return out;
    }
}
