package com.gyanwire.analytics.history;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.analytics.api.QuantAnalyticsController;
import com.gyanwire.analytics.duckdb.*;
import com.gyanwire.analytics.jobs.TradingCalendarService;
import com.gyanwire.analytics.market.MarketAnalyticsService;
import com.gyanwire.auth.security.AuthUserPrincipal;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.file.*;
import java.sql.DriverManager;
import java.time.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

// Requires an isolated disposable PostgreSQL database. Never defaults to the application datasource.
@EnabledIfEnvironmentVariable(named="GW_HISTORY_TEST_JDBC",matches="jdbc:postgresql:.*")
class ExchangeWorkflowTest {
    @Test void fromDailyFilesToAuthenticatedApi(@TempDir Path dir) throws Exception {
        try(var conn=DriverManager.getConnection(System.getenv("GW_HISTORY_TEST_JDBC"))) {
            var ds=new SingleConnectionDataSource(conn,true);
            var jdbc=new JdbcTemplate(ds);
            String schema="test_"+UUID.randomUUID().toString().replace("-","");
            jdbc.execute("CREATE SCHEMA "+schema);
            jdbc.execute("SET search_path TO "+schema);
            var props=new AnalyticsProperties();
            props.setLocalDir(dir.resolve("lake").toString());
            props.setSpillDir(dir.resolve("spill").toString());
            var db=new DuckDbEngine(props);
            try {
                jdbc.execute("CREATE FUNCTION gyanwire_lock(text) RETURNS void AS 'SELECT' LANGUAGE SQL");
                var base=Path.of("src/main/resources/db/migration");
                jdbc.execute(Files.readString(base.resolve("V61__duckdb_analytics_catalog.sql")).split("CREATE TABLE IF NOT EXISTS feature_catalog")[0]);
                jdbc.execute(Files.readString(base.resolve("V68__exchange_history.sql")));
                jdbc.execute(Files.readString(base.resolve("V70__issuer_industry_master.sql")));
                jdbc.execute(Files.readString(base.resolve("V71__issuer_peer_benchmarks.sql")));
                jdbc.execute(Files.readString(base.resolve("V66__lake_dataset_origin.sql")));
                var storage=new LocalLakeStorage(props);
                var lake=new HistoryLake(db,storage);
                var sync=new ExchangeSync(jdbc,new TransactionTemplate(new DataSourceTransactionManager(ds)),storage,lake,props,new ObjectMapper());
                sync.authorized=true; sync.directory=dir.toString(); sync.minimum=2;
                var start=LocalDate.of(2025,11,3);
                sync.nseStart=sync.bseStart=start.toString();
                var end=start.plusDays(24);
                List<String> symbols=new ArrayList<>(List.of("HDFCBANK","CAMS","IDFCFIRSTB","YESBANK","OLECTRA","CUMMINSIND","THERMAX","HAL","NSDL","KPITTECH","SMETEST","RENAMED","DELISTED","NEWIPO"));
                var random=new Random(42);
                for(int i=0;i<20;i++) symbols.add("TEST"+random.nextInt(1000000));
                for (var venue:BhavCopy.Venue.values()) {
                    for (LocalDate d=start;!d.isAfter(end);d=d.plusDays(1)) {
                        if (d.getDayOfWeek().getValue()>5) continue;
                        StringBuilder csv=new StringBuilder("TradDt,FinInstrmTp,FinInstrmId,ISIN,TckrSymb,SctySrs,FinInstrmNm,OpnPric,HghPric,LwPric,ClsPric,TtlTradgVol\n");
                        for(int j=0;j<symbols.size();j++) {
                            String name=symbols.get(j);
                            if (name.equals("NEWIPO") && !d.equals(end) || name.equals("DELISTED") && d.isAfter(start.plusDays(2))) continue;
                            if (name.equals("RENAMED") && d.equals(start)) name="PREVIOUS";
                            if (venue==BhavCopy.Venue.BSE && j==10) name="BSEONLY";
                            csv.append(d+",STK,"+(500000+j)+",INE0000000"+j+","+name+","+(j==10?"SM":"EQ")+","+name+" INDUSTRIES,10,200,9,"+(10+d.getDayOfMonth()+venue.ordinal())+",1200\n");
                        }
                        var path=Path.of(BhavCopy.locations(venue,d).get(0).getPath()).getFileName();
                        Files.writeString(Files.createDirectories(dir.resolve(venue.name())).resolve(path),csv);
                    }
                }
                assertThrows(IllegalStateException.class,()->sync.run("backfill",end,50));
                sync.run("pilot",start,2);
                sync.run("pilot",start,2);
                var missing=dir.resolve("BSE").resolve(Path.of(BhavCopy.locations(BhavCopy.Venue.BSE,end).get(0).getPath()).getFileName());
                var hold=dir.resolve("held");
                Files.move(missing,hold);
                assertThrows(IllegalStateException.class,()->sync.run("backfill",end,50));
                assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM market_archive WHERE state='MISSING'",Integer.class));
                Files.move(hold,missing);
                jdbc.update("UPDATE market_archive SET retry_at=NULL WHERE state='MISSING'");
                sync.run("backfill",end,50);
                assertEquals(38,jdbc.queryForObject("SELECT count(*) FROM market_archive WHERE state='PUBLISHED'",Integer.class));
                assertEquals(2,jdbc.queryForObject("SELECT count(distinct parquet_path) FROM market_archive",Integer.class));
                jdbc.update("UPDATE market_listing SET sector='Industry',industry='Machinery',actions_verified_from=?,actions_verified_through=?,listed_on=?",start,end,start);
                jdbc.update("UPDATE market_listing SET status='DELISTED',delisted_on=? WHERE symbol='DELISTED'",start.plusDays(2));
                Files.writeString(dir.resolve("actions.csv"), "venue,instrument,ex_date,shares_per_old,cash_per_old,source\nBSE,CODE:500000,2025-11-12,2,1,fixture\n");
                Files.writeString(dir.resolve("coverage.csv"), "venue,instrument,verified_from,verified_through,source\nBSE,CODE:500000,2025-11-03,2025-11-27,fixture\n");
                new MarketReferenceImport(jdbc).load(dir);
                var market=new MarketAnalyticsService(db,storage,new LakeCatalogRepository(jdbc),null,props,null,null);
                var history=new ExchangeHistory(jdbc,lake,market);
                var example=history.analyze("HDFCBANK",null,"BSE",10,end);
                assertEquals(38d,example.get("last_raw_close"));
                assertEquals(14d/(2+1d/23),((Number)((Map<?,?>)((List<?>)example.get("ohlcv")).get(0)).get("close")).doubleValue(),0.00001);
                var calendar=mock(TradingCalendarService.class);
                when(calendar.latestCompletedSession(any())).thenReturn(Optional.of(end));
                var controller=new QuantAnalyticsController(props,null,null,market,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,calendar);
                ReflectionTestUtils.setField(controller,"history",history);
                var mvc=MockMvcBuilders.standaloneSetup(controller).build();
                SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                        new AuthUserPrincipal(UUID.randomUUID(),"test@example.invalid","USER"),null,List.of()));
                mvc.perform(get("/api/analytics/symbols/resolve").param("q","previous")).andExpect(jsonPath("$.data.matches[0].symbol").value("RENAMED"));
                mvc.perform(get("/api/analytics/symbols/resolve").param("q","bseonly ind")).andExpect(jsonPath("$.data.unique").value(true));
                mvc.perform(get("/api/analytics/history/status")).andExpect(jsonPath("$.data.venues[0].completed").value(19));
                var rows=jdbc.queryForList("SELECT id,symbol,venue FROM market_listing ORDER BY id");
                assertEquals(68,rows.size());
                Collections.shuffle(rows,random);
                for (var m:rows) {
                    String symbol=m.get("symbol").toString();
                    var result=mvc.perform(get("/api/analytics/stocks/{symbol}/10y",symbol).param("listingId",m.get("id").toString()))
                            .andExpect(status().isOk()).andExpect(jsonPath("$.data.found").value(true))
                            .andExpect(jsonPath("$.data.coverage.missingArchives").value(0));
                    if (symbol.equals("NEWIPO")) result.andExpect(jsonPath("$.data.trading_days").value(1));
                    else if (symbol.equals("DELISTED")) result.andExpect(jsonPath("$.data.trading_days").value(3));
                    else result.andExpect(jsonPath("$.data.rsi14").value(100.0))
                            .andExpect(jsonPath("$.data.last_raw_close").value(m.get("venue").equals("BSE")?38.0:37.0));
                }
                mvc.perform(get("/api/analytics/stocks/peers").param("listingId",rows.get(0).get("id").toString()))
                        .andExpect(jsonPath("$.data[0].exchange").value(rows.get(0).get("venue")));
                System.out.println("Fixture statistics "+history.stats());
            } finally {
                SecurityContextHolder.clearContext();
                db.shutdown();
                jdbc.execute("DROP SCHEMA "+schema+" CASCADE");
            }
        }
    }
}
