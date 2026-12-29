package com.gyanwire.config;

import com.gyanwire.actionplan.ActionPlanException;
import com.gyanwire.auth.AuthException;
import com.gyanwire.billing.BillingException;
import com.gyanwire.controller.dto.StandardApiResponse;
import com.gyanwire.research.ResearchException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.ConstraintViolationException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.util.Map;
import java.util.stream.Collectors;

@RestControllerAdvice
public class ApiExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler(AuthException.class)
    public ResponseEntity<StandardApiResponse<Object>> auth(AuthException e, HttpServletRequest request) {
        if (isExpectedSessionProbe(e, request)) {
            log.info("{} {} {} {}", requestLine(request), e.getStatus(), e.getErrorCode(), e.getMessage());
        } else {
            logFailure(request, e.getStatus(), e.getErrorCode(), e);
        }
        return ResponseEntity.status(e.getStatus())
                .body(StandardApiResponse.error(e.getMessage(), e.getErrorCode()));
    }

    // Session restoration routinely probes /me and /refresh with missing or expired cookies.
    // Preserve the 401 response and avoid a stack trace for this expected signed-out state.
    private static boolean isExpectedSessionProbe(AuthException e, HttpServletRequest request) {
        if (request == null || e.getStatus() != 401) return false;
        return ("GET".equals(request.getMethod()) && "/api/auth/me".equals(request.getRequestURI())
                && "AUTH_UNAUTHORIZED".equals(e.getErrorCode()))
                || ("POST".equals(request.getMethod()) && "/api/auth/refresh".equals(request.getRequestURI())
                && "AUTH_REFRESH_INVALID".equals(e.getErrorCode()));
    }

    @ExceptionHandler(BillingException.class)
    public ResponseEntity<StandardApiResponse<Object>> billing(BillingException e, HttpServletRequest request) {
        logFailure(request, e.getStatus(), e.getErrorCode(), e);
        return ResponseEntity.status(e.getStatus())
                .body(StandardApiResponse.error(e.getMessage(), e.getErrorCode()));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<StandardApiResponse<Object>> invalid(MethodArgumentNotValidException e, HttpServletRequest request) {
        String detail = e.getBindingResult().getFieldErrors().stream()
                .map(err -> err.getField() + ": " + err.getDefaultMessage())
                .collect(Collectors.joining("; "));
        logClient(request, 400, "VALIDATION_ERROR", detail.isBlank() ? "Check the form and try again." : detail);
        return ResponseEntity.badRequest()
                .body(StandardApiResponse.error("Check the form and try again.", "VALIDATION_ERROR"));
    }

    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<StandardApiResponse<Object>> constraint(ConstraintViolationException e, HttpServletRequest request) {
        String detail = e.getConstraintViolations().stream()
                .map(ApiExceptionHandler::violation)
                .collect(Collectors.joining("; "));
        logClient(request, 400, "VALIDATION_ERROR", detail.isBlank() ? "Check the form and try again." : detail);
        return ResponseEntity.badRequest()
                .body(StandardApiResponse.error("Check the form and try again.", "VALIDATION_ERROR"));
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<StandardApiResponse<Object>> typeMismatch(MethodArgumentTypeMismatchException e, HttpServletRequest request) {
        logClient(request, 400, "VALIDATION_ERROR", "invalid " + e.getName());
        return ResponseEntity.badRequest()
                .body(StandardApiResponse.error("Send a valid id.", "VALIDATION_ERROR"));
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<StandardApiResponse<Object>> notFound(NoResourceFoundException e, HttpServletRequest request) {
        logClient(request, 404, "NOT_FOUND", e.getResourcePath());
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(StandardApiResponse.error("That path was not found.", "NOT_FOUND"));
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<StandardApiResponse<Object>> methodNotAllowed(HttpRequestMethodNotSupportedException e, HttpServletRequest request) {
        logClient(request, 405, "METHOD_NOT_ALLOWED", e.getMethod());
        return ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED)
                .body(StandardApiResponse.error("That HTTP method is not allowed.", "METHOD_NOT_ALLOWED"));
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<StandardApiResponse<Object>> mediaType(HttpMediaTypeNotSupportedException e, HttpServletRequest request) {
        logClient(request, 415, "UNSUPPORTED_MEDIA_TYPE", String.valueOf(e.getContentType()));
        return ResponseEntity.status(HttpStatus.UNSUPPORTED_MEDIA_TYPE)
                .body(StandardApiResponse.error("Use application/json.", "UNSUPPORTED_MEDIA_TYPE"));
    }

    @ExceptionHandler(ResearchException.class)
    public ResponseEntity<StandardApiResponse<Object>> research(ResearchException e, HttpServletRequest request) {
        logFailure(request, e.getStatus(), e.getErrorCode(), e);
        return ResponseEntity.status(e.getStatus())
                .body(StandardApiResponse.error(e.getMessage(), e.getErrorCode()));
    }

    @ExceptionHandler(PlanLimitException.class)
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> limit(PlanLimitException e, HttpServletRequest request) {
        logFailure(request, 402, e.getErrorCode(), e);
        StandardApiResponse<Map<String, Object>> body = StandardApiResponse.error(e.getMessage(), e.getErrorCode());
        body.setDataObject(e.getData());
        return ResponseEntity.status(402).body(body);
    }

    @ExceptionHandler(ActionPlanException.class)
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> actionPlan(ActionPlanException e, HttpServletRequest request) {
        logFailure(request, e.getStatus(), e.getErrorCode(), e);
        StandardApiResponse<Map<String, Object>> body = StandardApiResponse.error(e.getMessage(), e.getErrorCode());
        body.setDataObject(e.getData());
        return ResponseEntity.status(e.getStatus()).body(body);
    }

    /**
     * Client left during an NDJSON stream. Nothing left to write, and the
     * content type is already application/x-ndjson so a JSON error body fails.
     */
    @ExceptionHandler(AsyncRequestNotUsableException.class)
    public void clientGone(AsyncRequestNotUsableException e, HttpServletRequest request) {
        logClient(request, 499, "CLIENT_CLOSED", "client closed the connection");
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<StandardApiResponse<Object>> generic(Exception e, HttpServletRequest request, HttpServletResponse response) {
        if (ClientDisconnect.isGone(e)) {
            logClient(request, 499, "CLIENT_CLOSED", "client closed the connection");
            return ResponseEntity.status(response.getStatus() > 0 ? response.getStatus() : 500).build();
        }
        if (response.isCommitted()) {
            log.error("{} response already started", requestLine(request), e);
            return ResponseEntity.status(response.getStatus() > 0 ? response.getStatus() : 500).build();
        }
        logFailure(request, 500, "INTERNAL_ERROR", e);
        return ResponseEntity.status(500)
                .body(StandardApiResponse.error(
                        "Something went wrong. Try again in a moment.",
                        "INTERNAL_ERROR"));
    }

    private static void logFailure(HttpServletRequest request, int status, String code, Exception error) {
        String line = "%s %d %s %s".formatted(requestLine(request), status, code, error.getMessage());
        if (status >= 500) {
            log.error(line, error);
        } else {
            log.warn(line, error);
        }
    }

    private static void logClient(HttpServletRequest request, int status, String code, String detail) {
        log.warn("{} {} {} {}", requestLine(request), status, code, detail == null ? "" : detail);
    }

    private static String requestLine(HttpServletRequest request) {
        if (request == null) return "-";
        String method = request.getMethod() == null ? "-" : request.getMethod();
        String uri = request.getRequestURI() == null ? "-" : request.getRequestURI();
        return method + " " + uri;
    }

    private static String violation(ConstraintViolation<?> violation) {
        return violation.getPropertyPath() + ": " + violation.getMessage();
    }
}
