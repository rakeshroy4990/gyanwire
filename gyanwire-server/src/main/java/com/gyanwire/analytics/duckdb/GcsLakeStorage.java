package com.gyanwire.analytics.duckdb;

import com.google.cloud.storage.BlobId;
import com.google.cloud.storage.BlobInfo;
import com.google.cloud.storage.Storage;
import com.google.cloud.storage.StorageOptions;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Cloud Run GCS parity implementation:
 * - Reads exact manifest paths via read-only GCS FUSE mount (`/mnt/lake`, capped file cache)
 * - Writes strictly via Google Cloud Storage Java SDK (never FUSE rename)
 * - Supports optional `DUCKDB_LAKE_GCS_ENDPOINT` for local `fake-gcs-server` integration tests
 */
@Component
@ConditionalOnProperty(name = "app.analytics.lake-provider", havingValue = "gcs")
public class GcsLakeStorage implements LakeStorage {

    private final AnalyticsProperties props;
    private final Path mountRoot;
    private volatile Storage storageClient;

    public GcsLakeStorage(AnalyticsProperties props) {
        this.props = props;
        this.mountRoot = Path.of(props.getGcsMountDir()).toAbsolutePath().normalize();
    }

    @Override
    public String providerName() {
        return "gcs";
    }

    @Override
    public Path resolveReadablePath(String relativeObjectPath) {
        Path resolved = mountRoot.resolve(cleanRelative(relativeObjectPath)).normalize();
        if (!resolved.startsWith(mountRoot)) {
            throw new IllegalArgumentException("Path traversal blocked: " + relativeObjectPath);
        }
        return resolved;
    }

    @Override
    public String publishImmutable(Path stagedFile, String relativeObjectPath) {
        if (props.isApiOnly()) {
            throw new IllegalStateException("GCS writes are forbidden in APP_RUNTIME_MODE=api.");
        }
        String objectName = cleanRelative(relativeObjectPath);
        BlobInfo blobInfo = BlobInfo.newBuilder(BlobId.of(props.getGcsBucket(), objectName))
                .setContentType("application/octet-stream")
                .build();
        try {
            client().createFrom(blobInfo, stagedFile);
            return "gs://" + props.getGcsBucket() + "/" + objectName;
        } catch (IOException ex) {
            throw new IllegalStateException("GCS upload failed for " + objectName, ex);
        }
    }

    @Override
    public boolean exists(String relativeObjectPath) {
        Path mounted = resolveReadablePath(relativeObjectPath);
        if (Files.exists(mounted)) {
            return true;
        }
        try {
            return client().get(BlobId.of(props.getGcsBucket(), cleanRelative(relativeObjectPath))) != null;
        } catch (RuntimeException ex) {
            return false;
        }
    }

    private Storage client() {
        Storage s = storageClient;
        if (s != null) return s;
        synchronized (this) {
            if (storageClient != null) return storageClient;
            StorageOptions.Builder builder = StorageOptions.newBuilder();
            if (props.getGcsEndpoint() != null && !props.getGcsEndpoint().isBlank()) {
                builder.setHost(props.getGcsEndpoint().trim());
                builder.setProjectId(props.getCloudRunProject());
            }
            storageClient = builder.build().getService();
            return storageClient;
        }
    }

    private static String cleanRelative(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new IllegalArgumentException("Empty GCS object path.");
        }
        return raw.replaceFirst("^/+", "");
    }
}
