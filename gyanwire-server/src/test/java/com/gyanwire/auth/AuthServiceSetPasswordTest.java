package com.gyanwire.auth;

import com.gyanwire.persistence.postgres.model.UserEntity;
import com.gyanwire.persistence.postgres.repository.RefreshTokenRepository;
import com.gyanwire.persistence.postgres.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.lang.reflect.Field;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthServiceSetPasswordTest {

    @Mock UserRepository userRepository;
    @Mock RefreshTokenRepository refreshTokenRepository;
    @Mock JwtService jwtService;
    @Mock PasswordEncoder passwordEncoder;
    @Mock GoogleAuthClient googleAuthClient;

    @InjectMocks AuthService authService;

    @Test
    void setPasswordHashesAndSavesWhenAccountHasNone() {
        UUID id = UUID.randomUUID();
        UserEntity user = googleUser(id);
        when(userRepository.findByIdForUpdate(id)).thenReturn(Optional.of(user));
        when(passwordEncoder.encode("Secret123")).thenReturn("hashed");
        when(userRepository.save(user)).thenReturn(user);

        Map<String, Object> out = authService.setPassword(id, "Secret123", "Secret123");

        assertThat(user.getPasswordHash()).isEqualTo("hashed");
        assertThat(out.get("hasPassword")).isEqualTo(true);
        assertThat(out.get("email")).isEqualTo("g@example.com");
        assertThat(out).doesNotContainKeys("password", "passwordHash", "confirmPassword");
        verify(userRepository).findByIdForUpdate(id);
        verify(userRepository).save(user);
    }

    @Test
    void setPasswordRejectsWhenAlreadySet() {
        UUID id = UUID.randomUUID();
        UserEntity user = googleUser(id);
        user.setPasswordHash("already");
        when(userRepository.findByIdForUpdate(id)).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> authService.setPassword(id, "Secret123", "Secret123"))
                .isInstanceOf(AuthException.class)
                .extracting(ex -> ((AuthException) ex).getErrorCode())
                .isEqualTo("AUTH_PASSWORD_ALREADY_SET");
        verify(userRepository, never()).save(any());
    }

    @Test
    void setPasswordRejectsMismatch() {
        UUID id = UUID.randomUUID();
        when(userRepository.findByIdForUpdate(id)).thenReturn(Optional.of(googleUser(id)));

        assertThatThrownBy(() -> authService.setPassword(id, "Secret123", "Other123"))
                .isInstanceOf(AuthException.class)
                .extracting(ex -> ((AuthException) ex).getErrorCode())
                .isEqualTo("AUTH_PASSWORD_MISMATCH");
        verify(userRepository, never()).save(any());
    }

    @Test
    void setPasswordRejectsWeakPassword() {
        UUID id = UUID.randomUUID();
        when(userRepository.findByIdForUpdate(id)).thenReturn(Optional.of(googleUser(id)));

        assertThatThrownBy(() -> authService.setPassword(id, "short", "short"))
                .isInstanceOf(AuthException.class)
                .extracting(ex -> ((AuthException) ex).getErrorCode())
                .isEqualTo("AUTH_PASSWORD_POLICY");
        verify(userRepository, never()).save(any());
        verify(passwordEncoder, never()).encode(any());
    }

    @Test
    void setPasswordRejectsLettersOnlyAndDigitsOnly() {
        UUID id = UUID.randomUUID();
        when(userRepository.findByIdForUpdate(id)).thenReturn(Optional.of(googleUser(id)));

        assertThatThrownBy(() -> authService.setPassword(id, "password", "password"))
                .isInstanceOf(AuthException.class)
                .extracting(ex -> ((AuthException) ex).getErrorCode())
                .isEqualTo("AUTH_PASSWORD_POLICY");
        assertThatThrownBy(() -> authService.setPassword(id, "12345678", "12345678"))
                .isInstanceOf(AuthException.class)
                .extracting(ex -> ((AuthException) ex).getErrorCode())
                .isEqualTo("AUTH_PASSWORD_POLICY");
        verify(userRepository, never()).save(any());
    }

    @Test
    void setPasswordAcceptsMinimumPolicy() {
        UUID id = UUID.randomUUID();
        UserEntity user = googleUser(id);
        when(userRepository.findByIdForUpdate(id)).thenReturn(Optional.of(user));
        when(passwordEncoder.encode("Secret12")).thenReturn("hashed");
        when(userRepository.save(user)).thenReturn(user);

        Map<String, Object> out = authService.setPassword(id, "Secret12", "Secret12");

        assertThat(out.get("hasPassword")).isEqualTo(true);
        assertThat(user.getPasswordHash()).isEqualTo("hashed");
    }

    @Test
    void setPasswordRejectsMissingUser() {
        UUID id = UUID.randomUUID();
        when(userRepository.findByIdForUpdate(id)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> authService.setPassword(id, "Secret123", "Secret123"))
                .isInstanceOf(AuthException.class)
                .extracting(ex -> ((AuthException) ex).getErrorCode())
                .isEqualTo("AUTH_UNAUTHORIZED");
    }

    @Test
    void setPasswordRejectsMissingConfirm() {
        UUID id = UUID.randomUUID();
        when(userRepository.findByIdForUpdate(id)).thenReturn(Optional.of(googleUser(id)));

        assertThatThrownBy(() -> authService.setPassword(id, "Secret123", ""))
                .isInstanceOf(AuthException.class)
                .extracting(ex -> ((AuthException) ex).getErrorCode())
                .isEqualTo("AUTH_VALIDATION_FAILED");
        verify(userRepository, never()).save(any());
    }

    @Test
    void setPasswordRejectsMissingPassword() {
        UUID id = UUID.randomUUID();
        when(userRepository.findByIdForUpdate(id)).thenReturn(Optional.of(googleUser(id)));

        assertThatThrownBy(() -> authService.setPassword(id, "  ", "Secret123"))
                .isInstanceOf(AuthException.class)
                .extracting(ex -> ((AuthException) ex).getErrorCode())
                .isEqualTo("AUTH_VALIDATION_FAILED");
        assertThatThrownBy(() -> authService.setPassword(id, null, "Secret123"))
                .isInstanceOf(AuthException.class)
                .extracting(ex -> ((AuthException) ex).getErrorCode())
                .isEqualTo("AUTH_VALIDATION_FAILED");
        verify(userRepository, never()).save(any());
    }

    @Test
    void setPasswordRejectsInactiveUser() throws Exception {
        UUID id = UUID.randomUUID();
        UserEntity user = googleUser(id);
        markDeleted(user);
        when(userRepository.findByIdForUpdate(id)).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> authService.setPassword(id, "Secret123", "Secret123"))
                .isInstanceOf(AuthException.class)
                .extracting(ex -> ((AuthException) ex).getErrorCode())
                .isEqualTo("AUTH_UNAUTHORIZED");
        verify(userRepository, never()).save(any());
    }

    @Test
    void setPasswordTreatsBlankStoredHashAsUnsetAndKeepsGoogleProvider() {
        UUID id = UUID.randomUUID();
        UserEntity user = googleUser(id);
        user.setPasswordHash("  ");
        when(userRepository.findByIdForUpdate(id)).thenReturn(Optional.of(user));
        when(userRepository.findActiveById(id)).thenReturn(Optional.of(user));
        when(passwordEncoder.encode("Secret123")).thenReturn("hashed");
        when(userRepository.save(user)).thenReturn(user);

        assertThat(authService.hasPassword(id)).isFalse();

        Map<String, Object> out = authService.setPassword(id, "Secret123", "Secret123");

        assertThat(out.get("hasPassword")).isEqualTo(true);
        assertThat(user.getAuthProvider()).isEqualTo("google");
        assertThat(authService.hasPassword(id)).isTrue();
    }

    @Test
    void getCurrentUserHasPasswordComesFromStoredHash() {
        UUID id = UUID.randomUUID();
        UserEntity user = googleUser(id);
        io.jsonwebtoken.Claims claims = accessClaims(id, 1L);
        when(jwtService.parseAndValidate("access")).thenReturn(claims);
        when(userRepository.findActiveById(id)).thenReturn(Optional.of(user));

        Map<String, Object> googleMe = authService.getCurrentUser("access");
        assertThat(googleMe.get("hasPassword")).isEqualTo(false);
        assertThat(googleMe).doesNotContainKeys("password", "passwordHash");

        user.setPasswordHash("hashed");
        Map<String, Object> afterSet = authService.getCurrentUser("access");
        assertThat(afterSet.get("hasPassword")).isEqualTo(true);
    }

    @Test
    void loginWithPasswordWorksAfterGoogleUserSetsOne() {
        UUID id = UUID.randomUUID();
        UserEntity user = googleUser(id);
        when(userRepository.findByIdForUpdate(id)).thenReturn(Optional.of(user));
        when(passwordEncoder.encode("Secret123")).thenReturn("hashed");
        when(userRepository.save(user)).thenReturn(user);
        authService.setPassword(id, "Secret123", "Secret123");

        when(userRepository.findActiveByEmail("g@example.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("Secret123", "hashed")).thenReturn(true);
        when(jwtService.generateAccessToken(id, "user", 1L)).thenReturn("access");
        when(jwtService.generateRefreshToken(id, 1L)).thenReturn("refresh");
        when(jwtService.getAccessSeconds()).thenReturn(3600L);
        when(jwtService.getRefreshSeconds()).thenReturn(86400L);

        Map<String, Object> session = authService.loginWithPassword("g@example.com", "Secret123");
        assertThat(session.get("email")).isEqualTo("g@example.com");
        assertThat(session.get("hasPassword")).isEqualTo(true);
        assertThat(session).doesNotContainKeys("password", "passwordHash");
        verify(refreshTokenRepository).save(any());
    }

    @Test
    void loginWithPasswordRejectsGoogleUserUntilAPasswordIsSet() {
        UUID id = UUID.randomUUID();
        UserEntity user = googleUser(id);
        when(userRepository.findActiveByEmail("g@example.com")).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> authService.loginWithPassword("g@example.com", "Secret123"))
                .isInstanceOf(AuthException.class)
                .extracting(ex -> ((AuthException) ex).getErrorCode())
                .isEqualTo("AUTH_INVALID_CREDENTIALS");
        verify(jwtService, never()).generateAccessToken(any(), anyString(), anyLong());
    }

    @Test
    void bcryptHashFromSetPasswordLetsGoogleUserSignInWithEmail() {
        PasswordEncoder encoder = new BCryptPasswordEncoder();
        AuthService service = new AuthService(
                userRepository, refreshTokenRepository, jwtService, encoder, googleAuthClient);
        UUID id = UUID.randomUUID();
        UserEntity user = googleUser(id);
        when(userRepository.findByIdForUpdate(id)).thenReturn(Optional.of(user));
        when(userRepository.save(user)).thenReturn(user);

        service.setPassword(id, "Secret123", "Secret123");
        assertThat(user.getPasswordHash()).isNotBlank();
        assertThat(user.getPasswordHash()).isNotEqualTo("Secret123");
        assertThat(encoder.matches("Secret123", user.getPasswordHash())).isTrue();

        when(userRepository.findActiveByEmail("g@example.com")).thenReturn(Optional.of(user));
        when(jwtService.generateAccessToken(id, "user", 1L)).thenReturn("access");
        when(jwtService.generateRefreshToken(id, 1L)).thenReturn("refresh");
        when(jwtService.getAccessSeconds()).thenReturn(3600L);
        when(jwtService.getRefreshSeconds()).thenReturn(86400L);

        Map<String, Object> session = service.loginWithPassword("g@example.com", "Secret123");
        assertThat(session.get("email")).isEqualTo("g@example.com");
        assertThat(session.get("hasPassword")).isEqualTo(true);
        assertThat(session.get("accessToken")).isEqualTo("access");

        assertThatThrownBy(() -> service.loginWithPassword("g@example.com", "Wrong999"))
                .isInstanceOf(AuthException.class)
                .extracting(ex -> ((AuthException) ex).getErrorCode())
                .isEqualTo("AUTH_INVALID_CREDENTIALS");
    }

    @Test
    void requirePasswordAcceptsThePasswordJustSet() {
        PasswordEncoder encoder = new BCryptPasswordEncoder();
        AuthService service = new AuthService(
                userRepository, refreshTokenRepository, jwtService, encoder, googleAuthClient);
        UUID id = UUID.randomUUID();
        UserEntity user = googleUser(id);
        when(userRepository.findByIdForUpdate(id)).thenReturn(Optional.of(user));
        when(userRepository.save(user)).thenReturn(user);
        when(userRepository.findActiveById(id)).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> service.requirePassword(id, "Secret123"))
                .isInstanceOf(AuthException.class)
                .extracting(ex -> ((AuthException) ex).getErrorCode())
                .isEqualTo("AUTH_PASSWORDLESS");

        service.setPassword(id, "Secret123", "Secret123");
        service.requirePassword(id, "Secret123");
        assertThat(service.hasPassword(id)).isTrue();
    }

    private static io.jsonwebtoken.Claims accessClaims(UUID id, long tokenVersion) {
        io.jsonwebtoken.Claims claims = org.mockito.Mockito.mock(io.jsonwebtoken.Claims.class);
        when(claims.getSubject()).thenReturn(id.toString());
        when(claims.get("tokenType")).thenReturn("access");
        when(claims.get("tokenVersion")).thenReturn(tokenVersion);
        return claims;
    }

    private static void markDeleted(UserEntity user) throws Exception {
        Field deletedAt = UserEntity.class.getDeclaredField("deletedAt");
        deletedAt.setAccessible(true);
        deletedAt.set(user, Instant.now());
    }

    private static UserEntity googleUser(UUID id) {
        UserEntity user = new UserEntity();
        user.setId(id);
        user.setEmail("g@example.com");
        user.setFirstName("G");
        user.setLastName("User");
        user.setAuthProvider("google");
        user.setRole("user");
        user.setTokenVersion(1L);
        return user;
    }
}
