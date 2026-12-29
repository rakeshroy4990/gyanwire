package com.gyanwire.analytics.history;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.analytics.duckdb.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.file.*;
import java.security.MessageDigest;
import java.sql.DriverManager;
import java.time.LocalDate;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

/** Explicitly disposable PostgreSQL-compatible staging DB only; never uses application datasource. */
@EnabledIfEnvironmentVariable(named="GW_HISTORY_PILOT_JDBC",matches="jdbc:postgresql:.*")
class ExchangeStagingPilotTest {
    private static final LocalDate DAY = LocalDate.of(2026,12,23);
    private static final String MARKER = "gw_isolated_history_pilot";

    private static java.sql.Connection connect() throws Exception {
        var credentials = new Properties();
        String user = System.getenv("GW_HISTORY_PILOT_USER");
        String password = System.getenv("GW_HISTORY_PILOT_PASSWORD");
        if (user != null) credentials.setProperty("user", user);
        if (password != null) credentials.setProperty("password", password);
        return DriverManager.getConnection(System.getenv("GW_HISTORY_PILOT_JDBC"), credentials);
    }

    private static void prepare(JdbcTemplate jdbc) throws Exception {
        jdbc.execute("SET search_path TO public");
        // Refuse an existing application schema, including a partly initialized database.
        if (Boolean.TRUE.equals(jdbc.queryForObject("SELECT to_regclass('public."+MARKER+"') IS NOT NULL",Boolean.class))) return;
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM information_schema.tables WHERE table_schema='public'",Integer.class),"Use a fresh disposable database");
        Path migrations=Path.of("src/main/resources/db/migration");
        jdbc.execute(Files.readString(migrations.resolve("V7__page_cache.sql")));
        jdbc.execute(Files.readString(migrations.resolve("V61__duckdb_analytics_catalog.sql")).split("CREATE TABLE IF NOT EXISTS feature_catalog")[0]);
        jdbc.execute(Files.readString(migrations.resolve("V65__nse_symbol_search.sql")));
        jdbc.execute(Files.readString(migrations.resolve("V66__lake_dataset_origin.sql")));
        jdbc.execute(Files.readString(migrations.resolve("V68__exchange_history.sql")));
        jdbc.execute("CREATE TABLE "+MARKER+" (id integer PRIMARY KEY CHECK(id=1))");
        jdbc.update("INSERT INTO "+MARKER+" VALUES(1)");
    }

    private static AnalyticsProperties props(Path dir) {
        var p=new AnalyticsProperties();p.setLocalDir(dir.resolve("lake").toString());p.setSpillDir(dir.resolve("spill").toString());return p;
    }

