package com.gyanwire.plans;

import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/** Copies sentences off fetched pages into the six business-plan fields. */
public final class StoryBriefExtract {

    private static final Pattern SENTENCE = Pattern.compile("(?<=[.!?])(?:\\s+|(?=[A-Z]))");
    private static final int MAX_SENTENCE = 240;

    private StoryBriefExtract() {
    }

    public static String articleText(String html) {
        Document doc = Jsoup.parse(html == null ? "" : html);
        doc.select("script, style, noscript, nav, header, footer, aside, svg, form, iframe").remove();
        String text = doc.body() == null ? doc.text() : doc.body().text();
        return text.replaceAll("<[^>]{0,120}>", " ").replaceAll("\\s+", " ").trim();
    }

    public static List<StoryBriefLines.Line> fromPages(List<StoryBriefLines.Page> pages) {
        if (pages == null || pages.isEmpty()) {
            return List.of();
        }
        Map<String, StoryBriefLines.Line> picked = new LinkedHashMap<>();
        for (StoryBriefLines.Page page : pages) {
            if (page == null || page.text() == null || page.url() == null) {
                continue;
            }
            for (String sentence : sentences(page.text())) {
                String field = classify(sentence, picked.keySet());
                if (field == null) {
                    continue;
                }
                picked.put(field, new StoryBriefLines.Line(field, sentence, page.url(), sentence));
                if (picked.size() == StoryBriefLines.FIELDS.size()) {
                    break;
                }
            }
        }
        List<StoryBriefLines.Line> ordered = new ArrayList<>();
        for (String field : StoryBriefLines.FIELDS) {
            StoryBriefLines.Line line = picked.get(field);
            if (line != null) {
                ordered.add(line);
            }
        }
        return StoryBriefLines.keep(ordered, pages);
    }

    static List<String> sentences(String text) {
        List<String> out = new ArrayList<>();
        for (String part : SENTENCE.split(text)) {
            String sentence = part.replaceAll("\\s+", " ").trim();
            if (sentence.length() >= 20 && sentence.length() <= MAX_SENTENCE
                    && sentence.indexOf('<') < 0 && sentence.indexOf('>') < 0
                    && !chrome(sentence)) {
                out.add(sentence);
            }
        }
        return out;
    }

    static String classify(String sentence, Set<String> taken) {
        String lower = sentence.toLowerCase(Locale.ROOT);
        if (!taken.contains("constraint") && hasWord(lower,
                "must", "required", "ban", "banned", "regulation", "regulatory", "compliance",
                "deadline", "restrict", "restricted", "illegal", "licence", "license")) {
            return "constraint";
        }
        if (!taken.contains("whoPays") && hasWord(lower,
                "pay", "pays", "paid", "buyer", "buyers", "customer", "customers",
                "priced", "fee", "subscription", "revenue")) {
            return "whoPays";
        }
        if (!taken.contains("numbers") && hasNumber(lower)) {
            return "numbers";
        }
        if (!taken.contains("existing") && hasWord(lower,
                "already", "rival", "rivals", "competitor", "competitors", "incumbent")) {
            return "existing";
        }
        if (!taken.contains("who") && hasWord(lower,
                "said", "minister", "founded", "ceo", "according")) {
            return "who";
        }
        if (!taken.contains("whatHappened") && sentence.length() >= 40) {
            return "whatHappened";
        }
        return null;
    }

    private static boolean hasWord(String lower, String... tokens) {
        for (String token : tokens) {
            if (Pattern.compile("\\b" + Pattern.quote(token) + "\\b").matcher(lower).find()) {
                return true;
            }
        }
        return false;
    }

    /** Bylines and image credits are not a fact the business plan can use. */
    private static boolean chrome(String sentence) {
        String lower = sentence.toLowerCase(Locale.ROOT);
        if (lower.contains("image credit")) {
            return true;
        }
        if (lower.contains("view bio") || lower.contains("techcrunch disrupt")
                || lower.contains("startup battlefield") || lower.contains("newsletter")
                || lower.contains("subscribe")) {
            return true;
        }
        return lower.matches(".*\\b\\d{1,2}:\\d{2}\\s*(am|pm)\\b.*");
    }

    private static boolean hasNumber(String lower) {
        return lower.matches(".*\\d.*") && lower.matches(
                ".*(\\d{4}|\\d+%|rs\\s*\\d|₹|percent|crore|million|billion|\\d{2,}\\s+(trucks|users|people|customers|stores|companies)).*");
    }
}
