package com.gyanwire.analytics.duckdb;

import com.google.cloud.storage.Blob;
import com.google.cloud.storage.BlobId;
import com.google.cloud.storage.BlobInfo;
import com.google.cloud.storage.Storage;
import com.google.cloud.storage.StorageOptions;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

/**
 * Cloud Run GCS parity implementation:
 * - Reads exact manifest paths via read-only GCS FUSE mount or a local SDK cache
 *   for development against the same catalog without a FUSE mount.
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
        Path resolved = resolvePathOnly(relativeObjectPath);
        if (props.isGcsSdkCache() && !Files.isRegularFile(resolved)) {
            cacheObject(relativeObjectPath, resolved);
        }
        return resolved;
    }

    private Path resolvePathOnly(String relativeObjectPath) {
        Path resolved = mountRoot.resolve(cleanRelative(relativeObjectPath)).normalize();
        if (!resolved.startsWith(mountRoot)) {
            throw new IllegalArgumentException("Path traversal blocked: " + relativeObjectPath);
        }
        return resolved;
    }

    private void cacheObject(String relativeObjectPath, Path target) {
        Blob object = client().get(BlobId.of(props.getGcsBucket(), cleanRelative(relativeObjectPath)));
        if (object == null) return; // Preserve existing caller behavior for absent files.
        Path partial = null;
        try {
            Files.createDirectories(target.getParent());
            partial = Files.createTempFile(target.getParent(), ".gcs-", ".partial");
            object.downloadTo(partial, Blob.BlobSourceOption.generationMatch());
            if (Files.size(partial) != object.getSize()) throw new IOException("GCS downloaded size mismatch");
            // Only publish a complete immutable object to the local cache.
            Files.move(partial, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException ex) {
            throw new IllegalStateException("GCS local cache read failed for " + relativeObjectPath, ex);
        } finally {
            if (partial != null) try { Files.deleteIfExists(partial); } catch (IOException ignored) { }
        }
    }

    @Override
    public String publishImmutable(Path stagedFile, String relativeObjectPath) {
        if (props.isApiOnly()) {
            throw new IllegalStateException("GCS writes are forbidden in APP_RUNTIME_MODE=api.");
        }
        // Validate the same relative path used by mounted reads before contacting GCS.
        resolvePathOnly(relativeObjectPath);
        String objectName = cleanRelative(relativeObjectPath);
        BlobInfo blobInfo = BlobInfo.newBuilder(BlobId.of(props.getGcsBucket(), objectName))
                .setContentType("application/octet-stream")
                .build();
        try {
            client().createFrom(blobInfo, stagedFile, Storage.BlobWriteOption.doesNotExist());
            return "gs://" + props.getGcsBucket() + "/" + objectName;
        } catch (IOException ex) {
            throw new IllegalStateException("GCS upload failed for " + objectName, ex);
        }
    }

    @Override
    public boolean exists(String relativeObjectPath) {
        Path mounted = resolvePathOnly(relativeObjectPath);
        if (Files.exists(mounted)) {
            return true;
        }
        // Permission or transport failures are not evidence that an object is absent.
        return client().get(BlobId.of(props.getGcsBucket(), cleanRelative(relativeObjectPath))) != null;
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
        if (raw.startsWith("/") || raw.contains("\\") || raw.contains(":") ||
                java.util.Arrays.stream(raw.split("/", -1)).anyMatch(p -> p.isBlank() || p.equals(".") || p.equals("..")))
            throw new IllegalArgumentException("Non-canonical GCS object path.");
        return raw;
    }
}
