package com.gyanwire.analytics.history;

import com.gyanwire.analytics.market.MarketAnalyticsService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import java.time.LocalDate;
import java.util.*;

@Service
public class ExchangeHistory {
    @org.springframework.beans.factory.annotation.Value("${market.archive.repair:false}")
    boolean repair;
    private final JdbcTemplate jdbc;
    private final HistoryLake lake;
    private final MarketAnalyticsService analytics;
    public ExchangeHistory(JdbcTemplate jdbc,HistoryLake lake,MarketAnalyticsService analytics) {
        this.jdbc=jdbc; this.lake=lake; this.analytics=analytics;
    }

    public List<String> symbols() {
        return jdbc.queryForList("SELECT distinct symbol FROM market_listing ORDER BY symbol",String.class);
    }

    // Keep expensive archive scans out of the keystroke path. Search only the compact directory.
    // Exact and prefix matches must rank ahead of arbitrary substrings before the result cap.
    static final String SEARCH_SQL = """
        WITH term AS (SELECT CAST(? AS VARCHAR) AS q)
        SELECT id AS "listingId",symbol,venue AS exchange,series,isin,company AS "companyName",
               bse_code AS "bseCode",status,sector,industry,listed_on,delisted_on,first_seen,last_seen,
               CASE WHEN symbol=q OR bse_code=q OR isin=q OR upper(company)=q THEN 0
                    WHEN strpos(symbol,q)=1 OR strpos(upper(company),q)=1 THEN 1
                    WHEN strpos(' ' || upper(company),' ' || q)>0 THEN 2
                    WHEN EXISTS(SELECT 1 FROM market_alias a WHERE a.listing_id=m.id AND strpos(a.symbol,q)=1) THEN 2
                    ELSE 3 END AS priority
        FROM market_directory m CROSS JOIN term
        WHERE strpos(upper(company),q)>0 OR strpos(symbol,q)>0 OR strpos(bse_code,q)>0
           OR isin=q OR EXISTS(SELECT 1 FROM market_alias a WHERE a.listing_id=m.id AND strpos(a.symbol,q)>0)
        ORDER BY priority,last_seen DESC,symbol,venue,id LIMIT 50
        """;

    public List<Map<String,Object>> search(String raw) {
        String q=raw.trim().toUpperCase(Locale.ROOT);
        if(q.isEmpty()) return List.of();
        return jdbc.queryForList(SEARCH_SQL,q);
    }

    private String issuerSymbol(Map<String,Object> listing) {
        if ("NSE".equals(listing.get("venue")) && "EQ".equals(listing.get("series"))) return String.valueOf(listing.get("symbol"));
        Object isin = listing.get("isin");
        if (!(isin instanceof String key) || key.isBlank()) return null;
        var matches = jdbc.queryForList("SELECT symbol FROM market_directory WHERE isin=? AND venue='NSE' AND series='EQ' AND delisted_on IS NULL LIMIT 2",String.class,key);
        return matches.size() == 1 ? matches.get(0) : null;
    }

    /** Resolve a quote-only request without scanning archive files or loading analytics. */
    public Map<String,Object> quoteIdentity(String symbol, Long id, String exchange) {
        String key = symbol.trim().toUpperCase(Locale.ROOT);
        String venue = exchange == null || exchange.isBlank() ? "NSE" : exchange;
        var rows = id == null ? jdbc.queryForList("""
                SELECT id AS "listingId",symbol,venue AS exchange,series,bse_code AS "bseCode",status,true AS found
                FROM market_directory WHERE symbol=? AND venue=? AND (venue<>'NSE' OR series='EQ')
                LIMIT 2
                """, key, venue) : jdbc.queryForList("""
                SELECT id AS "listingId",symbol,venue AS exchange,series,bse_code AS "bseCode",status,true AS found
                FROM market_directory WHERE id=? AND symbol=? AND (?='' OR venue=?)
                """, id, key, exchange, exchange);
        if (rows.size() == 1) return rows.get(0);
        // Legacy NSE symbol requests may precede the archival directory; never guess a BSE identity.
        if (rows.isEmpty() && id == null && "NSE".equals(venue))
            return Map.of("symbol",key,"exchange",venue,"found",true);
        return Map.of("symbol",key,"found",false);
    }

