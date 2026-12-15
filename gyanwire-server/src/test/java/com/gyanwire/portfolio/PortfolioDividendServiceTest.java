package com.gyanwire.portfolio;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PortfolioDividendServiceTest {

    @Mock PortfolioDividendStore store;
    @InjectMocks PortfolioDividendService service;

    @Test
    void loadsEmptyPayloadWhenNothingSaved() {
        UUID user = UUID.randomUUID();
        when(store.load(user, "kite")).thenReturn(Optional.empty());
        Map<String, Object> body = service.load(user, "kite");
        assertThat(body.get("dividends")).isEqualTo(Map.of());
        assertThat(body.get("totalYearly")).isEqualTo(0);
    }

    @Test
    void savesQuantityTimesPerShareRowsAndTotal() {
        UUID user = UUID.randomUUID();
        Map<String, Object> saved = service.save(user, "Kite", Map.of(
                "dividends", Map.of(
                        "INFY", Map.of("quantity", 10, "perShare", 18, "yearly", 180),
                        "TCS", Map.of("quantity", 5, "perShare", 20, "yearly", 100)
                ),
                "dividendPerShare", Map.of("INFY", 18, "TCS", 20)
        ));
        assertThat(saved.get("totalYearly")).isEqualTo(280.0);
        ArgumentCaptor<Map<String, Object>> captor = ArgumentCaptor.forClass(Map.class);
        verify(store).save(eq(user), eq("kite"), captor.capture());
        assertThat(captor.getValue().get("totalYearly")).isEqualTo(280.0);
    }

    @Test
    void rejectsUnknownBrokerAndMissingUser() {
        assertThatThrownBy(() -> service.load(UUID.randomUUID(), "zerodha"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.load(null, "kite"))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
