package com.gyanwire.tickertape;

import com.gyanwire.research.ResearchException;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Component
public class JdkTickertapeTransport implements TickertapeTransport {

    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(8))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();

    public JdkTickertapeTransport() {}

    @Override
    public Exchange get(String url, Map<String, String> headers) {
        return send("GET", url, headers, null, null);
    }

    @Override
    public Exchange post(String url, Map<String, String> headers, String body, String contentType) {
        return send("POST", url, headers, body, contentType);
    }

    private Exchange send(String method, String url, Map<String, String> headers, String body, String contentType) {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(20));
        if (headers != null) headers.forEach(builder::header);
        if ("POST".equals(method)) {
            if (contentType != null && !contentType.isBlank()) builder.header("Content-Type", contentType);
            builder.POST(HttpRequest.BodyPublishers.ofString(body == null ? "" : body));
        } else {
            builder.GET();
        }
        try {
            HttpResponse<String> response = http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
            Map<String, List<String>> copied = new LinkedHashMap<>();
            response.headers().map().forEach(copied::put);
            return new Exchange(response.statusCode(), copied, response.body(), response.uri().toString());
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new ResearchException("Tickertape did not respond.", "TICKERTAPE_UNAVAILABLE", 502);
        } catch (IOException ex) {
            throw new ResearchException("Tickertape did not respond.", "TICKERTAPE_UNAVAILABLE", 502);
        }
    }
}
