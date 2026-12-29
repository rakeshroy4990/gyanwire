package com.gyanwire.tickertape;

import com.fasterxml.jackson.databind.JsonNode;
import com.gyanwire.research.engine.PublishedDates;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/** Reads a published target, consensus, sector, and headline kind. No buy instruction is added. */
public final class HoldingBriefTexts {

    public record Target(String mean, String high, String low) {}

    public record Consensus(String label, String analysts, List<Map<String, String>> ratings) {}

    public record Headline(String title, String source, String kind, String broker, String stance, String target) {
        public Headline(String title, String source, String kind) {
            this(title, source, kind, "", "", "");
        }
    }

    private static final String[][] BROKERS = {
            {"bank of america", "Bank of America"},
            {"bofa", "Bank of America"},
            {"morgan stanley", "Morgan Stanley"},
            {"goldman sachs", "Goldman Sachs"},
            {"j.p. morgan", "JP Morgan"},
            {"jpmorgan", "JP Morgan"},
            {"jp morgan", "JP Morgan"},
            {"icici securities", "ICICI Securities"},
            {"motilal oswal", "Motilal Oswal"},
            {"jefferies", "Jefferies"},
            {"macquarie", "Macquarie"},
            {"bernstein", "Bernstein"},
            {"citigroup", "Citi"},
            {"nomura", "Nomura"},
            {"clsa", "CLSA"},
            {"hsbc", "HSBC"},
            {"ubs", "UBS"},
            {"citi", "Citi"},
    };
    private static final Pattern RATING_SIGNAL = Pattern.compile(
            "(?i)\\b(upgrades?|upgraded|downgrades?|downgraded|over[- ]?weight|under[- ]?weight|outperform|underperform|equal[- ]weight|reiterates|initiates)\\b|\\b(price target|target price)\\b|\\btarget\\s+(?:of|to|at)\\b");
    private static final Pattern STANCE_AIMED = Pattern.compile(
            "(?i)\\b(?:to|maintains|reiterates|initiates)\\s+(over[- ]?weight|under[- ]?weight|outperform|underperform|equal[- ]weight|neutral|buy|sell|hold)\\b");
    private static final Pattern STANCE_ANY = Pattern.compile(
            "(?i)\\b(over[- ]?weight|under[- ]?weight|outperform|underperform|equal[- ]weight|neutral|buy|sell|hold)\\b");
    private static final Pattern RUPEE = Pattern.compile(
            "(?i)(?:₹|rs\\.?|inr)\\s*([0-9]{1,3}(?:,[0-9]{2,3})+|[0-9]{3,6})");
    private static final Pattern HEADING_STANCE = Pattern.compile(
            "(?i)\\b(accumulate|reduce|neutral|under[- ]?perform|under[- ]?weight|outperform|over[- ]?weight|sell|hold|buy)\\b");

