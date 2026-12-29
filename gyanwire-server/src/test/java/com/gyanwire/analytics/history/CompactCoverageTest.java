package com.gyanwire.analytics.history;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import java.nio.file.*;
import com.gyanwire.analytics.duckdb.*;
import org.junit.jupiter.api.io.TempDir;
import java.sql.DriverManager;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

/** Offline mirror audit. Never connects to the configured app DB or remote services. */
class CompactCoverageTest {
    @Test
    @EnabledIfEnvironmentVariable(named="GW_COMPACT_MIRROR", matches=".+")
    void repeatImportAndVerifyStratifiedSample() throws Exception {
        Path root=Path.of(System.getenv("GW_COMPACT_MIRROR"));
        var pairs=HistoryMirrorBatch.inventory(root,1,"","",100);
        assertEquals(1,pairs.size());
        var day=pairs.get(0);
        try(var db=DriverManager.getConnection("jdbc:duckdb:");var stmt=db.createStatement()) {
            stmt.execute("CREATE TABLE candles(venue VARCHAR, instrument VARCHAR, isin VARCHAR, d DATE, raw_close DOUBLE, PRIMARY KEY(venue,instrument,d))");
            var byIsin=new TreeMap<String,Set<String>>();
            int total=0;
            for(int pass=0;pass<2;pass++) {
                for(var src:day.sources()) {
                    var bars=BhavCopy.parse(src.venue(),src.date(),Files.readAllBytes(src.path()));
                    if(pass==0) total+=bars.size();
                    db.setAutoCommit(false);
                    try(var ps=db.prepareStatement("INSERT OR IGNORE INTO candles VALUES (?,?,?,?,?)")){
                        for(var bar:bars){
                            ps.setString(1,src.venue().name());
                            ps.setString(2,bar.instrument());
                            ps.setString(3,bar.isin());
                            ps.setObject(4,src.date());
                            ps.setDouble(5,bar.close());
                            ps.addBatch();
                            if(bar.isin().startsWith("INE") && bar.close()>0)
                                byIsin.computeIfAbsent(bar.isin(),k->new TreeSet<>()).add(src.venue().name());
                        }
                        ps.executeBatch();
                    }
                    db.commit();
                    db.setAutoCommit(true);
                }
                try(var rs=stmt.executeQuery("SELECT count(*) FROM candles")){
                    assertTrue(rs.next());
                    assertEquals(total,rs.getInt(1));
                    System.out.println("Offline "+day.date()+" import "+(pass+1)+" rows "+total);
                }
            }
            var ids=new ArrayList<>(byIsin.keySet());
            Collections.shuffle(ids,new Random(20261228L));
            var used=new HashSet<String>();
            for(String group:List.of("NSE","BSE","DUAL-NSE","DUAL-BSE")){
                String venue=group.replace("DUAL-","");
                var batch=ids.stream().filter(id->!used.contains(id) && byIsin.get(id).contains(venue)
                        && byIsin.get(id).size()==(group.startsWith("DUAL")?2:1)).limit(25).toList();
                try(var ps=db.prepareStatement("SELECT count(*) FROM candles WHERE venue=? AND isin=? AND d=? AND raw_close>0")){
                    for(String id:batch){
                        assertTrue(used.add(id));
                        ps.setString(1,venue); ps.setString(2,id); ps.setObject(3,day.date());
                        try(var rs=ps.executeQuery()){assertTrue(rs.next());assertTrue(rs.getInt(1)>0);}
                    }
                }
                System.out.println(group+" dated close present "+batch.size()+"/"+batch.size());
            }
            assertEquals(100,used.size(),"Full mirror audit requires 25 distinct issuers per group");
        }
    }

    @Test
    @EnabledIfEnvironmentVariable(named="GW_COMPACT_MIRROR", matches=".+")
    void verifyExchangeParquetWithFreshReader(@TempDir Path temp) throws Exception {
        var day = HistoryMirrorBatch.inventory(Path.of(System.getenv("GW_COMPACT_MIRROR")),1,"","",100).get(0);
        var props = new AnalyticsProperties();
        props.setLocalDir(temp.toString());
        props.setSpillDir(temp.resolve("spill").toString());
        var storage = new LocalLakeStorage(props);
        for (var src : day.sources()) {
            var bars = BhavCopy.parse(src.venue(),src.date(),Files.readAllBytes(src.path()));
            var writer = new DuckDbEngine(props);
            HistoryLake.Published object;
            try { object = new HistoryLake(writer,storage).publish(src.venue().name(),day.date(),bars); }
            finally { writer.shutdown(); }
            var reader = new DuckDbEngine(props);
            try {
                var lake = new HistoryLake(reader,storage);
                for (int i=0; i<bars.size(); i+=Math.max(1,bars.size()/50)) {
                    var bar = bars.get(i);
                    var rows = lake.read(List.of(object.path()),bar.instrument(),day.date(),day.date());
                    assertEquals(1,rows.size());
                    assertEquals(bar.close(),rows.get(0).get("rawClose"));
                    assertEquals(bar.volume(),rows.get(0).get("volume"));
                }
            } finally { reader.shutdown(); }
        }
    }
}
