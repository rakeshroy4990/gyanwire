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

    @Transactional(rollbackFor=Exception.class)
    public void load(Path root) throws IOException {
        if (!Files.isDirectory(root)) throw new IOException("Missing reference directory");
        int loaded=0;
        for (String name:List.of("sessions","listings","actions","coverage")) {
            Path path=root.resolve(name+".csv");
            if (!Files.exists(path)) continue;
            var format=CSVFormat.DEFAULT.builder().setHeader().setSkipHeaderRecord(true).setTrim(true).build();
            try(var reader=Files.newBufferedReader(path); var rows=format.parse(reader)) {
                for (var row:rows) {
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