    private static final Pattern SC_ID = Pattern.compile("[A-Za-z0-9]+");
    private static final Pattern ROUNDUP = Pattern.compile(
            "(?i)(stock price, news, quote|share price today|price target 20\\d\\d|forecast —|prediction for 20)");
    private static final Pattern INVESTOR = Pattern.compile(
            "(?i)\\b(stake|promoter|shareholding|bulk deal|block deal|offload|\\bfii\\b|\\bdii\\b)\\b");
    private static final Pattern PROJECT = Pattern.compile(
            "(?i)\\b(project|plant|capex|expansion|commissioned|facility|order win|wins order|bags order|contract awarded)\\b");
    private static final Pattern MAJOR = Pattern.compile(
            "(?i)\\b(results|quarterly|quarter|profit|guidance|merger|acquisition|sebi|downgrade|upgrade|dividend|buyback)\\b");
    private static final Set<String> NAME_NOISE = Set.of(
            "ltd", "limited", "inc", "incorporated", "plc", "corp", "corporation",
            "company", "co", "the", "of", "and", "pvt", "private", "india", "indian");
    /** A ticker that is also an ordinary word still needs a market mention. "Project" alone is not one. */
    private static final Pattern MARKET = Pattern.compile(
            "(?i)\\b(nse|bse|ltd|limited|shares?|stocks?|share price|promoter|stake|shareholding|results|profit|dividend|merger|acquisition|buyback|target|upgrade|downgrade|allotment|ipo|block deal|bulk deal|quarter|jumps?|rises?|surges?|falls?|rallies|tumbles|order|contract)\\b");
    private static final Pattern PRODUCT_MODIFIER = Pattern.compile(
            "(?i)\\b(dash|web|body|spy|door|trail|security|action|video|digital|hidden|police|speed|traffic|car|bike|helmet|drone|backup|cctv|surveillance|baby|nanny|doorbell|rear|front|dual|mirror|ip|ptz)\\s+");
    private static final Pattern STORY_TOKEN = Pattern.compile("[a-z0-9]+(?:\\.[0-9]+)?");
    private static final Set<String> STORY_STOP = Set.of(
            "a", "an", "the", "of", "in", "on", "for", "to", "and", "after", "from", "with",
            "as", "at", "by", "its", "over", "into", "up", "out", "than", "via", "rs", "inr");
    private static final Map<String, String> STORY_SYNONYMS = Map.ofEntries(
            Map.entry("offload", "sell"),
            Map.entry("offloads", "sell"),
            Map.entry("offloaded", "sell"),
            Map.entry("divest", "sell"),
            Map.entry("divests", "sell"),
            Map.entry("divested", "sell"),
            Map.entry("unload", "sell"),
            Map.entry("unloads", "sell"),
            Map.entry("sells", "sell"),
            Map.entry("sold", "sell"),
            Map.entry("buys", "buy"),
            Map.entry("bought", "buy"),
            Map.entry("acquire", "buy"),
            Map.entry("acquires", "buy"),
            Map.entry("acquired", "buy"),
            Map.entry("cuts", "cut"),
            Map.entry("reduce", "cut"),
            Map.entry("reduces", "cut"),
            Map.entry("reduced", "cut"),
            Map.entry("raises", "raise"),
            Map.entry("raised", "raise"),
            Map.entry("hike", "raise"),
            Map.entry("hikes", "raise"));

    private HoldingBriefTexts() {}

    /** Moneycontrol search id for a symbol. An exact short name wins; otherwise the first id. */
    public static String scId(JsonNode root, String symbol) {
        if (root == null || symbol == null || root.path("success").asInt(0) != 1) return "";
        JsonNode data = root.path("data");
        if (!data.isArray()) return "";
        String wanted = symbol.trim().toUpperCase(Locale.ROOT);
        String first = "";
        for (JsonNode row : data) {
            String id = cleanId(row.path("id").asText(""));
            if (id.isEmpty()) continue;
            if (first.isEmpty()) first = id;
            String shortName = row.path("shortName").asText("").trim();
            if (id.equalsIgnoreCase(wanted) || shortName.equalsIgnoreCase(wanted)) return id;
        }
        return first;
    }

    /** Never assign another issuer's research based on search rank alone. */
    public static String verifiedScId(JsonNode root, String symbol, String company) {
        if (root == null || symbol == null || root.path("success").asInt(0) != 1) return "";
        if (!root.path("data").isArray()) return "";
        String wanted = symbol.trim();
        String name = companyKey(company);
        Set<String> matches = new java.util.LinkedHashSet<>();
        for (JsonNode row : root.path("data")) {
            String id = cleanId(row.path("id").asText(""));
            if (id.isEmpty()) continue;
            boolean ticker = id.equalsIgnoreCase(wanted);
            for (String field : List.of("nseSymbol", "nseId", "symbol", "ticker", "shortName"))
                ticker |= row.path(field).asText("").trim().equalsIgnoreCase(wanted);
            boolean issuer = false;
            for (String field : List.of("shortName", "name", "companyName", "stockName"))
                issuer |= !name.isEmpty() && companyKey(row.path(field).asText("")).equals(name);
            if (ticker || issuer) matches.add(id);
        }
        return matches.size() == 1 ? matches.iterator().next() : "";
    }

