package com.gyanwire.analytics.pipeline;

import com.gyanwire.analytics.duckdb.DuckDbEngine;
import com.gyanwire.analytics.duckdb.DuckDbQueryGuard;
import com.gyanwire.analytics.duckdb.LakeCatalogRepository;
import com.gyanwire.analytics.duckdb.LakeStorage;
import org.springframework.stereotype.Service;

import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.sql.Statement;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.HexFormat;
import java.util.List;
import java.util.Random;
import java.util.UUID;

/**
 * Builds and versions the 10-year dual-adjusted price series (`silver/prices_daily.parquet` with
 * `raw`, `split_adj`, `tr_adj` columns), macro/sector indices (`silver/macro_indices.parquet`),
 * and reference-table Parquet exports (`silver/ref_securities.parquet`, `silver/fundamentals_current.parquet`).
 */
@Service
public class HistoricalPriceBackfillService {

    public static final String DATASET_PRICES_DAILY = "silver_prices_daily";
    public static final String DATASET_MACRO_INDICES = "silver_macro_indices";
    public static final String DATASET_FUNDAMENTALS_CURRENT = "silver_fundamentals_current";
    public static final String DATASET_SANDBOX_PRICES = "silver_sandbox_prices_daily";

    public record SampleSecurity(
            String symbol,
            String isin,
            String name,
            String sector,
            String capTier,
            double basePrice,
            double annualDrift,
            double annualVol,
            double revenueCr,
            double revenueGrowthPct,
            double roePct,
            double debtToEquity,
            double opmPct,
            double promoterPct,
            boolean inorganicFlag,
            double dividendYieldPct) {}

    public static final List<SampleSecurity> NIFTY_SAMPLE_UNIVERSE = List.of(
            new SampleSecurity("RELIANCE", "INE002A01018", "Reliance Industries", "Energy", "LARGE", 1100, 0.14, 0.24, 920000, 14.5, 9.8, 0.42, 17.5, 50.3, false, 0.35),
            new SampleSecurity("TCS", "INE467B01029", "Tata Consultancy Services", "IT", "LARGE", 1850, 0.13, 0.21, 245000, 11.2, 51.4, 0.08, 25.2, 71.8, false, 1.45),
            new SampleSecurity("HDFCBANK", "INE040A01034", "HDFC Bank", "Financials", "LARGE", 820, 0.12, 0.22, 295000, 22.8, 16.4, 0.0, 41.0, 0.0, true, 1.15),
            new SampleSecurity("INFY", "INE009A01021", "Infosys", "IT", "LARGE", 720, 0.14, 0.24, 156000, 9.8, 31.8, 0.09, 21.1, 14.6, false, 2.30),
            new SampleSecurity("ICICIBANK", "INE090A01021", "ICICI Bank", "Financials", "LARGE", 420, 0.17, 0.25, 198000, 21.4, 18.6, 0.0, 44.2, 0.0, false, 0.85),
            new SampleSecurity("TRENT", "INE849A01020", "Trent Ltd", "Consumer Discretionary", "LARGE", 450, 0.34, 0.34, 14200, 46.2, 28.4, 0.32, 16.4, 37.0, false, 0.08),
            new SampleSecurity("BEL", "INE263A01024", "Bharat Electronics", "Industrials", "LARGE", 52, 0.29, 0.32, 21400, 23.6, 26.2, 0.01, 24.8, 51.1, false, 0.78),
            new SampleSecurity("HAL", "INE066F01020", "Hindustan Aeronautics", "Industrials", "LARGE", 420, 0.31, 0.33, 30800, 24.1, 27.5, 0.0, 28.4, 71.6, false, 0.82),
            new SampleSecurity("PERSISTENT", "INE262H01021", "Persistent Systems", "IT", "MID", 680, 0.30, 0.34, 10800, 22.4, 24.9, 0.06, 17.8, 31.0, false, 0.55),
            new SampleSecurity("DIXON", "INE935N01020", "Dixon Technologies", "Consumer Discretionary", "MID", 1450, 0.33, 0.38, 28600, 58.4, 25.1, 0.24, 4.3, 33.2, false, 0.05),
            new SampleSecurity("SUNPHARMA", "INE044A01036", "Sun Pharmaceutical", "Healthcare", "LARGE", 640, 0.16, 0.23, 49500, 14.8, 16.9, 0.05, 27.1, 54.5, false, 0.72),
            new SampleSecurity("BAJFINANCE", "INE296A01024", "Bajaj Finance", "Financials", "LARGE", 2400, 0.21, 0.31, 58200, 28.4, 21.8, 3.8, 54.0, 54.7, false, 0.52),
            new SampleSecurity("TITAN", "INE280A01028", "Titan Company", "Consumer Discretionary", "LARGE", 890, 0.20, 0.26, 52400, 23.1, 32.6, 0.65, 11.4, 52.9, false, 0.33),
            new SampleSecurity("KPITTECH", "INE04I401011", "KPIT Technologies", "IT", "MID", 210, 0.31, 0.37, 5400, 31.5, 31.2, 0.04, 20.4, 39.5, false, 0.45),
            new SampleSecurity("COALINDIA", "INE522F01014", "Coal India", "Energy", "LARGE", 210, 0.11, 0.27, 142000, 6.2, 46.8, 0.09, 31.5, 63.1, false, 5.40),
            new SampleSecurity("SMALLBASE", "INE999Z01099", "Micro Growth Co", "Industrials", "SMALL", 48, 0.18, 0.44, 42, 68.0, 14.0, 0.50, 12.0, 61.0, false, 0.0)
    );