    /** Exact active BSE listing; never resolve from a display name or bare NSE symbol. */
    public Map<String,Object> researchIdentity(String symbol, Long id, String isin) {
        String key=symbol.trim().toUpperCase(Locale.ROOT);
        String wantedIsin=Objects.toString(isin,"").trim().toUpperCase(Locale.ROOT);
        var rows=jdbc.queryForList("""
                SELECT id AS "listingId",symbol,venue,isin,bse_code AS "bseCode",company AS "companyName",sector
                FROM market_directory WHERE venue='BSE' AND symbol=?
                  AND (CAST(? AS bigint) IS NULL OR id=?) AND (?='' OR isin=?)
                  AND delisted_on IS NULL AND upper(coalesce(status,'')) NOT IN ('SUSPENDED','DELISTED')
                LIMIT 2
                """,key,id,id,wantedIsin,wantedIsin);
        if(rows.size()!=1) return Map.of();
        var result=new LinkedHashMap<>(rows.get(0));
        String issuer=issuerSymbol(result);
        if(issuer!=null) result.put("issuerSymbol",issuer);
        return result;
    }

    public List<Map<String,Object>> peers(long id) {
        return peers(id, null);
    }

    public List<Map<String,Object>> peers(long id, String sector) {
        var selected = jdbc.queryForList("SELECT * FROM market_directory WHERE id=?",id);
        if (selected.size() == 1) {
            var selectedListing=selected.get(0);
            var classification=IssuerPeerGroups.classification(selectedListing.get("isin"));
            if(!classification.isEmpty()) {
                // Use exact issuer membership, never the provider's conflicting sector.
                var verified=new ArrayList<Map<String,Object>>();
                for(String isin:IssuerPeerGroups.peerIsins(selectedListing.get("isin"))) {
                    var listings=jdbc.queryForList("""
                        SELECT * FROM market_directory WHERE isin=? AND delisted_on IS NULL
                          AND status NOT IN ('SUSPENDED','DELISTED') AND (venue='BSE' OR (venue='NSE' AND series='EQ'))
                        ORDER BY CASE WHEN venue='NSE' THEN 0 ELSE 1 END,id LIMIT 3
                        """,isin);
                    // Accept one unambiguous preferred listing only.
                    if(listings.isEmpty()) continue;
                    var candidate=listings.get(0);
                    if(listings.stream().filter(l->Objects.equals(l.get("venue"),candidate.get("venue"))).count()!=1) continue;
                    var peer=analytics.classifiedPeer(candidate,LocalDate.now(com.gyanwire.analytics.jobs.TradingCalendarService.IST));
                    var peerClass=IssuerPeerGroups.classification(isin);
                    peer.put("peerClassification",peerClass);
                    peer.put("relatedPeer",!Objects.equals(classification.get("industry"),peerClass.get("industry")));
                    verified.add(peer);
                }
                return verified;
            }
            String issuer = issuerSymbol(selected.get(0));
            if (issuer != null) {
                // Seed discovery from the exchange directory's exact industry,
                // even when those issuers have never been searched in the app.
                // The analytics service bounds provider requests; the client
                // still verifies each candidate's complete taxonomy and evidence.
                var references = jdbc.queryForList("""
                    SELECT DISTINCT ON (p.isin) p.symbol
                    FROM market_directory p JOIN market_directory m ON m.id=?
                    WHERE p.venue='NSE' AND p.series='EQ' AND p.isin IS NOT NULL AND p.isin<>m.isin
                      AND p.delisted_on IS NULL AND p.status NOT IN ('SUSPENDED','DELISTED')
                      AND lower(trim(p.sector))=lower(trim(m.sector))
                      AND lower(trim(p.industry))=lower(trim(m.industry))
                      AND lower(trim(m.industry)) NOT IN ('','unknown','nse/bse','n/a','na','unclassified','other','-')
                    ORDER BY p.isin,p.last_seen DESC LIMIT 12
                    """,String.class,id);
                var discovered = analytics.discoverStandingPeers(issuer, sector, references);
                if (!discovered.isEmpty()) return discovered;
            } else if ("BSE".equals(selected.get(0).get("venue"))) {
                var m=selected.get(0);
                var discovered=analytics.discoverBseStandingPeers(Objects.toString(m.get("symbol"),""),
                        Objects.toString(m.get("bse_code"),""),Objects.toString(m.get("isin"),""));
                if (!discovered.isEmpty()) return discovered;
            }
        }
        var candidates=jdbc.queryForList("""
            SELECT DISTINCT ON (p.symbol) p.symbol,p.company AS "companyName",p.venue AS exchange,p.sector,p.industry,
            p.id AS "listingId",true AS found,true AS "referenceOnly"
            FROM market_directory p JOIN market_directory m ON m.id=?
            WHERE p.venue=m.venue AND p.symbol<>m.symbol AND p.sector=m.sector
              AND (m.industry IS NULL OR p.industry=m.industry) AND p.delisted_on IS NULL
              AND p.sector<>'' AND (p.isin IS NULL OR m.isin IS NULL OR p.isin<>m.isin)
            ORDER BY p.symbol,p.last_seen DESC LIMIT 12
            """,id);
        LocalDate today=LocalDate.now(com.gyanwire.analytics.jobs.TradingCalendarService.IST);
        return candidates.stream().map(row->analytics.attachLocalExchangeFacts(row,today)).toList();
    }

