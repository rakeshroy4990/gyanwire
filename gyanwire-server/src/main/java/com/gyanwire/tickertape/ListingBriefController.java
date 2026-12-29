package com.gyanwire.tickertape;

import com.gyanwire.analytics.history.ExchangeHistory;
import com.gyanwire.auth.security.AuthUserPrincipal;
import com.gyanwire.controller.dto.StandardApiResponse;
import com.gyanwire.research.ResearchException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

@RestController
public class ListingBriefController {
    private final HoldingBriefService briefs;
    private final ExchangeHistory history;
    public ListingBriefController(HoldingBriefService briefs, ExchangeHistory history) {
        this.briefs=briefs; this.history=history;
    }
    @GetMapping("/api/integrations/tickertape/brief/listing")
    public StandardApiResponse<Map<String,Object>> brief(@RequestParam String symbol,
            @RequestParam(required=false) Long listingId, @RequestParam(required=false) String isin) {
        var auth=SecurityContextHolder.getContext().getAuthentication();
        if(auth==null || !(auth.getPrincipal() instanceof AuthUserPrincipal principal))
            throw new ResearchException("Sign in to connect Tickertape.","AUTH_UNAUTHORIZED",401);
        if(!symbol.matches("[A-Za-z0-9&_.-]{1,32}") || (isin!=null && !isin.isBlank() && !isin.matches("INE[A-Z0-9]{9}")))
            throw new ResearchException("Invalid listing identity.","INVALID_LISTING",400);
        return StandardApiResponse.success("OK",briefs.lookupListing(principal.id(),history.researchIdentity(symbol,listingId,isin)));
    }
}
