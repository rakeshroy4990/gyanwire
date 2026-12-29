package com.gyanwire.analytics.history;

import com.gyanwire.analytics.duckdb.*;
import org.duckdb.DuckDBConnection;
import org.springframework.stereotype.Component;
import java.nio.file.*;
import java.io.IOException;
import java.time.LocalDate;
import java.time.Duration;
import java.util.*;
import java.util.stream.Collectors;
import static com.gyanwire.analytics.duckdb.DuckDbQueryGuard.sqlQuotePath;

@Component
public class HistoryLake {
    private final DuckDbEngine db;
    private final LakeStorage lake;

    public HistoryLake(DuckDbEngine db,LakeStorage lake) {
        this.db=db;
        this.lake=lake;
    }

    record Published(String path,long bytes) {}

    Published publish(String venue, LocalDate day,List<BhavCopy.Bar> bars) throws IOException {
        Path file=Files.createTempDirectory("gw-history").resolve("bars.parquet");
        try {
            db.executeJobSql(conn -> {
                try (var stmt=conn.createStatement()) {
                    stmt.execute("CREATE TABLE candles(instrument VARCHAR,raw_open DOUBLE,raw_high DOUBLE,raw_low DOUBLE,raw_close DOUBLE,volume BIGINT)");
                    try (var app=((DuckDBConnection)conn).createAppender("main","candles")) {
                        for (var b:bars) {
                            app.beginRow();
                            app.append(b.instrument()); app.append(b.open()); app.append(b.high());
                            app.append(b.low()); app.append(b.close()); app.append(b.volume());
                            app.endRow();
                        }
                    }
                    stmt.execute("COPY (SELECT *, DATE '"+day+"' trade_date FROM candles ORDER BY instrument) TO "+
                            sqlQuotePath(file)+" (FORMAT PARQUET, COMPRESSION ZSTD, ROW_GROUP_SIZE 2048)");
                }
                return null;
            });
            return upload(venue,day,file,bars.size());
        } finally { Files.deleteIfExists(file); Files.deleteIfExists(file.getParent()); }
    }

    private Published upload(String venue,LocalDate day,Path file,long expectedRows) throws IOException {
        String path="silver/exchange/"+venue+"/"+day.getYear()+"/"+day+"-"+UUID.randomUUID()+".parquet";
        long bytes=Files.size(file);
        lake.publishImmutable(file,path);
        // A successful SDK upload does not prove the read-only mount can serve it.
        Path mounted=lake.resolveReadablePath(path);
        awaitMounted(mounted,bytes,"gcs".equals(lake.providerName())?Duration.ofSeconds(30):Duration.ZERO);
        long actualRows=db.query(conn -> {
            try(var s=conn.createStatement();var rs=s.executeQuery("SELECT count(*) FROM read_parquet("+sqlQuotePath(mounted)+")")) {
                rs.next();return rs.getLong(1);
            }
        });
        if(actualRows!=expectedRows) throw new IOException("Published Parquet row count mismatch: "+actualRows+" expected "+expectedRows);
        return new Published(path,bytes);
    }

    static void awaitMounted(Path mounted,long bytes,Duration timeout) throws IOException {
        long start=System.nanoTime();
        do {
            if (Files.isRegularFile(mounted) && Files.isReadable(mounted) && Files.size(mounted)==bytes) return;
            if(System.nanoTime()-start>=timeout.toNanos()) break;
            try {Thread.sleep(250);} catch(InterruptedException ex) {
                Thread.currentThread().interrupt();throw new IOException("Interrupted waiting for published object",ex);
            }
        } while(true);
        throw new IOException("Published object not readable through lake mount or size mismatch: "+mounted);
    }

    private String files(List<String> paths) {
        return paths.stream().map(lake::resolveReadablePath).map(DuckDbQueryGuard::sqlQuotePath)
                .collect(Collectors.joining(",","[","]"));
    }

    Published compact(String venue,LocalDate month,List<String> paths) throws IOException {
        Path file=Files.createTempDirectory("gw-compact").resolve("bars.parquet");
        try {
            long expected=db.executeJobSql(c -> {
                try (var s=c.createStatement()) {
                    long count;
                    try(var rs=s.executeQuery("SELECT count(*) FROM read_parquet("+files(paths)+")")) {rs.next();count=rs.getLong(1);}
                    s.execute("COPY (SELECT * FROM read_parquet("+files(paths)+") ORDER BY instrument,trade_date) TO "+
                            sqlQuotePath(file)+" (FORMAT PARQUET, COMPRESSION ZSTD, ROW_GROUP_SIZE 4096)");
                    return count;
                }
            });
            return upload(venue,month,file,expected);
        } finally { Files.deleteIfExists(file); Files.deleteIfExists(file.getParent()); }
    }

    List<Map<String,Object>> read(List<String> paths,String key,LocalDate start,LocalDate end) {
        if (paths.isEmpty()) return List.of();
        return db.query(conn -> {
            List<Map<String,Object>> rows=new ArrayList<>();
            try (var ps=conn.prepareStatement("SELECT trade_date,raw_open,raw_high,raw_low,raw_close,volume FROM read_parquet("+
                    files(paths)+") WHERE instrument=? AND trade_date BETWEEN ? AND ? ORDER BY trade_date")) {
                ps.setString(1,key);
                ps.setDate(2,java.sql.Date.valueOf(start));
                ps.setDate(3,java.sql.Date.valueOf(end));
                try (var rs=ps.executeQuery()) {
                    while(rs.next()) {
                        var row=new LinkedHashMap<String,Object>();
                        row.put("date",rs.getString(1)); row.put("open",rs.getDouble(2));
                        row.put("high",rs.getDouble(3)); row.put("low",rs.getDouble(4));
                        row.put("rawClose",rs.getDouble(5)); row.put("volume",rs.getLong(6));
                        rows.add(row);
                    }
                }
            }
            return rows;
        });
    }
}
