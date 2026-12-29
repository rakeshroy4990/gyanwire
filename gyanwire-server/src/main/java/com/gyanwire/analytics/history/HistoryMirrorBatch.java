package com.gyanwire.analytics.history;

import org.springframework.jdbc.core.JdbcTemplate;
import com.gyanwire.analytics.jobs.TradingCalendarService;

import java.io.IOException;
import java.nio.file.*;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.regex.Pattern;

import static com.gyanwire.analytics.history.BhavCopy.Venue;

/** Bounded, local-only modern BhavCopy import. The plan never changes the catalog. */
final class HistoryMirrorBatch {
    private static final Pattern NAME = Pattern.compile(
            "^BhavCopy_(NSE|BSE)_CM_0_0_0_(\\d{8})_F_0000\\.csv(?:\\.zip)?$", Pattern.CASE_INSENSITIVE);
    private static final int MAX_BYTES = 16 * 1024 * 1024;

    record Source(Venue venue, LocalDate date, Path path, String canonical, String checksum, int rows) {}
    record Pair(LocalDate date, List<Source> sources) {}

    static List<Pair> inventory(Path root, int limit, String from, String to, int minimum) throws Exception {
        if (limit < 1 || limit > 30 || minimum < 1) throw new IllegalArgumentException("Invalid batch limit");
        LocalDate today = LocalDate.now(TradingCalendarService.IST);
        LocalDate lower = from.isBlank() ? LocalDate.of(2024,1,1) : LocalDate.parse(from);
        LocalDate upper = to.isBlank() ? today : LocalDate.parse(to);
        if (lower.isAfter(upper) || upper.isAfter(today)) throw new IllegalArgumentException("Invalid date range");
        var candidates = new TreeMap<LocalDate, Map<Venue, Path>>(Comparator.reverseOrder());
        for (Path directory : List.of(root, root.resolve("NSE"), root.resolve("BSE"))) {
            if (!Files.isDirectory(directory, LinkOption.NOFOLLOW_LINKS)) continue;
            try (var files = Files.list(directory)) {
                for (Path p : files.filter(f -> Files.isRegularFile(f, LinkOption.NOFOLLOW_LINKS)).toList()) {
                    var matcher = NAME.matcher(p.getFileName().toString());
                    if (!matcher.matches()) continue;
                    var date = LocalDate.parse(matcher.group(2), DateTimeFormatter.BASIC_ISO_DATE);
                    if (date.isBefore(lower) || date.isAfter(upper)) continue;
                    var venue = Venue.valueOf(matcher.group(1).toUpperCase(Locale.ROOT));
                    var entries = candidates.computeIfAbsent(date, d -> new EnumMap<>(Venue.class));
                    if (entries.putIfAbsent(venue, p) != null)
                        throw new IOException("Duplicate archive for " + venue + " " + date);
                }
            }
        }
        var result = new ArrayList<Pair>();
        for (var entry : candidates.entrySet()) {
            if (entry.getValue().size() != 2) {
                System.out.println("INCOMPLETE " + entry.getKey() + ": only " + entry.getValue().keySet());
                continue;
            }
            if (result.size() == limit) continue;
            var sources = new ArrayList<Source>();
            for (Venue venue : Venue.values()) {
                Path file = entry.getValue().get(venue);
                byte[] raw = read(file);
                boolean zip = raw.length > 1 && raw[0] == 'P' && raw[1] == 'K';
                if (zip != file.getFileName().toString().toLowerCase(Locale.ROOT).endsWith(".zip") ||
                        venue == Venue.NSE && !zip)
                    throw new IOException("Unsupported archive format: " + file + " (NSE requires original ZIP)");
                String canonical = BhavCopy.locations(venue, entry.getKey()).stream()
                        .map(uri -> Path.of(uri.getPath()).getFileName().toString())
                        .filter(name -> name.equalsIgnoreCase(file.getFileName().toString()))
                        .findFirst().orElseThrow(() -> new IOException("Unsupported archive filename: " + file));
                int rows = BhavCopy.parse(venue, entry.getKey(), raw).size();
                if (rows < minimum) throw new IOException("Too few records: " + file + " (" + rows + ")");
                sources.add(new Source(venue, entry.getKey(), file, canonical, hash(raw), rows));
            }
            result.add(new Pair(entry.getKey(), List.copyOf(sources)));
        }
        result.sort(Comparator.comparing(Pair::date));
        return List.copyOf(result);
    }

