package com.gyanwire.analytics.history;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.analytics.duckdb.LakeStorage;
import com.gyanwire.analytics.jobs.TradingCalendarService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.*;
import java.net.http.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.time.*;
import java.util.*;
import static com.gyanwire.analytics.history.BhavCopy.Venue;

@Service
public class ExchangeSync {
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final LakeStorage storage;
    private final HistoryLake lake;
    private final AnalyticsProperties props;
    private final ObjectMapper mapper;
    private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    @Value("${market.archive.authorized:false}") boolean authorized;
    @Value("${market.archive.incremental:false}") boolean incremental;
    @Value("${market.archive.directory:}") String directory;
    @Value("${market.archive.min-bars:100}") int minimum;
    @Value("${market.archive.nse-start:1994-11-03}") String nseStart;
    @Value("${market.archive.bse-start:2007-01-01}") String bseStart;

    public ExchangeSync(JdbcTemplate jdbc,TransactionTemplate transaction,LakeStorage storage,
                        HistoryLake lake,AnalyticsProperties props,ObjectMapper mapper) {
        this.jdbc=jdbc; this.transaction=transaction; this.storage=storage;
        this.lake=lake; this.props=props; this.mapper=mapper;
    }

    @Scheduled(cron="0 15 18,20,22 * * *",zone="Asia/Kolkata")
    public void scheduled() {
        if (incremental && !props.isApiOnly() && !props.isJobOnly()) run("sync",LocalDate.now(TradingCalendarService.IST),20);
    }

    public synchronized void run(String mode,LocalDate day,int limit) {
        if (props.isApiOnly() || !authorized) throw new IllegalStateException("Archive job requires writer mode and authorized source");
        if (!Set.of("pilot","backfill","sync").contains(mode) || limit<1 || limit>1000 || day.isAfter(LocalDate.now(TradingCalendarService.IST)))
            throw new IllegalArgumentException("Invalid exchange job parameters");
        boolean pilot=mode.equals("pilot");
        if (!pilot && jdbc.queryForObject("SELECT coalesce(max(n),0) FROM (SELECT count(distinct venue) n FROM market_archive WHERE state='PUBLISHED' GROUP BY session_date) days",Integer.class)!=2)
            throw new IllegalStateException("Complete a two-venue pilot first");
        for (Venue v:Venue.values()) {
            LocalDate start=pilot ? day : LocalDate.parse(v==Venue.NSE?nseStart:bseStart);
            if (mode.equals("sync")) {
                LocalDate latest=jdbc.queryForObject("SELECT max(session_date) FROM market_archive WHERE venue=? AND state='PUBLISHED'",LocalDate.class,v.name());
                start=latest.minusDays(7);
            }
            enqueue(v.name(),start,day);
        }
        int errors=0;
        LocalDate floor=pilot ? day : LocalDate.of(1900,1,1);
        for (int i=0;i<(pilot?2:limit);i++) {
            UUID lease=UUID.randomUUID();
            var jobs=jdbc.queryForList("""
                UPDATE market_archive SET state='RUNNING',lease=?,attempts=attempts+1,retry_at=now()+interval '10 minutes'
                WHERE (venue,session_date) IN (SELECT venue,session_date FROM market_archive
                 WHERE state NOT IN ('PUBLISHED','HOLIDAY') AND (retry_at IS NULL OR retry_at<=now())
                   AND session_date BETWEEN ? AND ?
                 ORDER BY (session_date>=current_date-7) DESC,requested_at DESC NULLS LAST,attempts,session_date,venue
                 LIMIT 1 FOR UPDATE SKIP LOCKED)
                RETURNING venue,session_date
                """,lease,floor,day);
            if (jobs.isEmpty()) break;
            var job=jobs.get(0);
            Venue v=Venue.valueOf(job.get("venue").toString());
            LocalDate date=LocalDate.parse(job.get("session_date").toString());
            try {
                ingest(v,date,lease);
            } catch (Exception ex) {
                errors++;
                boolean absent=ex instanceof FileNotFoundException;
                String detail=ex.getClass().getSimpleName()+": "+ex.getMessage();
                jdbc.update("""
                    UPDATE market_archive SET state=?,detail=?,lease=NULL,requested_at=NULL,
                     retry_at=now()+least(interval '7 days', interval '30 minutes' * power(2,least(attempts,9)))
                     WHERE lease=?
                    """,absent?"MISSING":"FAILED",detail.substring(0,Math.min(250,detail.length())),lease);
                if (ex instanceof InterruptedException) { Thread.currentThread().interrupt(); break; }
                if (ex instanceof AccessDeniedException || !absent && errors>=5) break;
            }
        }
        if (!pilot) compact();
        if (errors>0 || pilot && jdbc.queryForObject("SELECT count(*) FROM market_archive WHERE session_date=? AND state='PUBLISHED'",Integer.class,day)!=2)
            throw new IllegalStateException("Incomplete exchange job. Inspect market_archive for dates and errors");
    }

    void enqueue(String venue,LocalDate from,LocalDate to) {
        jdbc.update("""
            INSERT INTO market_archive(venue,session_date,state)
            SELECT ?,d,CASE WHEN coalesce(s.is_open,t.is_trading_day,extract(isodow from d)<=5)
                THEN 'PENDING' ELSE 'HOLIDAY' END
            FROM (SELECT ?::date + i d FROM generate_series(0,?::date-?::date) i) days
            LEFT JOIN market_session s ON s.session_date=d AND s.venue=?
            LEFT JOIN trading_calendar t ON t.trade_date=d AND t.exchange=?
            ON CONFLICT(venue,session_date) DO UPDATE SET state=excluded.state,retry_at=NULL
            WHERE market_archive.state IN ('HOLIDAY','PENDING','FAILED','MISSING')
              AND (market_archive.state='HOLIDAY')<>(excluded.state='HOLIDAY')
            """,venue,from,to,from,venue,venue);
    }