    /** Match only exact exchange identifiers and reject conflicting identifiers. */
    public static String verifiedBseScId(JsonNode root, String code, String isin) {
        if (root == null || root.path("success").asInt(0) != 1 || !root.path("data").isArray()
                || code == null || !code.matches("[0-9]{6}") || isin == null || !isin.matches("INE[A-Z0-9]{9}")) return "";
        Set<String> matches = new java.util.LinkedHashSet<>();
        for (JsonNode row : root.path("data")) {
            boolean match = false, conflict = false;
            for (String field : List.of("bseCode", "bseId", "bseSymbol", "bse_code", "bsecode")) {
                String value = row.path(field).asText("").trim();
                if (value.matches("[0-9]{6}")) { match |= code.equals(value); conflict |= !code.equals(value); }
            }
            for (String field : List.of("isin", "ISIN", "isIn")) {
                String value = row.path(field).asText("").trim();
                if (!value.isBlank()) { match |= isin.equalsIgnoreCase(value); conflict |= !isin.equalsIgnoreCase(value); }
            }
            String id = cleanId(row.path("id").asText(""));
            if (match && !conflict && !id.isEmpty()) matches.add(id);
        }
        return matches.size() == 1 ? matches.iterator().next() : "";
    }

    private static String companyKey(String company) {
        return company == null ? "" : company.toLowerCase(Locale.ROOT)
                .replaceAll("\\b(limited|ltd|private|pvt)\\b", "").replaceAll("[^a-z0-9]", "");
    }

    public static Target target(JsonNode root) {
        if (root == null || root.path("success").asInt(0) != 1) return new Target("", "", "");
        JsonNode data = root.path("data");
        return new Target(
                number(data.path("mean").asText("")),
                number(data.path("high").asText("")),
                number(data.path("low").asText(""))
        );
    }

    /**
     * Published median price target. The forecast feed stores that figure behind an index,
     * separate from the mean and the high.
     */
    public static String median(JsonNode root) {
        if (root == null) return "";
        JsonNode nodes = root.path("nodes");
        if (!nodes.isArray()) return "";
        for (JsonNode node : nodes) {
            JsonNode data = node.path("data");
            if (!data.isArray()) continue;
            for (JsonNode item : data) {
                if (!item.isObject() || !item.has("avg") || !item.has("median")) continue;
                String median = leafNumber(data, item.get("median"));
                if (!median.isEmpty()) return median;
            }
        }
        return "";
    }

    public static Consensus consensus(JsonNode root) {
        if (root == null || root.path("success").asInt(0) != 1) return new Consensus("", "", List.of());
        JsonNode data = root.path("data");
        List<Map<String, String>> ratings = new ArrayList<>();
        String bestLabel = "";
        double best = -1;
        JsonNode rows = data.path("ratings");
        if (rows.isArray()) {
            for (JsonNode row : rows) {
                String name = row.path("name").asText("").trim();
                String value = number(row.path("value").asText(""));
                if (name.isEmpty() || value.isEmpty()) continue;
                Map<String, String> rating = new LinkedHashMap<>();
                rating.put("name", name);
                rating.put("value", value);
                ratings.add(rating);
                double count = Double.parseDouble(value);
                if (count > best) {
                    best = count;
                    bestLabel = name;
                }
            }
        }
        String label = data.path("finalRating").asText("").trim();
        if (label.isEmpty()) label = bestLabel;
        return new Consensus(label, number(data.path("analystCount").asText("")), List.copyOf(ratings));
    }

    /**
     * Latest published call per house, newest date first.
     * A later note replaces the kept one when its date is newer, so an older higher target cannot hide a sell.
     * A blank flag still counts when the note itself says Buy, Sell, Hold, or Accumulate.
     * A sell, and its lower target, stays. Older reprints of the same house are dropped.
     */
    public static List<Map<String, String>> calls(JsonNode root) {
        if (root == null || root.path("success").asInt(0) != 1) return List.of();
        JsonNode data = root.path("data");
        if (!data.isArray()) return List.of();
        Map<String, Map<String, String>> latest = new LinkedHashMap<>();
        for (JsonNode row : data) {
            String name = row.path("organization").asText("").trim();
            String target = number(row.path("target_price").asText(""));
            String stance = callStance(row);
            if (name.isEmpty() || target.isEmpty()) continue;
            String key = houseKey(name);
            Map<String, String> call = new LinkedHashMap<>();
            call.put("name", name);
            if (!stance.isEmpty()) call.put("stance", stance);
            call.put("target", plain(target));
            String date = isoDate(row.path("target_price_date").asText(""));
            if (!date.isEmpty()) call.put("date", date);
            Map<String, String> kept = latest.get(key);
            if (kept != null && !newerDatedCall(call, kept)) continue;
            latest.put(key, call);
        }
        List<Map<String, String>> rows = new ArrayList<>(latest.values());
        rows.sort((left, right) -> {
            int byDate = compareDateDesc(left.get("date"), right.get("date"));
            if (byDate != 0) return byDate;
            return left.get("name").compareTo(right.get("name"));
        });
        return List.copyOf(rows);
    }