    private static byte[] read(Path file) throws IOException {
        if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) throw new IOException("Not a regular file: " + file);
        try (var in = Files.newInputStream(file, LinkOption.NOFOLLOW_LINKS)) {
            byte[] bytes = in.readNBytes(MAX_BYTES + 1);
            if (bytes.length == 0 || bytes.length > MAX_BYTES) throw new IOException("Invalid archive size: " + file);
            return bytes;
        }
    }

    private static String hash(byte[] raw) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(raw));
    }

    /** Returns true for an exact existing manifest, otherwise checks availability for ingestion. */
    static boolean published(JdbcTemplate jdbc, Source source) {
        var entries = jdbc.queryForList("""
                SELECT state, checksum, records, raw_path, parquet_path,
                       coalesce(retry_at>now(),false) AS waiting
                FROM public.market_archive WHERE venue=? AND session_date=?
                """, source.venue().name(), source.date());
        if (!entries.isEmpty()) {
            var row = entries.get(0);
            if ("PUBLISHED".equals(row.get("state"))) {
                if (!source.checksum().equalsIgnoreCase(Objects.toString(row.get("checksum"),"")) ||
                        source.rows() != ((Number)row.get("records")).longValue() ||
                        row.get("raw_path") == null || row.get("parquet_path") == null)
                    throw new IllegalStateException("Published manifest conflict: " + source.venue() + " " + source.date());
                return true;
            }
            if (Boolean.TRUE.equals(row.get("waiting")))
                throw new IllegalStateException("Active lease or retry delay: " + source.venue() + " " + source.date());
        }
        if (!Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT coalesce(
                    (SELECT is_open FROM public.market_session WHERE venue=? AND session_date=?),
                    (SELECT is_trading_day FROM public.trading_calendar WHERE exchange=? AND trade_date=?),
                    extract(isodow from ?::date)<=5)
                """, Boolean.class, source.venue().name(), source.date(), source.venue().name(), source.date(), source.date())))
            throw new IllegalStateException("Calendar marks session closed: " + source.venue() + " " + source.date());
        return false;
    }

    static void run(JdbcTemplate jdbc, ExchangeSync sync, Path root, int limit, String from, String to,
                    int minimum, boolean apply) throws Exception {
        var pairs = inventory(root, limit, from, to, minimum);
        int complete = 0, newFiles = 0;
        for (Pair pair : pairs) {
            boolean allPublished = true;
            for (Source s : pair.sources()) {
                boolean exists = published(jdbc, s);
                allPublished &= exists;
                if (!exists) newFiles++;
                System.out.printf("%s %s %s | %,d rows | SHA-256 %s%n",
                        exists ? "PUBLISHED MATCH" : "READY", s.venue(), s.date(), s.rows(), s.checksum());
            }
            if (allPublished) complete++;
        }
        System.out.printf("Selected %d complete NSE/BSE date pairs of %d requested; %d already published; %d new venue files.%n",
                pairs.size(), limit, complete, newFiles);
        if (pairs.size() < limit) {
            System.out.printf("Shortfall: %d additional complete date pairs. This is not a continuous-calendar coverage check.%n", limit-pairs.size());
            if (apply) throw new IllegalStateException("Apply refused: supply enough authorized files or explicitly lower --sessions");
        }
        if (!apply) {
            System.out.println("Read-only plan complete. No DB or GCS writes, no archive downloads, no deployment.");
            return;
        }
        for (Pair pair : pairs) {
            boolean already = true;
            for (Source s : pair.sources()) already &= published(jdbc, s);
            if (already) continue;
            Path temp = Files.createTempDirectory("gyanwire-history-mirror-");
            String originalDirectory = sync.directory;
            try {
                for (Source s : pair.sources()) {
                    byte[] bytes = read(s.path());
                    if (!s.checksum().equals(hash(bytes))) throw new IOException("Source changed after plan: " + s.path());
                    Path venueDir = Files.createDirectories(temp.resolve(s.venue().name()));
                    Files.write(venueDir.resolve(s.canonical()), bytes, StandardOpenOption.CREATE_NEW);
                }
                sync.directory = temp.toString();
                sync.run("pilot", pair.date(), 2);
                for (Source s : pair.sources()) {
                    if (!published(jdbc, s)) throw new IllegalStateException("Incomplete publication: " + s.venue() + " " + s.date());
                }
                System.out.println("PASS: " + pair.date() + " both published manifests match original SHA-256 and row counts");
            } finally {
                sync.directory = originalDirectory;
                try (var paths = Files.walk(temp)) {
                    for (Path p : paths.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(p);
                }
            }
        }
        System.out.println("PASS: bounded file import complete; no cloud deployment.");
    }
}