    public record BackfillSummary(
            String pricesUri,
            String macroUri,
            String fundamentalsUri,
            long priceRows,
            long macroRows,
            long fundamentalRows) {}

    private final DuckDbEngine duckDb;
    private final LakeStorage storage;
    private final LakeCatalogRepository catalog;

    public HistoricalPriceBackfillService(
            DuckDbEngine duckDb,
            LakeStorage storage,
            LakeCatalogRepository catalog) {
        this.duckDb = duckDb;
        this.storage = storage;
        this.catalog = catalog;
    }

    /**
     * Generates/refreshes a deterministic 10-year dual-adjusted (`raw`, `split_adj`, `tr_adj`)
     * Indian equity dataset + macro indices (`NIFTY_500_TRI`, `INDIA_VIX`, `USDINR`, `IN10Y`)
     * + current fundamentals Parquet snapshot so UC1–UC7 work offline in local dev and CI.
     */
    public BackfillSummary ensureSampleLakeReady(int years) {
        return generateSampleLake(years, DATASET_PRICES_DAILY, DATASET_MACRO_INDICES,
                DATASET_FUNDAMENTALS_CURRENT, "silver");
    }

    public BackfillSummary ensureSandboxLakeReady(int years) {
        return generateSampleLake(years, DATASET_SANDBOX_PRICES, "silver_sandbox_macro_indices",
                "silver_sandbox_fundamentals_current", "silver/sandbox");
    }

