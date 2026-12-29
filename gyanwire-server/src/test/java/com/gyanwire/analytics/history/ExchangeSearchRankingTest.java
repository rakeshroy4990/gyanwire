package com.gyanwire.analytics.history;

import org.junit.jupiter.api.Test;
import java.sql.DriverManager;
import java.util.ArrayList;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

class ExchangeSearchRankingTest {
    @Test void exactAndPrefixResultsSurviveLargeSubstringMatchSet() throws Exception {
        // Exercise the same portable SQL with a disposable embedded directory, not the shared DB.
        try (var conn=DriverManager.getConnection("jdbc:duckdb:")) {
            try (var st=conn.createStatement()) {
                st.execute("CREATE TABLE market_directory (id BIGINT, symbol VARCHAR, venue VARCHAR, series VARCHAR, isin VARCHAR, company VARCHAR, bse_code VARCHAR, status VARCHAR, sector VARCHAR, industry VARCHAR, listed_on DATE, delisted_on DATE, first_seen DATE, last_seen DATE)");
                st.execute("CREATE TABLE market_alias (listing_id BIGINT, symbol VARCHAR)");
                st.execute("INSERT INTO market_directory SELECT i,'AAA'||i,'NSE','EQ','INE'||i,'AGARWAL COMPANY '||i,NULL,'UNKNOWN',NULL,NULL,NULL,NULL,DATE '2026-12-23',DATE '2026-12-23' FROM range(1,101) t(i)");
                st.execute("INSERT INTO market_directory VALUES (101,'WALCHANNAG','NSE','EQ','INE711A01022','WALCHANDNAGAR INDUSTRIES',NULL,'UNKNOWN',NULL,NULL,NULL,NULL,DATE '2026-12-23',DATE '2026-12-23'),(102,'WALCHANNAG','BSE','B','INE711A01022','WALCHANDNAGAR INDUSTRIES LTD.','507410','UNKNOWN',NULL,NULL,NULL,NULL,DATE '2026-12-23',DATE '2026-12-23')");
            }
            try(var ps=conn.prepareStatement(ExchangeHistory.SEARCH_SQL)) {
                ps.setString(1,"WAL");
                List<String> rows=new ArrayList<>();
                try(var rs=ps.executeQuery()) {while(rs.next())rows.add(rs.getString("symbol")+":"+rs.getString("exchange"));}
                assertEquals(50,rows.size());
                assertEquals(List.of("WALCHANNAG:BSE","WALCHANNAG:NSE"),rows.subList(0,2));
                ps.setString(1,"507410");
                try(var rs=ps.executeQuery()) {assertTrue(rs.next()); assertEquals("BSE",rs.getString("exchange")); assertEquals(0,rs.getInt("priority")); assertFalse(rs.next());}
            }
        }
    }
}
