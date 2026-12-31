package com.gyanwire.analytics.history;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.analytics.jobs.TradingCalendarService;
import org.apache.commons.csv.CSVFormat;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.Reader;
import java.io.InputStreamReader;
import org.springframework.core.io.ClassPathResource;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.LocalDate;
import java.util.*;

/**
 * Opt-in, bounded reference-data backfill, independent of fundamentals.
 * Use a licensed/authorized taxonomy export; no inference from provider sectors.
 * An exchange denial or network failure stops the run, preserving saved data.
 */
@Service
public class IndustryClassificationSync {
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    public IndustryClassificationSync(JdbcTemplate jdbc,ObjectMapper mapper) {
        this.jdbc=jdbc;
        this.mapper=mapper;
    }

    record Taxonomy(String code,String group,String industry) {}
    record Member(String isin,Taxonomy taxonomy) {}

    private static String key(String group,String industry) {
        return normalize(group)+"\n"+normalize(industry);
    }

    private static String normalize(String value) {
        // Compare exact words, ignoring Unicode dash/spacing/punctuation differences.
        return value.toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}]", "");
    }

    static Map<String,Taxonomy> loadTaxonomy(Path taxonomyFile) throws IOException {
        try (Reader reader=taxonomyFile!=null?Files.newBufferedReader(taxonomyFile):
                new InputStreamReader(new ClassPathResource("analytics/nse-industry-taxonomy-2023-07.csv").getInputStream(),StandardCharsets.UTF_8)) {
            return loadTaxonomy(reader);
        }
    }

    private static Map<String,Taxonomy> loadTaxonomy(Reader reader) throws IOException {
        var result=new HashMap<String,Taxonomy>();
        var codes=new HashMap<String,Taxonomy>();
        try(var csv=CSVFormat.DEFAULT.builder().setHeader().setSkipHeaderRecord(true).setTrim(true).build().parse(reader)) {
            for(var row:csv) {
                var t=new Taxonomy(row.get("basic_industry_code").toUpperCase(Locale.ROOT),row.get("industry_group"),row.get("basic_industry"));
                if(!t.code.matches("IN[0-9]{9}")||t.group.isBlank()||t.industry.isBlank())throw new IOException("Invalid industry taxonomy");
                var previous=result.putIfAbsent(key(t.group,t.industry),t);
                var previousCode=codes.putIfAbsent(t.code,t);
                if(previous!=null&&!previous.equals(t)||previousCode!=null&&!previousCode.equals(t))
                    throw new IOException("Ambiguous industry taxonomy");
            }
        }
        if(result.isEmpty())throw new IOException("Industry taxonomy is empty");
        return result;
    }

    static Optional<Member> parseQuote(ObjectMapper mapper,String body,String symbol,String expectedIsin,Map<String,Taxonomy> taxonomy) throws IOException {
        var root=mapper.readTree(body);
        var info=root.path("info");
        var industry=root.path("industryInfo");
        if(!symbol.equalsIgnoreCase(info.path("symbol").asText()) ||
                !expectedIsin.matches("INE[A-Z0-9]{9}") || !expectedIsin.equals(info.path("isin").asText())
                || info.path("isETFSec").asBoolean() || info.path("isSuspended").asBoolean())
            return Optional.empty();
        var t=taxonomy.get(key(industry.path("industry").asText(),industry.path("basicIndustry").asText()));
        // If the source includes a code it must agree with the supplied taxonomy.
        var sourceCode=industry.path("basicIndustryCode").asText();
        if(t==null || (!sourceCode.isBlank()&&!sourceCode.equals(t.code)))return Optional.empty();
        return Optional.of(new Member(expectedIsin,t));
    }

    static final String PENDING_SQL="""
        SELECT DISTINCT ON (p.isin) p.symbol,p.isin
        FROM market_directory p
        LEFT JOIN issuer_industry_master c ON p.isin=c.isin
        LEFT JOIN issuer_industry_sync_state s ON p.isin=s.isin
        WHERE p.venue='NSE' AND p.series='EQ' AND p.isin ~ '^INE[A-Z0-9]{9}$'
          AND p.delisted_on IS NULL AND p.status NOT IN ('SUSPENDED','DELISTED')
          AND (c.isin IS NULL OR c.observed_on < ?)
          AND (s.retry_on IS NULL OR s.retry_on <= ?)
        ORDER BY p.isin,p.last_seen DESC,p.id LIMIT ?
        """;

    /**
     * Network access is explicit: only invoke when the operator is permitted to
     * use the exchange quote source. BSE-only issuers need a separate export.
     */
    public Map<String,Integer> sync(Path taxonomyFile,int limit) throws Exception {
        var taxonomy=loadTaxonomy(taxonomyFile);
        LocalDate today=LocalDate.now(TradingCalendarService.IST);
        var candidates=jdbc.queryForList(PENDING_SQL,today.minusDays(90),today,Math.max(1,Math.min(200,limit)));
        var http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
        int saved=0,unmatched=0,failed=0;
        for(var row:candidates) {
            String symbol=Objects.toString(row.get("symbol"),""),isin=Objects.toString(row.get("isin"),"");
            URI uri=URI.create("https://www.nseindia.in/api/quote-equity?symbol="+URLEncoder.encode(symbol,StandardCharsets.UTF_8));
            Optional<Member> member;
            try {
                var request=HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(8))
                        .header("Accept","application/json").header("User-Agent","GyanwireResearch/1.0").GET().build();
                var response=http.send(request,HttpResponse.BodyHandlers.ofString());
                if(response.statusCode()!=200||response.body().length()>2_000_000) {failed++;break;}
                member=parseQuote(mapper,response.body(),symbol,isin,taxonomy);
            } catch(InterruptedException ex) {Thread.currentThread().interrupt();throw ex;}
            catch(IOException ex) {failed++;break;}
            if(member.isPresent()) {
                var t=member.get().taxonomy();
                jdbc.update("""
                    INSERT INTO issuer_industry_master(isin,basic_industry_code,industry_group,basic_industry,source_url,observed_on)
                    VALUES (?,?,?,?,?,?) ON CONFLICT(isin) DO UPDATE SET basic_industry_code=excluded.basic_industry_code,
                    industry_group=excluded.industry_group,basic_industry=excluded.basic_industry,
                    source_url=excluded.source_url,observed_on=excluded.observed_on
                    WHERE excluded.observed_on>=issuer_industry_master.observed_on
                    """,isin,t.code,t.group,t.industry,uri.toString(),today);
                jdbc.update("DELETE FROM issuer_industry_sync_state WHERE isin=?",isin);
                saved++;
            } else {
                // Missing/mismatched classification is not an empty industry roster.
                jdbc.update("""
                    INSERT INTO issuer_industry_sync_state(isin,retry_on) VALUES (?,?)
                    ON CONFLICT(isin) DO UPDATE SET retry_on=excluded.retry_on
                    """,isin,today.plusDays(7));
                unmatched++;
            }
            Thread.sleep(1000);
        }
        return Map.of("selected",candidates.size(),"saved",saved,"unmatched",unmatched,"sourceFailures",failed);
    }
}
