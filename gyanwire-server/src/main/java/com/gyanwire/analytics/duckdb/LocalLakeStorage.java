package com.gyanwire.analytics.duckdb;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

@Component
@ConditionalOnProperty(name = "app.analytics.lake-provider", havingValue = "local", matchIfMissing = true)
public class LocalLakeStorage implements LakeStorage {

    private final Path root;

    public LocalLakeStorage(AnalyticsProperties props) {
        this.root = Path.of(props.getLocalDir()).toAbsolutePath().normalize();
    }

    @Override
    public String providerName() {
        return "local";
    }

    @Override
    public Path resolveReadablePath(String relativeObjectPath) {
        Path resolved = root.resolve(cleanRelative(relativeObjectPath)).normalize();
        if (!resolved.startsWith(root)) {
            throw new IllegalArgumentException("Path traversal blocked: " + relativeObjectPath);
        }
        return resolved;
    }

    @Override
    public String publishImmutable(Path stagedFile, String relativeObjectPath) {
        Path target = resolveReadablePath(relativeObjectPath);
        try {
            Files.createDirectories(target.getParent());
            Path tmp = target.resolveSibling(target.getFileName() + ".tmp");
            Files.copy(stagedFile, tmp, StandardCopyOption.REPLACE_EXISTING);
            Files.move(tmp, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            return "file://" + target;
        } catch (IOException ex) {
            throw new IllegalStateException("LocalLakeStorage publish failed for " + relativeObjectPath, ex);
        }
    }

    @Override
    public boolean exists(String relativeObjectPath) {
        return Files.exists(resolveReadablePath(relativeObjectPath));
    }

    private static String cleanRelative(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new IllegalArgumentException("Empty lake object path.");
        }
        return raw.replaceFirst("^/+", "");
    }
}
