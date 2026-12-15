package com.gyanwire.analytics.quant;

import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Event-driven Point-in-Time (PIT) Fundamentals Snapshot Builder.
 *
 * Strictly enforces:
 * - Zero look-ahead: only filings with `knowledgeAt <= asOfInstant` are visible.
 * - Restatements/vintages: among filings with `knowledgeAt <= asOfInstant` for the same
 *   `(symbol, periodEnd, statementType)`, selects the highest `vintage`.
 * - SEBI LODR cadence: P&L (`Q`), Balance Sheet & Cash Flow (`HY` step function), Annual (`FY`),
 *   plus separate quarterly `ShareholdingFiling` feed (promoter, pledge, FII/DII).
 */
@Service
public class FundamentalsSnapshotPitBuilder {

    public record FundamentalFiling(
            String symbol,
            LocalDate periodEnd,
            String statementType, // PL_Q, BS_HY, CF_HY, FY
            int vintage,
            Instant knowledgeAt,
            double ttmRevenueCr,
            double revenueYoyPct,
            double roePct,
            double debtToEquity,
            double opmPct,
            boolean inorganicFlag) {}

    public record ShareholdingFiling(
            String symbol,
            LocalDate quarterEnd,
            Instant knowledgeAt,
            double promoterPct,
            double promoterPledgePct,
            double fiiPct,
            double diiPct) {}

    public record PitSnapshot(
            String symbol,
            Instant asOf,
            Double ttmRevenueCr,
            Double revenueYoyPct,
            Double roePct,
            Double debtToEquity,
            Double opmPct,
            boolean inorganicFlag,
            Double promoterPct,
            Double promoterPledgePct,
            Double institutionalPct,
            int plVintageUsed,
            int bsVintageUsed) {}

    public Optional<PitSnapshot> resolveAsOf(
            String symbol,
            Instant asOf,
            List<FundamentalFiling> filings,
            List<ShareholdingFiling> shareholdingFilings) {

        // Keep only filings known on or before `asOf`, deduplicating each (periodEnd, statementType) to latest vintage
        Map<String, FundamentalFiling> latestByPeriodAndType = new HashMap<>();
        for (FundamentalFiling f : filings) {
            if (!symbol.equals(f.symbol())) continue;
            if (f.knowledgeAt().isAfter(asOf)) continue; // STRICT PIT GUARD
            String key = f.periodEnd() + "|" + f.statementType();
            FundamentalFiling prev = latestByPeriodAndType.get(key);
            if (prev == null || f.vintage() > prev.vintage()
                    || (f.vintage() == prev.vintage() && f.knowledgeAt().isAfter(prev.knowledgeAt()))) {
                latestByPeriodAndType.put(key, f);
            }
        }

        Optional<FundamentalFiling> latestPl = latestByPeriodAndType.values().stream()
                .filter(f -> "PL_Q".equals(f.statementType()) || "FY".equals(f.statementType()))
                .max(Comparator.comparing(FundamentalFiling::periodEnd)
                        .thenComparingInt(FundamentalFiling::vintage));

        // LODR Half-Yearly BS/CF step function (falls back to FY if no HY)
        Optional<FundamentalFiling> latestBs = latestByPeriodAndType.values().stream()
                .filter(f -> "BS_HY".equals(f.statementType()) || "FY".equals(f.statementType()))
                .max(Comparator.comparing(FundamentalFiling::periodEnd)
                        .thenComparingInt(FundamentalFiling::vintage));

        if (latestPl.isEmpty() && latestBs.isEmpty()) {
            return Optional.empty();
        }

        Optional<ShareholdingFiling> latestSh = shareholdingFilings.stream()
                .filter(s -> symbol.equals(s.symbol()) && !s.knowledgeAt().isAfter(asOf))
                .max(Comparator.comparing(ShareholdingFiling::quarterEnd)
                        .thenComparing(ShareholdingFiling::knowledgeAt));

        FundamentalFiling pl = latestPl.orElse(latestBs.get());
        FundamentalFiling bs = latestBs.orElse(pl);

        return Optional.of(new PitSnapshot(
                symbol,
                asOf,
                pl.ttmRevenueCr(),
                pl.revenueYoyPct(),
                bs.roePct(),
                bs.debtToEquity(),
                pl.opmPct(),
                pl.inorganicFlag(),
                latestSh.map(ShareholdingFiling::promoterPct).orElse(null),
                latestSh.map(ShareholdingFiling::promoterPledgePct).orElse(null),
                latestSh.map(s -> s.fiiPct() + s.diiPct()).orElse(null),
                pl.vintage(),
                bs.vintage()));
    }
}