    /**
     * Every published house note, newest date first.
     * The heading and the https research PDF stay with the note so the page can show the strategy, not only the target.
     */
    public static List<Map<String, String>> notes(JsonNode root) {
        if (root == null || root.path("success").asInt(0) != 1) return List.of();
        JsonNode data = root.path("data");
        if (!data.isArray()) return List.of();
        List<Map<String, String>> rows = new ArrayList<>();
        for (JsonNode row : data) {
            String name = row.path("organization").asText("").trim();
            if (name.isEmpty()) continue;
            String heading = row.path("heading").asText("").trim();
            String target = number(row.path("target_price").asText(""));
            String stance = callStance(row);
            String url = httpsUrl(row.path("attachment").asText(""));
            if (heading.isEmpty() && target.isEmpty() && stance.isEmpty() && url.isEmpty()) continue;
            Map<String, String> note = new LinkedHashMap<>();
            note.put("name", name);
            if (!heading.isEmpty()) note.put("heading", heading);
            if (!stance.isEmpty()) note.put("stance", stance);
            if (!target.isEmpty()) note.put("target", plain(target));
            String date = isoDate(row.path("target_price_date").asText(""));
            if (!date.isEmpty()) note.put("date", date);
            if (!url.isEmpty()) note.put("url", url);
            rows.add(note);
        }
        rows.sort((left, right) -> compareDateDesc(left.get("date"), right.get("date")));
        return List.copyOf(rows);
    }

    private static String httpsUrl(String raw) {
        String text = raw == null ? "" : raw.trim();
        return text.startsWith("https://") ? text : "";
    }

    /** Top-level flag, then the note's own flag, then a Buy/Sell/Hold word in the headline. */
    private static String callStance(JsonNode row) {
        String stance = stanceFlag(row.path("recommend_flag").asText(""));
        if (!stance.isEmpty()) return stance;
        stance = stanceFlag(row.path("stock_data").path("current").path("recommend_flag").asText(""));
        if (!stance.isEmpty()) return stance;
        return stanceInHeading(row.path("heading").asText(""));
    }

    /** A dated note replaces an older note, including one with no date. A missing date does not replace a dated note. */
    private static boolean newerDatedCall(Map<String, String> candidate, Map<String, String> kept) {
        String next = candidate.get("date");
        String prev = kept.get("date");
        boolean nextDated = next != null && !next.isEmpty();
        boolean prevDated = prev != null && !prev.isEmpty();
        if (nextDated && !prevDated) return true;
        if (!nextDated || !prevDated) return false;
        return next.compareTo(prev) > 0;
    }

    /** The first word when it is a stance, otherwise the first stance word in the note. */
    private static String stanceInHeading(String heading) {
        String text = heading == null ? "" : heading.trim();
        String first = stanceFlag(headingWord(text));
        if (!first.isEmpty()) return first;
        java.util.regex.Matcher matcher = HEADING_STANCE.matcher(text);
        if (!matcher.find()) return "";
        return stanceFlag(matcher.group(1).replace("-", "").replace(" ", ""));
    }

    private static String headingWord(String heading) {
        String text = heading == null ? "" : heading.trim();
        int end = 0;
        while (end < text.length() && Character.isLetter(text.charAt(end))) end++;
        return end == 0 ? "" : text.substring(0, end);
    }

    /** "Anand Rathi" and "AnandRathi" are one house. A private-wealth desk stays separate. */
    private static String houseKey(String name) {
        StringBuilder key = new StringBuilder(name.length());
        for (int i = 0; i < name.length(); i++) {
            char c = name.charAt(i);
            if (Character.isWhitespace(c)) continue;
            key.append(Character.toLowerCase(c));
        }
        return key.toString();
    }

    private static String stanceFlag(String raw) {
        String key = raw == null ? "" : raw.trim().toUpperCase(Locale.ROOT);
        if (key.equals("SELL") || key.equals("S") || key.equals("REDUCE") || key.equals("R")
                || key.equals("UNDERPERFORM") || key.equals("UNDERWEIGHT")) return "Sell";
        if (key.equals("HOLD") || key.equals("H") || key.equals("NEUTRAL") || key.equals("N")) return "Hold";
        if (key.equals("BUY") || key.equals("B") || key.equals("ACCUMULATE") || key.equals("A")
                || key.equals("OUTPERFORM") || key.equals("OVERWEIGHT")) return "Buy";
        return "";
    }