    private byte[] download(Venue venue,LocalDate day) throws Exception {
        for (var uri:BhavCopy.locations(venue,day)) {
            if (!directory.isBlank()) {
                Path file=Path.of(directory,venue.name(),Path.of(uri.getPath()).getFileName().toString());
                if (Files.isRegularFile(file) && Files.size(file)<=16*1024*1024) return Files.readAllBytes(file);
                continue;
            }
            Thread.sleep(1500);
            var request=HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(45)).GET().build();
            var response=http.send(request,HttpResponse.BodyHandlers.ofInputStream());
            try (var stream=response.body()) {
                int status=response.statusCode();
                if (status==404 || status==410) continue;
                if (status==403 || status==401 || status==429) throw new AccessDeniedException("Exchange HTTP "+status);
                if (status!=200) throw new IOException("Exchange HTTP "+status);
                byte[] data=stream.readNBytes(16*1024*1024+1);
                if (data.length>16*1024*1024) throw new IOException("Archive too large");
                return data;
            }
        }
        throw new FileNotFoundException(venue+" "+day);
    }

    private void ingest(Venue venue,LocalDate day,UUID lease) throws Exception {
        String v=venue.name();
        byte[] body=download(venue,day);
        var bars=BhavCopy.parse(venue,day,body);
        if (bars.size()<minimum) throw new IOException("Unexpectedly small archive: "+bars.size());
        String hash=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(body));
        String raw="bronze/exchange/"+v+"/"+day+"/"+hash;
        Path file=Files.createTempFile("bhav",".bin");
        try {
            Files.write(file,body);
            if (!storage.exists(raw)) storage.publishImmutable(file,raw);
        } finally { Files.deleteIfExists(file); }
        var part=lake.publish(v,day,bars);
        if (!storage.exists(part.path())) throw new IOException("Published object is not readable");
        String json=mapper.writeValueAsString(bars);
        transaction.executeWithoutResult(tx -> {
            int changed=jdbc.update("""
                UPDATE market_archive SET state='PUBLISHED',raw_path=?,checksum=?,parquet_path=?,records=?,
                raw_bytes=?,parquet_bytes=?,published_at=now(),detail=NULL,lease=NULL,retry_at=NULL,requested_at=NULL WHERE lease=?
                """,raw,hash,part.path(),bars.size(),body.length,part.bytes(),lease);
            if (changed!=1) throw new IllegalStateException("Lost archive lease");
            jdbc.update("""
                WITH input AS (SELECT * FROM jsonb_to_recordset(?::jsonb)
                    AS b(instrument text,symbol text,series text,code text,isin text,company text)),
                ids AS (INSERT INTO market_listing AS m(venue,instrument,symbol,series,bse_code,isin,company,first_seen,last_seen)
                SELECT ?,instrument,symbol,series,nullif(code,''),nullif(isin,''),nullif(company,''),?,? FROM input ORDER BY instrument
                ON CONFLICT(venue,instrument) DO UPDATE SET
                  first_seen=least(m.first_seen,excluded.first_seen),last_seen=greatest(m.last_seen,excluded.last_seen),
                  symbol=CASE WHEN excluded.last_seen>=m.last_seen THEN excluded.symbol ELSE m.symbol END,
                  series=CASE WHEN excluded.last_seen>=m.last_seen THEN excluded.series ELSE m.series END,
                  isin=CASE WHEN excluded.last_seen>=m.last_seen THEN coalesce(excluded.isin,m.isin) ELSE coalesce(m.isin,excluded.isin) END,
                  company=CASE WHEN excluded.last_seen>=m.last_seen THEN coalesce(excluded.company,m.company) ELSE coalesce(m.company,excluded.company) END
                RETURNING id,instrument)
                INSERT INTO market_alias AS a(listing_id,symbol,series,first_seen,last_seen)
                SELECT id,symbol,series,?,? FROM ids JOIN input USING(instrument)
                ON CONFLICT(listing_id,symbol,series) DO UPDATE SET first_seen=least(a.first_seen,excluded.first_seen),
                  last_seen=greatest(a.last_seen,excluded.last_seen)
                """,json,v,day,day,day,day);
        });
    }

    private void compact() {
        var groups=jdbc.queryForList("""
            SELECT venue,date_trunc('month',session_date)::date m FROM market_archive
            WHERE state='PUBLISHED' AND session_date<date_trunc('month',current_date)
            GROUP BY 1,2 HAVING count(distinct parquet_path)>1 ORDER BY 2 LIMIT 12
            """);
        for (var group:groups) transaction.executeWithoutResult(tx -> {
            String venue=group.get("venue").toString();
            LocalDate month=LocalDate.parse(group.get("m").toString());
            var paths=jdbc.queryForList("""
                SELECT parquet_path FROM market_archive WHERE venue=? AND session_date>=? AND session_date<?
                AND state='PUBLISHED' ORDER BY session_date FOR UPDATE
                """,String.class,venue,month,month.plusMonths(1)).stream().distinct().toList();
            if (paths.size()<2) return;
            try {
                var part=lake.compact(venue,month,paths);
                for (String path:paths) jdbc.update("UPDATE market_archive SET parquet_path=?,parquet_bytes=? WHERE parquet_path=?",
                        part.path(),part.bytes(),path);
            } catch (IOException ex) { throw new UncheckedIOException(ex); }
        });
    }
}
