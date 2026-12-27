package com.gyanwire.analytics.market;

import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.analytics.duckdb.DuckDbEngine;
import com.gyanwire.analytics.duckdb.DuckDbQueryGuard;
import com.gyanwire.analytics.duckdb.LakeCatalogRepository;
import com.gyanwire.analytics.duckdb.LakeStorage;
import com.gyanwire.analytics.pipeline.HistoricalPriceBackfillService;
import org.springframework.stereotype.Service;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * UC2: Financial Dataset Screener (e.g., Revenue Growth > 20%) with explicit inorganic M&A flag,
 * low-base TTM revenue floor (`>= ₹100 Cr` default), ROE/Debt/OPM/Promoter filters, and
 * compliance-gated opportunity list disclosure.
 */
@Service
public class StockScreenerService {

    private static final Set<String> SORT_COLUMNS = Set.of(
            "revenue_yoy_pct", "roe_pct", "opm_pct", "ttm_revenue_cr", "debt_to_equity", "promoter_holding_pct", "dividend_yield_pct");

    public record ScreenerCriteria(
            Double minRevenueGrowthPct,
            Double minTtmRevenueCr,
            Double minRoePct,
            Double maxDebtToEquity,
            Double minOpmPct,
            Double minPromoterPct,
            Boolean excludeInorganic,
            String sector,
            String capTier,
            String sortBy,
            String sortDir,
            Integer limit) {}

    private final DuckDbEngine duckDb;
    private final LakeStorage storage;
    private final LakeCatalogRepository catalog;
    private final HistoricalPriceBackfillService backfill;
    private final AnalyticsProperties props;

    public StockScreenerService(
            DuckDbEngine duckDb,
            LakeStorage storage,
            LakeCatalogRepository catalog,
            HistoricalPriceBackfillService backfill,
            AnalyticsProperties props) {
        this.duckDb = duckDb;
        this.storage = storage;
        this.catalog = catalog;
        this.backfill = backfill;
        this.props = props;
    }

    public Map<String, Object> screen(ScreenerCriteria c) {
        return screen(c, resolveFundamentalsParquet(), null);
    }

    public Map<String, Object> screenVerified(ScreenerCriteria criteria) {
        var dataset = catalog.findVerifiedDataset(HistoricalPriceBackfillService.DATASET_FUNDAMENTALS_CURRENT);
        if (dataset.isEmpty()) return unavailable();
        Path path = storage.resolveReadablePath(dataset.get().activeUri());
        if (!Files.exists(path)) return unavailable();
        return screen(criteria, path, dataset.get());
    }

    private static Map<String, Object> unavailable() {
        return Map.of("status", "unavailable", "count", 0, "results", List.of(),
                "provenance", Map.of("origin", LakeCatalogRepository.UNKNOWN_ORIGIN),
                "disclosure", "Verified company fundamentals are unavailable.");
    }

    private Map<String, Object> screen(ScreenerCriteria c, Path fundPath, LakeCatalogRepository.ActiveDataset dataset) {
        double minRevGrowth = c.minRevenueGrowthPct() == null ? 20.0 : c.minRevenueGrowthPct();
        double minTtmRev = c.minTtmRevenueCr() == null ? 100.0 : Math.max(0.0, c.minTtmRevenueCr());
        boolean excludeInorg = c.excludeInorganic() == null || c.excludeInorganic();
        String sortCol = DuckDbQueryGuard.requireIdentifier(
                c.sortBy() == null || c.sortBy().isBlank() ? "revenue_yoy_pct" : c.sortBy(),
                SORT_COLUMNS);
        String dir = "asc".equalsIgnoreCase(c.sortDir()) ? "ASC" : "DESC";
        int lim = DuckDbQueryGuard.clampLimit(c.limit(), 100);

        StringBuilder sql = new StringBuilder("""
                SELECT symbol, isin, company_name, sector, cap_tier, as_of_date,
                       ttm_revenue_cr, revenue_yoy_pct, roe_pct, debt_to_equity,
                       opm_pct, promoter_holding_pct, inorganic_ma_flag, dividend_yield_pct
                FROM read_parquet(?)
                WHERE revenue_yoy_pct >= ?
                  AND ttm_revenue_cr >= ?
                """);
        List<Object> params = new ArrayList<>();
        params.add(fundPath.toAbsolutePath().toString());
        params.add(minRevGrowth);
        if (dataset != null) sql.append(" AND data_origin = 'VERIFIED_MARKET'");
        params.add(minTtmRev);

        if (excludeInorg) {
            sql.append(" AND inorganic_ma_flag = false");
        }
        if (c.minRoePct() != null) {
            sql.append(" AND roe_pct >= ?");
            params.add(c.minRoePct());
        }
        if (c.maxDebtToEquity() != null) {
            sql.append(" AND debt_to_equity <= ?");
            params.add(c.maxDebtToEquity());
        }
        if (c.minOpmPct() != null) {
            sql.append(" AND opm_pct >= ?");
            params.add(c.minOpmPct());
        }
        if (c.minPromoterPct() != null) {
            sql.append(" AND promoter_holding_pct >= ?");
            params.add(c.minPromoterPct());
        }
        if (c.sector() != null && !c.sector().isBlank()) {
            sql.append(" AND LOWER(sector) = LOWER(?)");
            params.add(c.sector().trim());
        }
        if (c.capTier() != null && !c.capTier().isBlank()) {
            sql.append(" AND UPPER(cap_tier) = UPPER(?)");
            params.add(c.capTier().trim());
        }
        sql.append(" ORDER BY ").append(sortCol).append(' ').append(dir);

        List<Map<String, Object>> matches = duckDb.queryRows(sql.toString(), params, lim);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("mode", "CURRENT_SNAPSHOT");
        out.put("gateAEnabled", props.isGateAEnabled());
        out.put("disclosure", "Quantitative filter output on historical/reported financial metrics. Not personalized investment advice.");
        out.put("filters", Map.of(
                "minRevenueGrowthPct", minRevGrowth,
                "minTtmRevenueCr", minTtmRev,
                "excludeInorganic", excludeInorg,
                "sortBy", sortCol,
                "sortDir", dir));
        out.put("count", matches.size());
        out.put("results", matches);
        if (dataset != null) out.put("provenance", dataset.provenance());
        return out;
    }

    private Path resolveFundamentalsParquet() {
        var active = catalog.findActiveDataset(HistoricalPriceBackfillService.DATASET_FUNDAMENTALS_CURRENT);
        if (active.isPresent()) {
            Path p = storage.resolveReadablePath(active.get().activeUri());
            if (Files.exists(p)) return p;
        }
        if (!props.isApiOnly()) {
            backfill.ensureSampleLakeReady(10);
            var seeded = catalog.findActiveDataset(HistoricalPriceBackfillService.DATASET_FUNDAMENTALS_CURRENT);
            if (seeded.isPresent()) {
                return storage.resolveReadablePath(seeded.get().activeUri());
            }
        }
        throw new IllegalStateException("Fundamentals Parquet dataset not initialized yet.");
    }
}