    private BackfillSummary generateSampleLake(int years, String priceDataset, String macroDataset,
                                              String fundamentalsDataset, String root) {
        int yrs = Math.max(1, Math.min(years, 15));
        LocalDate end = LocalDate.now();
        LocalDate start = end.minusYears(yrs);
        UUID runId = catalog.startIngestionRun("backfill_10y_dual_adj", priceDataset, "seed-" + yrs + "y");
        try {
            Path pricesCsv = Files.createTempFile("prices-10y-", ".csv");
            Path pricesParquet = Files.createTempFile("prices-10y-", ".parquet");
            Path macroCsv = Files.createTempFile("macro-10y-", ".csv");
            Path macroParquet = Files.createTempFile("macro-10y-", ".parquet");
            Path fundCsv = Files.createTempFile("fund-curr-", ".csv");
            Path fundParquet = Files.createTempFile("fund-curr-", ".parquet");
            try {
                long priceRows = writeDualAdjustedPricesCsv(pricesCsv, start, end);
                long macroRows = writeMacroIndicesCsv(macroCsv, start, end);
                long fundRows = writeCurrentFundamentalsCsv(fundCsv, end);

                duckDb.executeJobSql(conn -> {
                    try (Statement st = conn.createStatement()) {
                        st.execute("COPY (SELECT * FROM read_csv_auto(" + DuckDbQueryGuard.sqlQuotePath(pricesCsv)
                                + ") ORDER BY symbol, trade_date) TO " + DuckDbQueryGuard.sqlQuotePath(pricesParquet)
                                + " (FORMAT PARQUET, COMPRESSION ZSTD, ROW_GROUP_SIZE 100000)");
                        st.execute("COPY (SELECT * FROM read_csv_auto(" + DuckDbQueryGuard.sqlQuotePath(macroCsv)
                                + ") ORDER BY index_code, trade_date) TO " + DuckDbQueryGuard.sqlQuotePath(macroParquet)
                                + " (FORMAT PARQUET, COMPRESSION ZSTD, ROW_GROUP_SIZE 100000)");
                        st.execute("COPY (SELECT * FROM read_csv_auto(" + DuckDbQueryGuard.sqlQuotePath(fundCsv)
                                + ") ORDER BY symbol) TO " + DuckDbQueryGuard.sqlQuotePath(fundParquet)
                                + " (FORMAT PARQUET, COMPRESSION ZSTD, ROW_GROUP_SIZE 100000)");
                    }
                    return null;
                });

                long pVer = catalog.findActiveDataset(priceDataset).map(d -> d.activeVersion() + 1).orElse(1L);
                String pRel = root + "/prices_daily/v" + pVer + "/prices_daily.parquet";
                String pUri = storage.publishImmutable(pricesParquet, pRel);
                catalog.upsertDatasetVersion(priceDataset, "silver", pVer, pRel, priceRows, Files.size(pricesParquet), sha256File(pricesParquet), "v1",
                        LakeCatalogRepository.DEMO_ORIGIN, "Deterministic sample backfill",
                        end.atStartOfDay(java.time.ZoneOffset.UTC).toInstant());

                long mVer = catalog.findActiveDataset(macroDataset).map(d -> d.activeVersion() + 1).orElse(1L);
                String mRel = root + "/macro_indices/v" + mVer + "/macro_indices.parquet";
                String mUri = storage.publishImmutable(macroParquet, mRel);
                catalog.upsertDatasetVersion(macroDataset, "silver", mVer, mRel, macroRows, Files.size(macroParquet), sha256File(macroParquet), "v1",
                        LakeCatalogRepository.DEMO_ORIGIN, "Deterministic sample backfill",
                        end.atStartOfDay(java.time.ZoneOffset.UTC).toInstant());

                long fVer = catalog.findActiveDataset(fundamentalsDataset).map(d -> d.activeVersion() + 1).orElse(1L);
                String fRel = root + "/fundamentals_current/v" + fVer + "/fundamentals_current.parquet";
                String fUri = storage.publishImmutable(fundParquet, fRel);
                catalog.upsertDatasetVersion(fundamentalsDataset, "silver", fVer, fRel, fundRows, Files.size(fundParquet), sha256File(fundParquet), "v1",
                        LakeCatalogRepository.DEMO_ORIGIN, "Deterministic sample backfill",
                        end.atStartOfDay(java.time.ZoneOffset.UTC).toInstant());

                catalog.finishIngestionRun(runId, "SUCCEEDED", priceRows, priceRows, 0, null);
                return new BackfillSummary(pUri, mUri, fUri, priceRows, macroRows, fundRows);
            } finally {
                Files.deleteIfExists(pricesCsv);
                Files.deleteIfExists(pricesParquet);
                Files.deleteIfExists(macroCsv);
                Files.deleteIfExists(macroParquet);
                Files.deleteIfExists(fundCsv);
                Files.deleteIfExists(fundParquet);
            }
        } catch (Exception ex) {
            catalog.finishIngestionRun(runId, "FAILED", 0, 0, 0, ex.getMessage());
            throw new IllegalStateException("10Y backfill failed: " + ex.getMessage(), ex);
        }
    }

    private long writeDualAdjustedPricesCsv(Path dest, LocalDate start, LocalDate end) throws Exception {
        StringBuilder sb = new StringBuilder(1 << 20);
        sb.append("symbol,isin,sector,cap_tier,trade_date,raw_open,raw_high,raw_low,raw_close,split_adj_close,tr_adj_close,volume,adv20_inr,circuit_locked\n");
        long rows = 0;
        for (int sIdx = 0; sIdx < NIFTY_SAMPLE_UNIVERSE.size(); sIdx++) {
            SampleSecurity sec = NIFTY_SAMPLE_UNIVERSE.get(sIdx);
            Random rng = new Random(42_000L + sIdx * 997L);
            double rawClose = sec.basePrice();
            double divFactor = 1.0;
            double dt = 1.0 / 252.0;
            double dailyDiv = sec.dividendYieldPct() / 100.0 / 252.0;
            for (LocalDate d = start; !d.isAfter(end); d = d.plusDays(1)) {
                DayOfWeek dow = d.getDayOfWeek();
                if (dow == DayOfWeek.SATURDAY || dow == DayOfWeek.SUNDAY) continue;
                double z = rng.nextGaussian();
                double ret = (sec.annualDrift() - 0.5 * sec.annualVol() * sec.annualVol()) * dt
                        + sec.annualVol() * Math.sqrt(dt) * z;
                double open = rawClose * (1.0 + 0.002 * rng.nextGaussian());
                rawClose = Math.max(5.0, rawClose * Math.exp(ret));
                double high = Math.max(open, rawClose) * (1.0 + Math.abs(0.008 * rng.nextGaussian()));
                double low = Math.min(open, rawClose) * (1.0 - Math.abs(0.008 * rng.nextGaussian()));
                divFactor *= (1.0 + dailyDiv);
                double trClose = rawClose * divFactor;
                long vol = Math.max(50_000L, (long) ((sec.capTier().equals("LARGE") ? 2_500_000 : 450_000) * (0.6 + rng.nextDouble())));
                double adv20Inr = vol * rawClose;
                sb.append(sec.symbol()).append(',')
                        .append(sec.isin()).append(',')
                        .append(sec.sector()).append(',')
                        .append(sec.capTier()).append(',')
                        .append(d).append(',')
                        .append(r2(open)).append(',')
                        .append(r2(high)).append(',')
                        .append(r2(low)).append(',')
                        .append(r2(rawClose)).append(',')
                        .append(r2(rawClose)).append(',')
                        .append(r2(trClose)).append(',')
                        .append(vol).append(',')
                        .append(r2(adv20Inr)).append(',')
                        .append("false\n");
                rows++;
            }
        }
        Files.writeString(dest, sb.toString());
        return rows;
    }