    /** Exercise the real deployment migration sequence on a separate, empty database. */
    @Test void fullFlywayGate() throws Exception {
        try (var conn = connect()) {
            var jdbc = new JdbcTemplate(new SingleConnectionDataSource(conn, true));
            assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM information_schema.tables WHERE table_schema='public'", Integer.class),
                    "Use a fresh disposable database for the full migration gate");
        }
        var flyway = org.flywaydb.core.Flyway.configure()
                .dataSource(System.getenv("GW_HISTORY_PILOT_JDBC"), System.getenv("GW_HISTORY_PILOT_USER"), System.getenv("GW_HISTORY_PILOT_PASSWORD"))
                .table("gyanwire_flyway_schema_history").locations("classpath:db/migration").load();
        flyway.migrate();
        flyway.validate();
        assertTrue(Arrays.stream(flyway.info().applied()).anyMatch(m -> m.getVersion() != null && "68".equals(m.getVersion().getVersion())),
                "Expected the exchange history migration to be applied");
        try (var conn = connect()) {
            var jdbc = new JdbcTemplate(new SingleConnectionDataSource(conn, true));
            assertEquals(5, jdbc.queryForObject("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN ('market_listing','market_alias','market_archive','market_session','market_action') AND c.relrowsecurity", Integer.class));
            assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM market_archive", Integer.class));
            System.out.println("Full Flyway gate passed; fresh database bytes=" + jdbc.queryForObject("SELECT pg_database_size(current_database())", Long.class));
        }
    }

    @Test void schemaAndSecurityGate() throws Exception {
        try(var conn=connect()) {
            var j=new JdbcTemplate(new SingleConnectionDataSource(conn,true)); prepare(j);
            assertEquals(5,j.queryForObject("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN ('market_listing','market_alias','market_archive','market_session','market_action') AND c.relrowsecurity",Integer.class));
            assertEquals(1,j.queryForObject("SELECT count(*) FROM pg_class WHERE oid='public.market_directory'::regclass AND 'security_invoker=true'=ANY(reloptions)",Integer.class));
            assertEquals(0,j.queryForObject("SELECT count(*) FROM information_schema.table_privileges WHERE table_schema='public' AND table_name IN ('market_listing','market_alias','market_archive','market_session','market_action','market_directory') AND grantee='PUBLIC'",Integer.class));
            assertEquals(0,j.queryForObject("SELECT count(*) FROM market_archive",Integer.class));
            var tx=new TransactionTemplate(new DataSourceTransactionManager(new SingleConnectionDataSource(conn,true)));
            tx.executeWithoutResult(t->{
                j.update("INSERT INTO market_listing(venue,instrument,symbol,series,first_seen,last_seen) VALUES('NSE','fixture','TEST','EQ',?,?)",DAY,DAY);
                j.update("INSERT INTO market_listing(venue,instrument,symbol,series,first_seen,last_seen) VALUES('BSE','fixture','TEST','A',?,?)",DAY,DAY);
                assertEquals(2,j.queryForObject("SELECT count(*) FROM market_directory WHERE symbol='TEST'",Integer.class));
                t.setRollbackOnly();
            });
            assertEquals(0,j.queryForObject("SELECT count(*) FROM market_listing",Integer.class));
            assertThrows(org.springframework.dao.DataIntegrityViolationException.class,()->j.update("INSERT INTO market_listing(venue,instrument,symbol,series,first_seen,last_seen) VALUES('INVALID','x','X','EQ',?,?)",DAY,DAY));
            assertThrows(org.springframework.dao.DataIntegrityViolationException.class,()->j.update("INSERT INTO market_alias(listing_id,symbol,series,first_seen,last_seen) VALUES(-1,'X','EQ',?,?)",DAY,DAY));
            j.update("INSERT INTO market_archive(venue,session_date) VALUES('NSE',?)",DAY);
            try { assertThrows(org.springframework.dao.DataIntegrityViolationException.class,()->j.update("INSERT INTO market_archive(venue,session_date) VALUES('NSE',?)",DAY)); }
            finally { j.update("DELETE FROM market_archive WHERE venue='NSE' AND session_date=?",DAY); }
            System.out.println("Staging schema: migration, RLS, PUBLIC revocation, security-invoker view, FK, venue check, unique checkpoint, rollback passed");
        }
    }

    @Test void localObjectColdReadGate(@TempDir Path dir) throws Exception {
        var p=props(dir); var engine=new DuckDbEngine(p); var storage=new LocalLakeStorage(p);
        HistoryLake.Published published;
        try {
            var lake=new HistoryLake(engine,storage);
            published=lake.publish("NSE",DAY,List.of(new BhavCopy.Bar("fixture","TEST","EQ","","INE000000001","TEST",10,12,9,11,100)));
            assertTrue(storage.exists(published.path())); assertTrue(published.bytes()>0);
            assertThrows(IllegalArgumentException.class,()->storage.resolveReadablePath("../escape"));
        } finally {engine.shutdown();}
        p.setRuntimeMode("api"); var reader=new DuckDbEngine(p);
        try {
            var lake=new HistoryLake(reader,new LocalLakeStorage(p)); var bars=lake.read(List.of(published.path()),"fixture",DAY,DAY);
            assertEquals(1,bars.size());assertEquals(11d,bars.get(0).get("rawClose"));
            assertThrows(IllegalStateException.class,()->lake.publish("NSE",DAY,List.of()));
        } finally {reader.shutdown();}
    }

    @Test @EnabledIfEnvironmentVariable(named="GW_HISTORY_RUN_REAL_PILOT",matches="true")
    void genuineArchivePilotAndReplay() throws Exception {
        Path root=Path.of(System.getenv("GW_HISTORY_PILOT_DIR")).toAbsolutePath();
        // Refuse missing sources; no HTTP fallback; local artifacts only.
        Path mirror=root.resolve("mirror");
        var n=Path.of(System.getenv("NSE_ARCHIVE_SAMPLE"));var b=Path.of(System.getenv("BSE_ARCHIVE_SAMPLE"));
        for(var pair:Map.of("NSE",n,"BSE",b).entrySet()) {
            Path target=Files.createDirectories(mirror.resolve(pair.getKey())).resolve(pair.getValue().getFileName());
            if (!Files.exists(target)) Files.copy(pair.getValue(),target);
            assertArrayEquals(Files.readAllBytes(pair.getValue()),Files.readAllBytes(target));
        }
        try(var conn=connect()) {
            var ds=new SingleConnectionDataSource(conn,true);var j=new JdbcTemplate(ds);prepare(j);
            assertEquals(0,j.queryForObject("SELECT count(*) FROM market_archive WHERE session_date<>?",Integer.class,DAY));
            var p=props(root);var db=new DuckDbEngine(p);var storage=new LocalLakeStorage(p);var lake=new HistoryLake(db,storage);
            try {
                var sync=new ExchangeSync(j,new TransactionTemplate(new DataSourceTransactionManager(ds)),storage,lake,p,new ObjectMapper());
                sync.authorized=true;sync.directory=mirror.toString();sync.minimum=100;
                sync.run("pilot",DAY,2);
                var before=j.queryForList("SELECT venue,records,raw_bytes,parquet_bytes,raw_path,parquet_path,checksum,attempts FROM market_archive ORDER BY venue");
                assertEquals(2,before.size());
                assertEquals(7781L,j.queryForObject("SELECT sum(records) FROM market_archive WHERE state='PUBLISHED'",Long.class));
                assertEquals(7781,j.queryForObject("SELECT count(*) FROM market_listing",Integer.class));
                assertEquals(7781,j.queryForObject("SELECT count(*) FROM market_alias",Integer.class));
                assertEquals(2,j.queryForObject("SELECT count(*) FROM market_directory WHERE symbol='HDFCBANK'",Integer.class));
                assertEquals(1,j.queryForObject("SELECT count(*) FROM market_directory WHERE symbol='NSDL' AND venue='BSE'",Integer.class));
                sync.run("pilot",DAY,2);
                assertEquals(before,j.queryForList("SELECT venue,records,raw_bytes,parquet_bytes,raw_path,parquet_path,checksum,attempts FROM market_archive ORDER BY venue"));
                assertEquals(7781,j.queryForObject("SELECT count(*) FROM market_listing",Integer.class));
                db.shutdown();p.setRuntimeMode("api");var cold=new DuckDbEngine(p);
                try {
                    var reader=new HistoryLake(cold,storage);
                    for(var entry:before) {
                        String venue=entry.get("venue").toString();Path original=venue.equals("NSE")?n:b;
                        var raw=Files.readAllBytes(storage.resolveReadablePath(entry.get("raw_path").toString()));
                        assertArrayEquals(Files.readAllBytes(original),raw);
                        assertEquals(entry.get("checksum"),HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(raw)));
                        String path=entry.get("parquet_path").toString();
                        var expected=BhavCopy.parse(BhavCopy.Venue.valueOf(venue),DAY,raw);
                        assertEquals(expected.size(),((Number)entry.get("records")).intValue());
                        var actual=cold.query(c->{try(var s=c.createStatement();var rs=s.executeQuery("SELECT instrument,trade_date,raw_open,raw_high,raw_low,raw_close,volume FROM read_parquet("+DuckDbQueryGuard.sqlQuotePath(storage.resolveReadablePath(path))+")")){
                            Map<String,List<Object>> out=new HashMap<>();while(rs.next())assertNull(out.put(rs.getString(1),List.of(rs.getString(2),rs.getDouble(3),rs.getDouble(4),rs.getDouble(5),rs.getDouble(6),rs.getLong(7))));return out;}});
                        assertEquals(expected.size(),actual.size());
                        for(var row:expected) assertEquals(List.of(DAY.toString(),row.open(),row.high(),row.low(),row.close(),row.volume()),actual.get(row.instrument()));
                        var hdfc=expected.stream().filter(x->x.symbol().equals("HDFCBANK") && (venue.equals("BSE")||x.series().equals("EQ"))).findFirst().orElseThrow();
                        assertEquals(hdfc.close(),reader.read(List.of(path),hdfc.instrument(),DAY,DAY).get(0).get("rawClose"));
                        System.out.println("PILOT "+venue+" records="+expected.size()+" raw_bytes="+entry.get("raw_bytes")+" parquet_bytes="+entry.get("parquet_bytes")+" path="+path);
                    }
                } finally {cold.shutdown();}
            } finally {db.shutdown();}
        }
    }
}
