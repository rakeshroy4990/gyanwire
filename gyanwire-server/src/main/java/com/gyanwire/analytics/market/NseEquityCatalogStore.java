package com.gyanwire.analytics.market;

import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.sql.Date;
import java.time.LocalDate;
import java.util.List;

/** Reads and writes the NSE EQ symbol catalog in Postgres. */
@Component
public class NseEquityCatalogStore implements SymbolResolveService.Catalog {

    private final JdbcTemplate jdbc;
    private final NseEquityCatalogLoader loader;

    public NseEquityCatalogStore(JdbcTemplate jdbc, @Lazy NseEquityCatalogLoader loader) {
        this.jdbc = jdbc;
        this.loader = loader;
    }

    @Override
    public List<NseSymbolMatcher.CatalogRow> currentRows() {
        loader.ensureLoaded();
        try {
            return jdbc.query("""
                            SELECT h.symbol, s.company_name, s.compact_name, s.core_name
                            FROM symbol_history h
                            JOIN securities s ON s.security_id = h.security_id
                            WHERE h.exchange = 'NSE'
                              AND h.series = 'EQ'
                              AND h.effective_to IS NULL
                            ORDER BY h.symbol
                            """,
                    (rs, i) -> new NseSymbolMatcher.CatalogRow(
                            rs.getString("symbol"),
                            rs.getString("company_name"),
                            rs.getString("compact_name"),
                            rs.getString("core_name")));
        } catch (RuntimeException ex) {
            return List.of();
        }
    }

    @Override
    public List<NseSymbolMatcher.CatalogRow> fullText(String query) {
        if (query == null || query.isBlank()) {
            return List.of();
        }
        try {
            return jdbc.query("""
                            SELECT h.symbol, s.company_name, s.compact_name, s.core_name
                            FROM symbol_history h
                            JOIN securities s ON s.security_id = h.security_id
                            WHERE h.exchange = 'NSE'
                              AND h.series = 'EQ'
                              AND h.effective_to IS NULL
                              AND s.search_vector @@ plainto_tsquery('simple', ?)
                            ORDER BY h.symbol
                            LIMIT 5
                            """,
                    (rs, i) -> new NseSymbolMatcher.CatalogRow(
                            rs.getString("symbol"),
                            rs.getString("company_name"),
                            rs.getString("compact_name"),
                            rs.getString("core_name")),
                    query);
        } catch (RuntimeException ex) {
            return List.of();
        }
    }

    public int currentCount() {
        try {
            Integer n = jdbc.queryForObject("""
                    SELECT COUNT(*)
                    FROM symbol_history
                    WHERE exchange = 'NSE' AND series = 'EQ' AND effective_to IS NULL
                    """, Integer.class);
            return n == null ? 0 : n;
        } catch (RuntimeException ex) {
            return 0;
        }
    }

    public int incompleteSearchCount() {
        try {
            Integer n = jdbc.queryForObject("""
                    SELECT COUNT(*)
                    FROM symbol_history h
                    JOIN securities s ON s.security_id = h.security_id
                    WHERE h.exchange = 'NSE'
                      AND h.series = 'EQ'
                      AND h.effective_to IS NULL
                      AND (s.compact_name IS NULL OR s.compact_name = '')
                    """, Integer.class);
            return n == null ? 0 : n;
        } catch (RuntimeException ex) {
            return 0;
        }
    }

