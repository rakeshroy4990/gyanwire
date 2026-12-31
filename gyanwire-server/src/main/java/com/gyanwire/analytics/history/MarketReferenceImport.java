package com.gyanwire.analytics.history;

import org.apache.commons.csv.CSVFormat;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.*;

/** A normalized vendor/export interface. Only explicit source attestations enable adjusted analytics. */
@Service
public class MarketReferenceImport {
    private final JdbcTemplate jdbc;
    public MarketReferenceImport(JdbcTemplate jdbc) { this.jdbc=jdbc; }

    /** Database-only audit: never infer missing classifications from price/cache rows. */
    public Map<String,Object> industryCoverage() {
        return jdbc.queryForMap("""
            WITH active AS (
                SELECT DISTINCT isin FROM market_directory
                WHERE isin ~ '^INE[A-Z0-9]{9}$' AND delisted_on IS NULL
                  AND status NOT IN ('SUSPENDED','DELISTED') AND (venue='BSE' OR (venue='NSE' AND series='EQ'))
            ), roster AS (
                SELECT basic_industry_code,count(*) AS issuer_count FROM active a
                JOIN issuer_industry_master c ON a.isin=c.isin GROUP BY basic_industry_code
            )
            SELECT (SELECT count(*) FROM active) AS active_issuers,
                   (SELECT coalesce(sum(issuer_count),0) FROM roster) AS classified_issuers,
                   (SELECT count(*) FROM active a LEFT JOIN issuer_industry_master c ON a.isin=c.isin WHERE c.isin IS NULL) AS unclassified_issuers,
                   (SELECT count(*) FROM roster) AS industries,
                   (SELECT count(*) FROM roster WHERE issuer_count=1) AS single_issuer_industries
            """);
    }