    private long writeMacroIndicesCsv(Path dest, LocalDate start, LocalDate end) throws Exception {
        StringBuilder sb = new StringBuilder(1 << 18);
        sb.append("index_code,trade_date,close_val\n");
        long rows = 0;
        Random rng = new Random(1337L);
        double niftyTri = 8500.0;
        double vix = 15.0;
        double usdinr = 66.0;
        double in10y = 7.2;
        for (LocalDate d = start; !d.isAfter(end); d = d.plusDays(1)) {
            DayOfWeek dow = d.getDayOfWeek();
            if (dow == DayOfWeek.SATURDAY || dow == DayOfWeek.SUNDAY) continue;
            niftyTri *= Math.exp(0.135 / 252.0 + (0.16 / Math.sqrt(252.0)) * rng.nextGaussian());
            vix = Math.max(10.0, Math.min(48.0, vix + 0.08 * (15.5 - vix) + 1.1 * rng.nextGaussian()));
            usdinr = Math.max(60.0, usdinr + 0.008 + 0.12 * rng.nextGaussian());
            in10y = Math.max(5.5, Math.min(8.5, in10y + 0.02 * (7.0 - in10y) + 0.03 * rng.nextGaussian()));
            sb.append("NIFTY_500_TRI,").append(d).append(',').append(r2(niftyTri)).append('\n');
            sb.append("INDIA_VIX,").append(d).append(',').append(r2(vix)).append('\n');
            sb.append("USDINR,").append(d).append(',').append(r2(usdinr)).append('\n');
            sb.append("IN10Y,").append(d).append(',').append(r2(in10y)).append('\n');
            rows += 4;
        }
        Files.writeString(dest, sb.toString());
        return rows;
    }

    private long writeCurrentFundamentalsCsv(Path dest, LocalDate asOf) throws Exception {
        StringBuilder sb = new StringBuilder();
        sb.append("symbol,isin,company_name,sector,cap_tier,as_of_date,ttm_revenue_cr,revenue_yoy_pct,roe_pct,debt_to_equity,opm_pct,promoter_holding_pct,inorganic_ma_flag,dividend_yield_pct\n");
        for (SampleSecurity s : NIFTY_SAMPLE_UNIVERSE) {
            sb.append(s.symbol()).append(',')
                    .append(s.isin()).append(',')
                    .append('"').append(s.name()).append('"').append(',')
                    .append('"').append(s.sector()).append('"').append(',')
                    .append(s.capTier()).append(',')
                    .append(asOf).append(',')
                    .append(r2(s.revenueCr())).append(',')
                    .append(r2(s.revenueGrowthPct())).append(',')
                    .append(r2(s.roePct())).append(',')
                    .append(r2(s.debtToEquity())).append(',')
                    .append(r2(s.opmPct())).append(',')
                    .append(r2(s.promoterPct())).append(',')
                    .append(s.inorganicFlag()).append(',')
                    .append(r2(s.dividendYieldPct())).append('\n');
        }
        Files.writeString(dest, sb.toString());
        return NIFTY_SAMPLE_UNIVERSE.size();
    }

    private static double r2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }

    private static String sha256File(Path path) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(Files.readAllBytes(path)));
        } catch (Exception ex) {
            return "";
        }
    }
}
