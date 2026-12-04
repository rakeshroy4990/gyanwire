package com.gyanwire.tickertape;

import java.util.List;
import java.util.Map;

public interface TickertapeTransport {

    Exchange get(String url, Map<String, String> headers);

    Exchange post(String url, Map<String, String> headers, String body, String contentType);

    record Exchange(int status, Map<String, List<String>> headers, String body, String url) {
        public Exchange(int status, Map<String, List<String>> headers, String body) {
            this(status, headers, body, null);
        }
    }
}