    public Map<String,Object> analyze(String symbol,Long id,String exchange,int years,LocalDate end) {
        String key=symbol.trim().toUpperCase(Locale.ROOT);
        var listings=id==null ? jdbc.queryForList("""
            SELECT * FROM market_directory m WHERE (symbol=? OR bse_code=? OR EXISTS
              (SELECT FROM market_alias a WHERE a.listing_id=m.id AND a.symbol=?))
              AND (?='' OR venue=?) AND (?<>'NSE' OR series='EQ') ORDER BY last_seen DESC LIMIT 2
            """,key,key,key,exchange,exchange,exchange.toUpperCase(Locale.ROOT))
            : jdbc.queryForList("SELECT * FROM market_directory WHERE id=? AND symbol=? AND (?='' OR venue=?)",id,key,exchange,exchange);
        // Catalog/provider fallback remains available even after a partial exchange bootstrap.
        // Never fall back for an explicit archive ID or BSE-qualified request: that could mix venues.
        if (listings.isEmpty() && id==null && (exchange.isEmpty() || "NSE".equalsIgnoreCase(exchange))) return null;
        if (listings.size()!=1) return Map.of("found",false,"symbol",symbol,"message","Select a specific exchange and series from search.");
        var m=listings.get(0);
        String venue=m.get("venue").toString();
        long listing=((Number)m.get("id")).longValue();
        int span=Math.min(50,Math.max(1,years));
        LocalDate start=end.minusYears(span);
        if (m.get("listed_on")!=null && date(m,"listed_on").isAfter(start)) start=date(m,"listed_on");
        LocalDate stop=m.get("delisted_on")==null ? end : date(m,"delisted_on");
        if (stop.isAfter(end)) stop=end;
        var sessions=jdbc.queryForList("""
            SELECT d,a.state,a.parquet_path,coalesce(s.is_open,t.is_trading_day) confirmed
            FROM (SELECT ?::date + i d FROM generate_series(0,?::date-?::date) i) days
            LEFT JOIN market_archive a ON a.venue=? AND a.session_date=d
            LEFT JOIN market_session s ON s.venue=? AND s.session_date=d
            LEFT JOIN trading_calendar t ON t.exchange=? AND t.trade_date=d
            WHERE a.state='PUBLISHED' OR coalesce(s.is_open,t.is_trading_day,extract(isodow from d)<=5)
            ORDER BY d
            """,start,stop,start,venue,venue,venue);
        var paths=new LinkedHashSet<String>();
        List<String> gaps=new ArrayList<>();
        int published=0,unconfirmed=0;
        for (var s:sessions) {
            if ("PUBLISHED".equals(s.get("state"))) {
                paths.add(s.get("parquet_path").toString());
                published++;
            } else {
                gaps.add(s.get("d").toString());
                if (s.get("confirmed")==null) unconfirmed++;
            }
        }
        // Only prioritize already scheduled sessions. Never launch a backfill from an HTTP request.
        if (repair && !gaps.isEmpty()) jdbc.update("""
            UPDATE market_archive SET requested_at=now() WHERE venue=? AND session_date BETWEEN ? AND ?
              AND state IN ('PENDING','MISSING','FAILED') AND requested_at IS NULL
            """,venue,start,stop);
        var bars=lake.read(List.copyOf(paths),m.get("instrument").toString(),start,stop);
        boolean verified=!bars.isEmpty() && m.get("actions_verified_from")!=null && m.get("actions_verified_through")!=null
                && !date(m,"actions_verified_from").isAfter(date(bars.get(0),"date"))
                && !date(m,"actions_verified_through").isBefore(date(bars.get(bars.size()-1),"date"));
        var actions=new HashMap<LocalDate,Event>();
        jdbc.query("SELECT ex_date,shares_per_old,cash_per_old FROM market_action WHERE listing_id=? AND ex_date BETWEEN ? AND ?",
                (org.springframework.jdbc.core.RowCallbackHandler)rs -> actions.put(rs.getDate(1).toLocalDate(),new Event(rs.getDouble(2),rs.getDouble(3))),listing,start,stop);
        if (verified) verified=adjust(bars,actions);
        if (!verified) for (var b:bars) {
            b.put("close",b.get("rawClose"));
            b.remove("splitAdjustedClose");
        }
        var result=new LinkedHashMap<String,Object>();
        if (bars.isEmpty()) {
            result.put("found",false);
            result.put("message","No published trades in this window. Check archive coverage or choose a longer period.");
        } else {
            result.putAll(analytics.exchangeAnalytics(m.get("symbol").toString(),bars,span,start,verified,gaps.isEmpty()));
            result.put("ohlcv",bars);
        }
        result.put("listingId",listing);
        result.put("symbol",m.get("symbol"));
        result.put("exchange",venue);
        result.put("series",m.get("series"));
        result.put("bseCode",m.get("bse_code"));
        result.put("isin",m.get("isin"));
        result.put("sector",m.get("sector"));
        result.put("industry",m.get("industry"));
        result.put("companyName",m.get("company"));
        result.put("source","EXCHANGE_PARQUET");
        result.put("coverage",Map.of("missingArchives",gaps.size(),"unconfirmedSessions",unconfirmed,
                "missingSample",gaps.stream().limit(10).toList(),"publishedSessions",published,
                "sessionsWithoutTrade",published-bars.size(),"observations",bars.size(),
                "basis",verified?"TOTAL_RETURN":"RAW_UNVERIFIED_ACTIONS",
                "firstSeen",m.get("first_seen"),"lastSeen",m.get("last_seen")));
        result.put("masterSector",m.get("sector"));
        result.put("masterIndustry",m.get("industry"));
        result.put("status",m.get("status"));
        result.put("listedOn",m.get("listed_on"));
        result.put("delistedOn",m.get("delisted_on"));
        var archive = analytics.attachLocalExchangeFacts(result,end);
        var restored=analytics.restoreListingAnalysis(archive, Objects.toString(m.get("series"),""),
                Objects.toString(m.get("bse_code"),""), issuerSymbol(m), span, stop);
        var classification=IssuerPeerGroups.classification(m.get("isin"));
        if(classification.isEmpty())return restored;
        var enriched=new LinkedHashMap<>(restored);
        enriched.put("peerClassification",classification);
        return enriched;
    }