    public void upsertAll(List<NseEquityCatalogLoader.EquityRow> rows, LocalDate loadDate) {
        if (rows == null || rows.isEmpty()) {
            return;
        }
        Date load = Date.valueOf(loadDate);
        jdbc.batchUpdate("""
                        INSERT INTO securities (isin, company_name, listed_date, compact_name, core_name, search_vector)
                        VALUES (?, ?, ?, ?, ?, to_tsvector('simple', ? || ' ' || ?))
                        ON CONFLICT (isin) DO UPDATE SET
                            company_name = EXCLUDED.company_name,
                            listed_date = COALESCE(EXCLUDED.listed_date, securities.listed_date),
                            compact_name = EXCLUDED.compact_name,
                            core_name = EXCLUDED.core_name,
                            search_vector = EXCLUDED.search_vector
                        """,
                rows,
                200,
                (ps, row) -> {
                    String compact = NseNameNormalizer.compact(row.companyName());
                    String core = NseNameNormalizer.core(row.companyName());
                    Date listed = row.listedDate() == null || row.listedDate().isBlank()
                            ? null
                            : Date.valueOf(row.listedDate());
                    ps.setString(1, row.isin());
                    ps.setString(2, row.companyName());
                    ps.setDate(3, listed);
                    ps.setString(4, compact);
                    ps.setString(5, core);
                    ps.setString(6, row.symbol());
                    ps.setString(7, row.companyName());
                });
        jdbc.batchUpdate("""
                        UPDATE symbol_history
                        SET effective_to = NULL
                        WHERE exchange = 'NSE'
                          AND symbol = ?
                          AND effective_from = ?
                          AND effective_to IS NOT NULL
                        """,
                rows,
                200,
                (ps, row) -> {
                    ps.setString(1, row.symbol());
                    ps.setDate(2, load);
                });
        jdbc.batchUpdate("""
                        INSERT INTO symbol_history (security_id, exchange, symbol, series, effective_from, effective_to)
                        SELECT s.security_id, 'NSE', ?, 'EQ', ?, NULL
                        FROM securities s
                        WHERE s.isin = ?
                          AND NOT EXISTS (
                              SELECT 1
                              FROM symbol_history h
                              WHERE h.security_id = s.security_id
                                AND h.exchange = 'NSE'
                                AND h.symbol = ?
                                AND h.effective_to IS NULL
                          )
                        """,
                rows,
                200,
                (ps, row) -> {
                    ps.setString(1, row.symbol());
                    ps.setDate(2, load);
                    ps.setString(3, row.isin());
                    ps.setString(4, row.symbol());
                });
    }

    public void upsert(NseEquityCatalogLoader.EquityRow row, LocalDate loadDate) {
        Long securityId = findSecurityId(row.isin());
        String compact = NseNameNormalizer.compact(row.companyName());
        String core = NseNameNormalizer.core(row.companyName());
        Date listed = row.listedDate() == null || row.listedDate().isBlank()
                ? null
                : Date.valueOf(row.listedDate());
        if (securityId == null) {
            jdbc.update("""
                            INSERT INTO securities (isin, company_name, listed_date, compact_name, core_name, search_vector)
                            VALUES (?, ?, ?, ?, ?, to_tsvector('simple', ? || ' ' || ?))
                            """,
                    row.isin(), row.companyName(), listed, compact, core, row.symbol(), row.companyName());
            securityId = findSecurityId(row.isin());
        } else {
            jdbc.update("""
                            UPDATE securities
                            SET company_name = ?,
                                listed_date = COALESCE(?, listed_date),
                                compact_name = ?,
                                core_name = ?,
                                search_vector = to_tsvector('simple', ? || ' ' || ?)
                            WHERE security_id = ?
                            """,
                    row.companyName(), listed, compact, core, row.symbol(), row.companyName(), securityId);
        }
        if (securityId == null) {
            return;
        }
        jdbc.update("""
                        UPDATE symbol_history
                        SET effective_to = ?
                        WHERE exchange = 'NSE'
                          AND symbol = ?
                          AND effective_to IS NULL
                          AND security_id <> ?
                        """,
                Date.valueOf(loadDate), row.symbol(), securityId);
        Integer open = jdbc.queryForObject("""
                        SELECT COUNT(*)
                        FROM symbol_history
                        WHERE security_id = ? AND exchange = 'NSE' AND symbol = ? AND effective_to IS NULL
                        """,
                Integer.class, securityId, row.symbol());
        if (open == null || open == 0) {
            jdbc.update("""
                            INSERT INTO symbol_history (security_id, exchange, symbol, series, effective_from, effective_to)
                            VALUES (?, 'NSE', ?, 'EQ', ?, NULL)
                            """,
                    securityId, row.symbol(), Date.valueOf(loadDate));
        }
    }

    public void closeMissing(List<String> liveSymbols, LocalDate loadDate) {
        if (liveSymbols == null || liveSymbols.isEmpty()) {
            return;
        }
        List<String> current = jdbc.query("""
                        SELECT symbol FROM symbol_history
                        WHERE exchange = 'NSE' AND series = 'EQ' AND effective_to IS NULL
                        """,
                (rs, i) -> rs.getString(1));
        for (String symbol : current) {
            if (!liveSymbols.contains(symbol)) {
                jdbc.update("""
                                UPDATE symbol_history
                                SET effective_to = ?
                                WHERE exchange = 'NSE' AND symbol = ? AND effective_to IS NULL
                                """,
                        Date.valueOf(loadDate), symbol);
            }
        }
    }

    private Long findSecurityId(String isin) {
        List<Long> ids = jdbc.query(
                "SELECT security_id FROM securities WHERE isin = ?",
                (rs, i) -> rs.getLong(1),
                isin);
        return ids.isEmpty() ? null : ids.get(0);
    }
}
