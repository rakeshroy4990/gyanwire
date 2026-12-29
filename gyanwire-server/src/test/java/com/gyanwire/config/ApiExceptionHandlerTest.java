package com.gyanwire.config;

import com.gyanwire.auth.AuthException;
import com.gyanwire.research.ResearchException;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.ConstraintViolationException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;

import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@ExtendWith(OutputCaptureExtension.class)
class ApiExceptionHandlerTest {

    private final ApiExceptionHandler handler = new ApiExceptionHandler();

    @Test
    void missingAccessCookieReturns401WithoutStackTrace(CapturedOutput output) {
        var request = new MockHttpServletRequest("GET", "/api/auth/me");
        var response = handler.auth(new AuthException("Not authenticated.", "AUTH_UNAUTHORIZED", 401), request);
        assertThat(response.getStatusCode().value()).isEqualTo(401);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().getErrorCode()).isEqualTo("AUTH_UNAUTHORIZED");
        assertThat(output).contains("GET /api/auth/me 401 AUTH_UNAUTHORIZED Not authenticated.")
                .doesNotContain("AuthException", "WARN");
    }

    @Test
    void invalidRefreshCookieReturns401WithoutStackTrace(CapturedOutput output) {
        var request = new MockHttpServletRequest("POST", "/api/auth/refresh");
        var response = handler.auth(new AuthException("Refresh token is invalid.", "AUTH_REFRESH_INVALID", 401), request);
        assertThat(response.getStatusCode().value()).isEqualTo(401);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().getErrorCode()).isEqualTo("AUTH_REFRESH_INVALID");
        assertThat(output).contains("POST /api/auth/refresh 401 AUTH_REFRESH_INVALID Refresh token is invalid.")
                .doesNotContain("AuthException", "WARN");
    }

    @Test
    void failedSignInStillLogsWarning(CapturedOutput output) {
        var request = new MockHttpServletRequest("POST", "/api/auth/login");
        var response = handler.auth(new AuthException("Invalid email or password", "AUTH_INVALID_CREDENTIALS", 401), request);
        assertThat(response.getStatusCode().value()).isEqualTo(401);
        assertThat(output).contains("POST /api/auth/login 401 AUTH_INVALID_CREDENTIALS", "AuthException");
    }

    @Test
    void unexpectedAuthServerFailureStillLogsStack(CapturedOutput output) {
        var request = new MockHttpServletRequest("GET", "/api/auth/me");
        var response = handler.auth(new AuthException("Unexpected failure", "AUTH_ERROR", 500), request);
        assertThat(response.getStatusCode().value()).isEqualTo(500);
        assertThat(output).contains("GET /api/auth/me 500 AUTH_ERROR", "AuthException");
    }

    @Test
    void logsTheRequestStatusCodeAndStack(CapturedOutput output) {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/ideas/collections");
        request.setQueryString("token=secret");

        handler.research(new ResearchException("Sign in to continue.", "AUTH_UNAUTHORIZED", 401), request);

        assertThat(output).contains("GET /api/ideas/collections 401 AUTH_UNAUTHORIZED Sign in to continue.");
        assertThat(output).contains("ResearchException");
        assertThat(output).doesNotContain("token=secret");
    }

    @Test
    void logsUnexpectedFailuresWithTheStack(CapturedOutput output) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/integrations/kite/refresh");
        MockHttpServletResponse response = new MockHttpServletResponse();

        handler.generic(new IllegalStateException("database offline"), request, response);

        assertThat(output).contains("POST /api/integrations/kite/refresh 500 INTERNAL_ERROR database offline");
        assertThat(output).contains("IllegalStateException: database offline");
    }

    @Test
    void logsAClosedClientOnOneLine(CapturedOutput output) {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/news/default");

        handler.clientGone(new AsyncRequestNotUsableException("ServletOutputStream failed to write"), request);

        assertThat(output).contains("GET /api/news/default 499 CLIENT_CLOSED client closed the connection");
        assertThat(output).doesNotContain("ServletOutputStream failed to write");
    }

    @Test
    void logsValidationFieldsWithoutTheRejectedValue(CapturedOutput output) throws Exception {
        MethodArgumentNotValidException invalid = mock(MethodArgumentNotValidException.class);
        LoginForm form = new LoginForm();
        form.password = "secret-password";
        org.springframework.validation.BeanPropertyBindingResult binding =
                new org.springframework.validation.BeanPropertyBindingResult(form, "body");
        binding.rejectValue("password", "NotBlank", "must not be blank");
        when(invalid.getBindingResult()).thenReturn(binding);
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/login");

        handler.invalid(invalid, request);

        assertThat(output).contains("POST /api/auth/login 400 VALIDATION_ERROR password: must not be blank");
        assertThat(output).doesNotContain("secret-password");
    }

    @Test
    void logsConstraintPathsWithoutTheInvalidValue(CapturedOutput output) {
        @SuppressWarnings("unchecked")
        ConstraintViolation<Object> violation = mock(ConstraintViolation.class);
        when(violation.getPropertyPath()).thenReturn(new javaxPath("email"));
        when(violation.getMessage()).thenReturn("must be an email");
        when(violation.getInvalidValue()).thenReturn("secret-password");
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/signup");

        handler.constraint(new ConstraintViolationException(Set.of(violation)), request);

        assertThat(output).contains("POST /api/auth/signup 400 VALIDATION_ERROR email: must be an email");
        assertThat(output).doesNotContain("secret-password");
    }

    private static final class LoginForm {
        private String password;

        public String getPassword() {
            return password;
        }

        public void setPassword(String password) {
            this.password = password;
        }
    }

    private static final class javaxPath implements jakarta.validation.Path {
        private final String text;

        private javaxPath(String text) {
            this.text = text;
        }

        @Override
        public String toString() {
            return text;
        }

        @Override
        public java.util.Iterator<Node> iterator() {
            return java.util.List.<Node>of().iterator();
        }
    }
}
