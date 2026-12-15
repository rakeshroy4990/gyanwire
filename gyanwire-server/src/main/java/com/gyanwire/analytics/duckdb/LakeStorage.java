package com.gyanwire.analytics.duckdb;

import java.nio.file.Path;

/**
 * Storage abstraction providing Local Filesystem vs Google Cloud Storage parity.
 * All writes create immutable versioned objects — never in-place overwrites or FUSE renames.
 */
public interface LakeStorage {

    String providerName();

    /**
     * Resolves an exact manifest relative path (e.g. `silver/prices_daily/v3/2024.parquet`)
     * to a readable local/mounted filesystem path for DuckDB queries.
     */
    Path resolveReadablePath(String relativeObjectPath);

    /**
     * Atomically publishes a staged Parquet/artifact file to an immutable relative path
     * and returns the canonical URI persisted in `lake_datasets.manifest_uri`.
     */
    String publishImmutable(Path stagedFile, String relativeObjectPath);

    boolean exists(String relativeObjectPath);
}