    /** Newest ISO date first. A call with no date stays after the dated ones. */
    private static int compareDateDesc(String left, String right) {
        String a = left == null ? "" : left;
        String b = right == null ? "" : right;
        if (a.isEmpty() && b.isEmpty()) return 0;
        if (a.isEmpty()) return 1;
        if (b.isEmpty()) return -1;
        return b.compareTo(a);
    }

    private static String isoDate(String raw) {
        String text = raw == null ? "" : raw.trim();
        if (text.length() >= 10) {
            String day = text.substring(0, 10);
            if (day.matches("\\d{4}-\\d{2}-\\d{2}")) {
                try {
                    java.time.LocalDate.parse(day);
                    return day;
                } catch (RuntimeException ignored) {
                    return "";
                }
            }
        }
        java.util.regex.Matcher slash = Pattern.compile("(\\d{2})/(\\d{2})/(\\d{4})").matcher(text);
        if (slash.matches()) return slash.group(3) + "-" + slash.group(2) + "-" + slash.group(1);
        return "";
    }

    /** House notes and calls from the last twelve months. Older targets can still be pre-split. */
    public static List<Map<String, String>> recentNotes(List<Map<String, String>> rows, java.time.LocalDate today) {
        return recentDated(rows, today == null ? java.time.LocalDate.now() : today, 12);
    }

    /** Headlines published in the last thirty days. A missing or unread date is dropped, including from a saved brief. */
    public static List<Map<String, String>> recentStories(List<Map<String, String>> rows, java.time.Instant now) {
        if (rows == null || rows.isEmpty()) return List.of();
        java.time.Instant cutoff = (now == null ? java.time.Instant.now() : now).minus(java.time.Duration.ofDays(30));
        List<Map<String, String>> kept = new ArrayList<>();
        for (Map<String, String> row : rows) {
            if (row == null) continue;
            java.time.Instant published = PublishedDates.parse(row.get("publishedAt"));
            if (published != null && !published.isBefore(cutoff)) kept.add(row);
        }
        return List.copyOf(kept);
    }

    private static List<Map<String, String>> recentDated(
            List<Map<String, String>> rows, java.time.LocalDate today, int months) {
        if (rows == null || rows.isEmpty()) return List.of();
        java.time.LocalDate cutoff = today.minusMonths(months);
        List<Map<String, String>> kept = new ArrayList<>();
        for (Map<String, String> row : rows) {
            if (row == null) continue;
            String date = isoDate(row.get("date"));
            if (date.isEmpty()) continue;
            try {
                if (!java.time.LocalDate.parse(date).isBefore(cutoff)) kept.add(row);
            } catch (RuntimeException ignored) {
                // An unread date cannot prove the target is post-split.
            }
        }
        return List.copyOf(kept);
    }

    public static String sector(JsonNode root, String symbol) {
        return info(root, symbol, "sector");
    }

    public static String companyName(JsonNode root, String symbol) {
        return info(root, symbol, "name");
    }

    /** Tickertape info pages use a sid such as HDBK, not the NSE ticker. */
    public static String tickertapeSid(JsonNode root, String symbol) {
        if (root == null || symbol == null || !root.path("success").asBoolean(false)) return "";
        JsonNode results = root.path("data").path("searchResults");
        if (!results.isArray()) return "";
        String wanted = symbol.trim();
        for (JsonNode row : results) {
            String ticker = row.path("stock").path("info").path("ticker").asText("").trim();
            String sid = row.path("sid").asText("").trim();
            if (!sid.isEmpty() && ticker.equalsIgnoreCase(wanted)) return sid;
        }
        return "";
    }

