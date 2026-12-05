package com.gyanwire.tickertape;

/** Reads one public JSON document. Callers pass a fixed host, never a person-supplied URL. */
public interface BriefJsonClient {
    String get(String url);
}
