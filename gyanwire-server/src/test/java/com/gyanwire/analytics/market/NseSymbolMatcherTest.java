package com.gyanwire.analytics.market;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class NseSymbolMatcherTest {

    private static final List<NseSymbolMatcher.CatalogRow> ROWS = List.of(
            row("CUMMINSIND", "Cummins India Limited"),
            row("COALINDIA", "Coal India Limited"),
            row("HDFCBANK", "HDFC Bank Limited"),
            row("SBIN", "State Bank of India"),
            row("TMCV", "Tata Motors Limited"),
            row("TMPV", "Tata Motors Passenger Vehicles Limited"),
            row("LT", "Larsen & Toubro Limited")
    );

    private final NseSymbolMatcher matcher = new NseSymbolMatcher();

    @Test
    void cumminsIndiaCompactNameResolvesToCumminsind() {
        NseSymbolMatcher.ResolveResult result = matcher.resolve("CUMMINSINDIA", ROWS);
        assertThat(result.unique()).isTrue();
        assertThat(result.matches()).hasSize(1);
        assertThat(result.matches().get(0).symbol()).isEqualTo("CUMMINSIND");
        assertThat(result.matches().get(0).companyName()).isEqualTo("Cummins India Limited");
        assertThat(result.matches().get(0).reason()).isEqualTo("name_prefix");
        assertThat(result.matches().get(0).score()).isEqualTo(90);
    }

    @Test
    void spacedCompanyNameResolvesToCumminsind() {
        NseSymbolMatcher.ResolveResult result = matcher.resolve("Cummins India", ROWS);
        assertThat(result.unique()).isTrue();
        assertThat(result.matches().get(0).symbol()).isEqualTo("CUMMINSIND");
        assertThat(result.matches().get(0).reason()).isEqualTo("exact_compact_name");
        assertThat(result.matches().get(0).score()).isEqualTo(95);
    }

    @Test
    void shortCompanyCoreNameResolvesToCumminsind() {
        NseSymbolMatcher.ResolveResult result = matcher.resolve("CUMMINS", ROWS);
        assertThat(result.unique()).isTrue();
        assertThat(result.matches().get(0).symbol()).isEqualTo("CUMMINSIND");
        assertThat(result.matches().get(0).score()).isEqualTo(95);
    }

    @Test
    void exactTickerStaysExact() {
        NseSymbolMatcher.ResolveResult result = matcher.resolve("CUMMINSIND", ROWS);
        assertThat(result.unique()).isTrue();
        assertThat(result.matches().get(0).symbol()).isEqualTo("CUMMINSIND");
        assertThat(result.matches().get(0).reason()).isEqualTo("exact_symbol");
        assertThat(result.matches().get(0).score()).isEqualTo(100);
    }

    @Test
    void coalIndiaIsExactSymbolAndIsNotRewrittenToCoal() {
        NseSymbolMatcher.ResolveResult result = matcher.resolve("COALINDIA", ROWS);
        assertThat(result.unique()).isTrue();
        assertThat(result.matches().get(0).symbol()).isEqualTo("COALINDIA");
        assertThat(result.matches().get(0).reason()).isEqualTo("exact_symbol");
        assertThat(result.matches()).noneMatch(match -> "COAL".equals(match.symbol()));
    }

    @Test
    void hdfcBankCompactQueryEqualsSymbol() {
        NseSymbolMatcher.ResolveResult result = matcher.resolve("HDFC Bank", ROWS);
        assertThat(result.unique()).isTrue();
        assertThat(result.matches().get(0).symbol()).isEqualTo("HDFCBANK");
        assertThat(result.matches().get(0).score()).isEqualTo(100);
    }

    @Test
    void tataMotorsIsAmbiguousBetweenTmcvAndTmpv() {
        NseSymbolMatcher.ResolveResult result = matcher.resolve("Tata Motors", ROWS);
        assertThat(result.unique()).isFalse();
        assertThat(result.matches()).extracting(NseSymbolMatcher.Match::symbol)
                .containsExactly("TMCV", "TMPV");
        assertThat(result.matches().get(0).score()).isEqualTo(95);
        assertThat(result.matches().get(1).score()).isEqualTo(90);
    }

    @Test
    void sbinResolvesToStateBankOfIndia() {
        NseSymbolMatcher.ResolveResult result = matcher.resolve("SBIN", ROWS);
        assertThat(result.unique()).isTrue();
        assertThat(result.matches().get(0).symbol()).isEqualTo("SBIN");
        assertThat(result.matches().get(0).companyName()).isEqualTo("State Bank of India");
    }

    @Test
    void nsSuffixIsStrippedBeforeExactMatch() {
        NseSymbolMatcher.ResolveResult result = matcher.resolve("cumminsind.ns", ROWS);
        assertThat(result.unique()).isTrue();
        assertThat(result.matches().get(0).symbol()).isEqualTo("CUMMINSIND");
    }

    private static NseSymbolMatcher.CatalogRow row(String symbol, String name) {
        return new NseSymbolMatcher.CatalogRow(
                symbol,
                name,
                NseNameNormalizer.compact(name),
                NseNameNormalizer.core(name));
    }
}
