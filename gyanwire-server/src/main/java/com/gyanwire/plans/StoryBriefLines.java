package com.gyanwire.plans;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** A sourced line is kept only when its sentence is on a page the search returned. */
public final class StoryBriefLines {

    public static final List<String> FIELDS = List.of(
            "whatHappened", "numbers", "who", "whoPays", "existing", "constraint");

    private StoryBriefLines() {
    }

    public record Page(String url, String text) {
    }

    public record Line(String field, String text, String url, String sentence) {
    }

    public static List<Line> keep(List<Line> proposed, List<Page> pages) {
        if (proposed == null || proposed.isEmpty() || pages == null || pages.isEmpty()) {
            return List.of();
        }
        List<Line> kept = new ArrayList<>();
        for (Line line : proposed) {
            if (line == null || line.field() == null || !FIELDS.contains(line.field())) {
                continue;
            }
            if (httpUrl(line.url()) == null) {
                continue;
            }
            String sentence = line.sentence() == null ? "" : line.sentence().trim();
            if (sentence.length() < 12) {
                continue;
            }
            Page page = findPage(pages, line.url());
            if (page == null || !contains(page.text(), sentence)) {
                continue;
            }
            String text = line.text() == null || line.text().isBlank() ? sentence : line.text().trim();
            kept.add(new Line(line.field(), text, page.url(), sentence));
        }
        return List.copyOf(kept);
    }

    private static Page findPage(List<Page> pages, String url) {
        String key = normalizeUrl(url);
        for (Page page : pages) {
            if (page != null && key.equals(normalizeUrl(page.url()))) {
                return page;
            }
        }
        return null;
    }

    static String httpUrl(String url) {
        if (url == null) {
            return null;
        }
        String trimmed = url.trim();
        if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
            return null;
        }
        return trimmed;
    }

    static String normalizeUrl(String url) {
        if (url == null) {
            return "";
        }
        String trimmed = url.trim();
        while (trimmed.endsWith("/")) {
            trimmed = trimmed.substring(0, trimmed.length() - 1);
        }
        return trimmed;
    }

    static boolean contains(String page, String sentence) {
        String needle = norm(sentence);
        return !needle.isBlank() && norm(page).contains(needle);
    }

    static String norm(String value) {
        return value == null ? "" : value.replaceAll("\\s+", " ").trim().toLowerCase(Locale.ROOT);
    }
}
