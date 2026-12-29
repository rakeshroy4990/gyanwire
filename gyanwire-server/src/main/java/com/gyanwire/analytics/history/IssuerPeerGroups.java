package com.gyanwire.analytics.history;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.core.io.ClassPathResource;
import java.util.*;

/** Curated issuer classifications, keyed by verified ISIN (not the provider's broad sector).
 * Direct and related businesses are kept separate; the latter never enter industry valuation. */
final class IssuerPeerGroups {
    private record Entry(String isin,String symbol,String group,String industry,String model,String sourceUrl) {}
    private static final List<Entry> ENTRIES=load();
    private IssuerPeerGroups() {}
    private static List<Entry> load() {
        try(var in=new ClassPathResource("analytics/issuer-peer-groups.json").getInputStream()) {
            return new ObjectMapper().readValue(in,new TypeReference<List<Entry>>(){});
        } catch(Exception ex) { throw new IllegalStateException("Invalid issuer peer classifications",ex); }
    }
    static Map<String,Object> classification(Object isin) {
        return ENTRIES.stream().filter(e->e.isin().equals(isin)).findFirst().map(e->Map.<String,Object>of(
                "group",e.group(),"industry",e.industry(),"model",e.model(),"sourceUrl",e.sourceUrl())).orElse(Map.of());
    }
    static List<String> peerIsins(Object isin) {
        var self=ENTRIES.stream().filter(e->e.isin().equals(isin)).findFirst();
        if(self.isEmpty())return List.of();
        return ENTRIES.stream().filter(e->!e.isin().equals(isin)&&e.group().equals(self.get().group()))
                .sorted(Comparator.comparing(e->!e.industry().equals(self.get().industry())))
                .map(Entry::isin).toList();
    }
}
