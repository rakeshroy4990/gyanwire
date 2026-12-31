package com.gyanwire.analytics.history;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import static org.junit.jupiter.api.Assertions.*;

class IndustryClassificationSyncTest {
    private final ObjectMapper mapper=new ObjectMapper();

    private String quote(String symbol,String isin,String group,String industry,String code) {
        return """
            {"info":{"symbol":"%s","isin":"%s"},"industryInfo":{"industry":"%s","basicIndustry":"%s","basicIndustryCode":"%s"}}
            """.formatted(symbol,isin,group,industry,code);
    }
    @Test void fullPublishedTaxonomySupportsArbitraryIndustryMembership() throws Exception {
        var taxonomy=IndustryClassificationSync.loadTaxonomy(null);
        assertEquals(197,taxonomy.size());
        for(String[] example:new String[][]{
                {"THERMAX","INE152A01029","Electrical Equipment","Heavy Electrical Equipment","IN070203001"},
                {"LICI","INE0J1Y01017","Insurance","Life Insurance","IN050104002"},
                {"ISGEC","INE858B01029","Construction","Civil Construction","IN070101001"},
                {"JNKINDIA","INE0OAF01028","Industrial Manufacturing","Industrial Products","IN070204008"},
                {"UNSEEN","INE123A01012","Healthcare Services","Hospital","IN060103001"},
                {"ANY","INE123A01012","Banks","Private Sector Bank","IN050102002"}}) {
            var member=IndustryClassificationSync.parseQuote(mapper,quote(example[0],example[1],example[2],example[3],""),example[0],example[1],taxonomy).orElseThrow();
            assertEquals(example[4],member.taxonomy().code());
        }
    }

    @Test void rejectsIssuerMismatchAndUnknownOrConflictingTaxonomy() throws Exception {
        var taxonomy=IndustryClassificationSync.loadTaxonomy(null);
        assertTrue(IndustryClassificationSync.parseQuote(mapper,quote("OTHER","INE152A01029","Electrical Equipment","Heavy Electrical Equipment",""),"THERMAX","INE152A01029",taxonomy).isEmpty());
        assertTrue(IndustryClassificationSync.parseQuote(mapper,quote("THERMAX","INE123A01012","Electrical Equipment","Heavy Electrical Equipment",""),"THERMAX","INE152A01029",taxonomy).isEmpty());
        assertTrue(IndustryClassificationSync.parseQuote(mapper,quote("THERMAX","INE152A01029","Industrials","New Industry",""),"THERMAX","INE152A01029",taxonomy).isEmpty());
        assertTrue(IndustryClassificationSync.parseQuote(mapper,quote("THERMAX","INE152A01029","Electrical Equipment","Heavy Electrical Equipment","IN050104002"),"THERMAX","INE152A01029",taxonomy).isEmpty());
    }

    @Test void rejectsConflictingOverrideTaxonomy(@TempDir Path dir) throws Exception {
        var file=dir.resolve("taxonomy.csv");
        Files.writeString(file,"basic_industry_code,industry_group,basic_industry\nIN070203001,Electrical Equipment,Heavy Electrical Equipment\nIN070203002,Electrical Equipment,Heavy Electrical Equipment\n");
        assertThrows(java.io.IOException.class,()->IndustryClassificationSync.loadTaxonomy(file));
    }
}