    /**
     * True when the headline names this holding. A shorter ticker such as CAM does not count as CAMS,
     * and a product name such as "dash cams" does not count as the company.
     */
    public static boolean mentionsHolding(String title, String symbol, String company) {
        if (title == null || title.isBlank()) return false;
        String text = title.toLowerCase(Locale.ROOT);
        List<String> words = nameWords(company);
        if (words.size() >= 2 && words.get(0).length() + words.get(1).length() >= 6) {
            String pattern = "\\b" + Pattern.quote(words.get(0)) + "\\b(?:\\W+\\w+){0,3}\\W+\\b"
                    + Pattern.quote(words.get(1)) + "\\b";
            if (Pattern.compile(pattern).matcher(text).find()) return true;
        }
        if (words.size() == 1 && words.get(0).length() >= 5 && hasWord(text, words.get(0))) return true;
        if (symbol == null || symbol.length() < 2) return false;
        String token = symbol.toLowerCase(Locale.ROOT);
        if (!hasWord(text, token) || productCompound(text, token)) return false;
        if (words.size() >= 2) return MARKET.matcher(text).find();
        return true;
    }

    private static boolean productCompound(String text, String token) {
        return Pattern.compile(PRODUCT_MODIFIER.pattern() + Pattern.quote(token) + "\\b").matcher(text).find();
    }

    private static List<String> nameWords(String company) {
        if (company == null || company.isBlank()) return List.of();
        List<String> words = new ArrayList<>();
        for (String part : company.toLowerCase(Locale.ROOT).split("[^a-z0-9]+")) {
            if (part.length() < 2 || NAME_NOISE.contains(part)) continue;
            words.add(part);
        }
        return words;
    }

    private static boolean hasWord(String text, String token) {
        return Pattern.compile("\\b" + Pattern.quote(token) + "\\b").matcher(text).find();
    }

    /** Headline kept when it is a broker target, an investor move, a project, or a major event. */
    public static Headline headline(String raw) {
        return headline(raw, "");
    }

    public static Headline headline(String raw, String snippet) {
        String original = raw == null ? "" : raw.trim();
        if (original.length() < 12 || ROUNDUP.matcher(original).find()) return null;
        String title = original;
        String source = "";
        int cut = original.lastIndexOf(" - ");
        if (cut > 12) {
            String tail = original.substring(cut + 3).trim();
            if (tail.length() >= 2 && tail.length() <= 40 && !tail.contains(" - ")) {
                source = tail;
                title = original.substring(0, cut).trim();
            }
        }
        if (title.length() < 12) return null;
        String blob = original + " " + (snippet == null ? "" : snippet);
        String broker = brokerName(blob);
        boolean call = !broker.isEmpty() && RATING_SIGNAL.matcher(blob).find();
        String kind = call ? "broker" : kindOf(original);
        if (kind.isEmpty()) return null;
        if (!call) return new Headline(title, source, kind);
        return new Headline(title, source, kind, broker, stanceOf(blob), targetPrice(blob));
    }

    /**
     * True when two headlines are the same event in different words.
     * A different percentage or the opposite action stays as its own story.
     */
    public static boolean sameStory(String left, String right) {
        Set<String> a = storyTokens(left);
        Set<String> b = storyTokens(right);
        if (a.size() < 4 || b.size() < 4) return false;
        if (opposes(a, b, "buy", "sell") || opposes(a, b, "cut", "raise")) return false;
        Set<String> numbersA = numbersIn(a);
        Set<String> numbersB = numbersIn(b);
        if (!numbersA.isEmpty() && !numbersB.isEmpty() && disjoint(numbersA, numbersB)) return false;
        int shared = 0;
        for (String token : a) {
            if (b.contains(token)) shared++;
        }
        if (shared < 4) return false;
        double jaccard = (double) shared / (a.size() + b.size() - shared);
        boolean numbered = !numbersA.isEmpty() && !numbersB.isEmpty();
        return jaccard >= (numbered ? 0.5 : 0.75);
    }

    private static Set<String> storyTokens(String title) {
        if (title == null || title.isBlank()) return Set.of();
        Set<String> tokens = new LinkedHashSet<>();
        java.util.regex.Matcher matcher = STORY_TOKEN.matcher(title.toLowerCase(Locale.ROOT));
        while (matcher.find()) {
            String token = matcher.group();
            if (token.length() < 2 || STORY_STOP.contains(token)) continue;
            tokens.add(STORY_SYNONYMS.getOrDefault(token, token));
        }
        return tokens;
    }

    private static Set<String> numbersIn(Set<String> tokens) {
        Set<String> numbers = new LinkedHashSet<>();
        for (String token : tokens) {
            if (token.chars().anyMatch(Character::isDigit)) numbers.add(token);
        }
        return numbers;
    }

