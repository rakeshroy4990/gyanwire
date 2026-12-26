package com.gyanwire.profile;

import com.gyanwire.auth.AuthService;
import com.gyanwire.persistence.FlowStore;
import com.gyanwire.research.ResearchException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ProfileServicePasswordConfirmTest {

    @Mock FlowStore store;
    @Mock AuthService authService;
    @InjectMocks ProfileService profiles;

    @Test
    void passwordlessGoogleAccountDeletesWithTypedConfirm() {
        UUID id = UUID.randomUUID();
        when(authService.hasPassword(id)).thenReturn(false);

        assertThatThrownBy(() -> profiles.deleteWithPassword(id, "", "nope"))
                .isInstanceOf(ResearchException.class)
                .extracting(ex -> ((ResearchException) ex).getErrorCode())
                .isEqualTo("CONFIRM_REQUIRED");
        verify(store, never()).deleteProfile(id);

        profiles.deleteWithPassword(id, "", "DELETE");
        verify(store).deleteProfile(id);
    }

    @Test
    void afterPasswordIsSetDeleteRequiresThatPassword() {
        UUID id = UUID.randomUUID();
        when(authService.hasPassword(id)).thenReturn(true);

        assertThatThrownBy(() -> profiles.deleteWithPassword(id, "", "DELETE"))
                .isInstanceOf(ResearchException.class)
                .extracting(ex -> ((ResearchException) ex).getErrorCode())
                .isEqualTo("CONFIRM_REQUIRED");
        verify(store, never()).deleteProfile(id);

        profiles.deleteWithPassword(id, "Secret123", null);
        verify(authService).requirePassword(id, "Secret123");
        verify(store).deleteProfile(id);
    }
}
