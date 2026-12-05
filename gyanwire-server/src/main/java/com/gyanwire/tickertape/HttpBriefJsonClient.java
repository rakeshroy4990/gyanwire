package com.gyanwire.tickertape;

import com.gyanwire.research.engine.UrlGuard;
import org.springframework.stereotype.Component;

import java.net.InetAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Locale;
import java.util.Set;

@Component
public class HttpBriefJsonClient implements BriefJsonClient {

    private static final Set<String> HOSTS = Set.of(
            "api.moneycontrol.com",
            "api.tickertape.in",
            "stockanalysis.com"
    );
    private static final int MAX_CHARS = 200_000;

    private final HttpClient http;

    public HttpBriefJsonClient() {
        this.http = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofSeconds(8))
                .build();
    }

    @Override
    public String get(String url) {
        try {
            URI uri = URI.create(url);
            if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null) return "";
            if (!HOSTS.contains(uri.getHost().toLowerCase(Locale.ROOT))) return "";
            UrlGuard.check(uri, InetAddress::getAllByName);
            HttpRequest request = HttpRequest.newBuilder(uri)
                    .timeout(Duration.ofSeconds(8))
                    .header("User-Agent", "Mozilla/5.0 (compatible; GyanwireResearch/1.0)")
                    .header("Accept", "application/json")
                    .header("Referer", "https://www.moneycontrol.com/")
                    .GET()
                    .build();
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) return "";
            String body = response.body();
            if (body == null || body.length() > MAX_CHARS) return "";
            return body;
        } catch (Exception ex) {
            return "";
        }
    }
}