    private static boolean disjoint(Set<String> left, Set<String> right) {
        for (String token : left) {
            if (right.contains(token)) return false;
        }
        return true;
    }

    private static boolean opposes(Set<String> a, Set<String> b, String left, String right) {
        boolean aLeft = a.contains(left) && !a.contains(right);
        boolean bLeft = b.contains(left) && !b.contains(right);
        boolean aRight = a.contains(right) && !a.contains(left);
        boolean bRight = b.contains(right) && !b.contains(left);
        return (aLeft && bRight) || (aRight && bLeft);
    }

    private static String brokerName(String text) {
        String lower = text.toLowerCase(Locale.ROOT);
        for (String[] row : BROKERS) {
            if (hasWord(lower, row[0])) return row[1];
        }
        return "";
    }

    private static String stanceOf(String text) {
        java.util.regex.Matcher aimed = STANCE_AIMED.matcher(text);
        if (aimed.find()) return stanceBucket(aimed.group(1));
        java.util.regex.Matcher any = STANCE_ANY.matcher(text);
        if (any.find()) return stanceBucket(any.group(1));
        if (Pattern.compile("(?i)\\b(?:upgrades?|upgraded)\\b").matcher(text).find()) return "Buy";
        if (Pattern.compile("(?i)\\b(?:downgrades?|downgraded)\\b").matcher(text).find()) return "Sell";
        return "";
    }

    private static String stanceBucket(String word) {
        String key = word.toLowerCase(Locale.ROOT).replace('-', ' ').replaceAll("\\s+", " ");
        if (key.equals("buy") || key.equals("overweight") || key.equals("over weight") || key.equals("outperform")) {
            return "Buy";
        }
        if (key.equals("sell") || key.equals("underweight") || key.equals("under weight") || key.equals("underperform")) {
            return "Sell";
        }
        if (key.equals("hold") || key.equals("neutral") || key.equals("equal weight")) return "Hold";
        return "";
    }

    private static String targetPrice(String text) {
        java.util.regex.Matcher word = Pattern.compile("(?i)\\btarget\\b").matcher(text);
        if (!word.find()) return "";
        int at = word.start();
        java.util.regex.Matcher money = RUPEE.matcher(text);
        String best = "";
        int bestDistance = Integer.MAX_VALUE;
        while (money.find()) {
            int distance = Math.abs(money.start() - at);
            if (distance <= 60 && distance < bestDistance) {
                bestDistance = distance;
                best = money.group(1).replace(",", "");
            }
        }
        return best;
    }

    static String kindOf(String title) {
        if (INVESTOR.matcher(title).find()) return "investor";
        if (PROJECT.matcher(title).find()) return "project";
        if (MAJOR.matcher(title).find()) return "major";
        return "";
    }

    private static String info(JsonNode root, String symbol, String field) {
        if (root == null || symbol == null || !root.path("success").asBoolean(false)) return "";
        JsonNode info = root.path("data").path("info");
        if (!info.path("ticker").asText("").equalsIgnoreCase(symbol.trim())) return "";
        return info.path(field).asText("").trim();
    }

    private static String cleanId(String id) {
        String trimmed = id == null ? "" : id.trim();
        return SC_ID.matcher(trimmed).matches() ? trimmed : "";
    }

    private static String leafNumber(JsonNode data, JsonNode ref) {
        if (ref == null || ref.isNull() || !ref.isNumber()) return "";
        if (ref.isIntegralNumber()) {
            int index = ref.intValue();
            if (index >= 0 && index < data.size()) {
                JsonNode leaf = data.get(index);
                if (leaf != null && leaf.isNumber()) return plain(leaf.asText());
            }
        }
        return plain(ref.asText());
    }

    private static String plain(String raw) {
        String text = number(raw);
        if (text.isEmpty()) return "";
        double parsed = Double.parseDouble(text.replace(",", ""));
        if (parsed == Math.rint(parsed)) return String.valueOf((long) parsed);
        return text;
    }

    private static String number(String raw) {
        String text = raw == null ? "" : raw.trim();
        if (text.isEmpty()) return "";
        try {
            Double.parseDouble(text.replace(",", ""));
            return text;
        } catch (NumberFormatException ex) {
            return "";
        }
    }
}