    @Transactional(rollbackFor=Exception.class)
    public void load(Path root) throws IOException {
        if (!Files.isDirectory(root)) throw new IOException("Missing reference directory");
        int loaded=0;
        for (String name:List.of("sessions","listings","actions","coverage","industries","peer_benchmarks")) {
            Path path=root.resolve(name+".csv");
            if (!Files.exists(path)) continue;
            var format=CSVFormat.DEFAULT.builder().setHeader().setSkipHeaderRecord(true).setTrim(true).build();
            try(var reader=Files.newBufferedReader(path); var rows=format.parse(reader)) {
                for (var row:rows) {
                    if (name.equals("peer_benchmarks")) {
                        String left=row.get("isin_a").toUpperCase(Locale.ROOT),right=row.get("isin_b").toUpperCase(Locale.ROOT);
                        String source=row.get("source_url");
                        LocalDate observed=LocalDate.parse(row.get("observed_on"));
                        if (!left.matches("INE[A-Z0-9]{9}") || !right.matches("INE[A-Z0-9]{9}") || left.equals(right)
                                || !source.startsWith("https://") || observed.isAfter(LocalDate.now(com.gyanwire.analytics.jobs.TradingCalendarService.IST)))
                            throw new IOException("Invalid issuer peer benchmark");
                        if(left.compareTo(right)>0){String tmp=left;left=right;right=tmp;}
                        jdbc.update("""
                            INSERT INTO issuer_peer_benchmarks(isin_a,isin_b,source_url,observed_on) VALUES (?,?,?,?)
                            ON CONFLICT(isin_a,isin_b) DO UPDATE SET source_url=excluded.source_url,observed_on=excluded.observed_on
                            WHERE excluded.observed_on>=issuer_peer_benchmarks.observed_on
                            """,left,right,source,observed);
                        loaded++;
                        continue;
                    }
                    if (name.equals("industries")) {
                        String isin=row.get("isin").toUpperCase(Locale.ROOT);
                        String code=row.get("basic_industry_code").toUpperCase(Locale.ROOT);
                        String group=row.get("industry_group"), industry=row.get("basic_industry"), source=row.get("source_url");
                        LocalDate observed=LocalDate.parse(row.get("observed_on"));
                        if (!isin.matches("INE[A-Z0-9]{9}") || !code.matches("IN[0-9]{9}")
                                || group.isBlank() || industry.isBlank() || !source.startsWith("https://")
                                || observed.isAfter(LocalDate.now(com.gyanwire.analytics.jobs.TradingCalendarService.IST)))
                            throw new IOException("Invalid issuer industry classification");
                        jdbc.update("""
                            INSERT INTO issuer_industry_master(isin,basic_industry_code,industry_group,basic_industry,source_url,observed_on)
                            VALUES (?,?,?,?,?,?)
                            ON CONFLICT(isin) DO UPDATE SET basic_industry_code=excluded.basic_industry_code,
                                industry_group=excluded.industry_group,basic_industry=excluded.basic_industry,
                                source_url=excluded.source_url,observed_on=excluded.observed_on
                            WHERE excluded.observed_on>=issuer_industry_master.observed_on
                            """,isin,code,group,industry,source,observed);
                        loaded++;
                        continue;
                    }
                    String venue=BhavCopy.Venue.valueOf(row.get("venue")).name();
                    if (row.get("source").isBlank()) throw new IOException("Missing reference source");
                    if (name.equals("sessions")) {
                        boolean open=switch(row.get("state")) {
                            case "OPEN" -> true;
                            case "CLOSED" -> false;
                            default -> throw new IOException("Expected OPEN or CLOSED");
                        };
                        var date=LocalDate.parse(row.get("date"));
                        jdbc.update("""
                            INSERT INTO market_session(venue,session_date,is_open) VALUES (?,?,?)
                            ON CONFLICT(venue,session_date) DO UPDATE SET is_open=excluded.is_open
                            """,venue,date,open);
                        jdbc.update("""
                            UPDATE market_archive SET state=?,retry_at=NULL WHERE venue=? AND session_date=?
                            AND state NOT IN ('PUBLISHED','RUNNING')
                            """,open?"PENDING":"HOLIDAY",venue,date);
                    } else {
                        String key=row.get("instrument");
                        Long id=jdbc.queryForObject("SELECT id FROM market_listing WHERE venue=? AND instrument=? FOR UPDATE",Long.class,venue,key);
                        switch (name) {
                            case "listings" -> jdbc.update("""
                                UPDATE market_listing SET company=coalesce(nullif(?,''),company),sector=nullif(?,''),
                                 industry=nullif(?,''),status=?,listed_on=nullif(?,'')::date,delisted_on=nullif(?,'')::date
                                WHERE id=?
                                """,row.get("company"),row.get("sector"),row.get("industry"),row.get("status"),
                                    row.get("listed_on"),row.get("delisted_on"),id);
                            case "actions" -> {
                                jdbc.update("""
                                    INSERT INTO market_action(listing_id,ex_date,shares_per_old,cash_per_old,source)
                                    VALUES (?,?,?::numeric,?::numeric,?)
                                    ON CONFLICT(listing_id,ex_date) DO UPDATE SET shares_per_old=excluded.shares_per_old,
                                    cash_per_old=excluded.cash_per_old,source=excluded.source
                                    """,id,LocalDate.parse(row.get("ex_date")),row.get("shares_per_old"),row.get("cash_per_old"),row.get("source"));
                                jdbc.update("UPDATE market_listing SET actions_verified_through=NULL WHERE id=?",id);
                            }
                            case "coverage" -> jdbc.update("""
                                UPDATE market_listing SET actions_verified_from=?,actions_verified_through=?,actions_source=? WHERE id=?
                                """,LocalDate.parse(row.get("verified_from")),LocalDate.parse(row.get("verified_through")),row.get("source"),id);
                        }
                    }
                    loaded++;
                }
            }
        }
        if (loaded==0) throw new IOException("No reference records");
    }
}
