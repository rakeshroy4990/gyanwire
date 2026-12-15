package com.gyanwire.analytics.duckdb;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.List;

/**
 * Pre-installs DuckDB extensions into a fixed directory during Docker build or
 * `./gradlew prepareDuckDbExtensions` so runtime runs strictly offline with
 * `autoinstall_known_extensions = false` and `lock_configuration = true`.
 */
public final class DuckDbExtensionBootstrapper {

    private static final List<String> EXTENSIONS = List.of("parquet", "json", "httpfs", "fts");

    private DuckDbExtensionBootstrapper() {}

    public static void main(String[] args) throws Exception {
        String target = args.length > 0 && !args[0].isBlank() ? args[0] : "./.duckdb/extensions";
        Path dir = Path.of(target).toAbsolutePath().normalize();
        Files.createDirectories(dir);
        String escaped = dir.toString().replace("'", "''");
        try (Connection conn = DriverManager.getConnection("jdbc:duckdb:");
             Statement stmt = conn.createStatement()) {
            stmt.execute("SET extension_directory = '" + escaped + "'");
            for (String ext : EXTENSIONS) {
                try {
                    stmt.execute("INSTALL " + ext);
                    stmt.execute("LOAD " + ext);
                    System.out.println("DuckDB extension ready: " + ext + " -> " + dir);
                } catch (Exception ex) {
                    System.err.println("DuckDB extension skipped (" + ext + "): " + ex.getMessage());
                }
            }
        }
    }
}