    private static LocalDate date(Map<String,Object> m,String k) { return LocalDate.parse(m.get(k).toString()); }
    record Event(double shares,double cash) {}

    // Reinvest cash per old share at ex-date close. Never bridge an action missing its ex-date bar.
    static boolean adjust(List<Map<String,Object>> bars,Map<LocalDate,Event> events) {
        double split=1,total=1;
        int matched=0;
        for (int i=bars.size()-1;i>=0;i--) {
            var b=bars.get(i);
            double raw=((Number)b.get("rawClose")).doubleValue();
            b.put("splitAdjustedClose",raw/split);
            b.put("close",raw/total);
            Event e=events.get(date(b,"date"));
            if (e!=null) {
                split*=e.shares();
                total*=e.shares()+e.cash()/raw;
                matched++;
            }
        }
        return matched==events.size();
    }

    public Map<String,Object> stats() {
        return Map.of("venues",jdbc.queryForList("""
            SELECT venue,(SELECT count(*) FROM market_listing m WHERE m.venue=a.venue) securities,
             sum(records) records,min(session_date) FILTER(WHERE state='PUBLISHED') earliest,
             max(session_date) FILTER(WHERE state='PUBLISHED') latest,max(published_at) synced,
             count(*) FILTER(WHERE state='PUBLISHED') completed,count(*) FILTER(WHERE state<>'HOLIDAY') expected,
             count(*) FILTER(WHERE state='FAILED') failed,count(*) FILTER(WHERE state='MISSING') missing,
             sum(raw_bytes)+(SELECT coalesce(sum(bytes),0) FROM
                (SELECT max(parquet_bytes) bytes FROM market_archive b WHERE b.venue=a.venue GROUP BY parquet_path) parts) active_bytes
            FROM market_archive a GROUP BY venue ORDER BY venue
            """),"issues",jdbc.queryForList("""
            SELECT venue,session_date,state,attempts,retry_at FROM market_archive
            WHERE state IN ('FAILED','MISSING') ORDER BY session_date DESC,venue LIMIT 100
            """),"postgresBytes",jdbc.queryForObject("SELECT pg_database_size(current_database())",Long.class));
    }
}
