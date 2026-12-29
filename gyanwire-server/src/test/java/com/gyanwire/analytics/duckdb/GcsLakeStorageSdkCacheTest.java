package com.gyanwire.analytics.duckdb;

import com.google.cloud.storage.Blob;
import com.google.cloud.storage.BlobId;
import com.google.cloud.storage.Storage;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class GcsLakeStorageSdkCacheTest {
    @TempDir Path root;

    private GcsLakeStorage storage(Storage client, String mode) {
        var props = new AnalyticsProperties();
        props.setGcsBucket("test-bucket");
        props.setGcsMountDir(root.toString());
        props.setGcsReadMode(mode);
        var lake = new GcsLakeStorage(props);
        ReflectionTestUtils.setField(lake, "storageClient", client);
        return lake;
    }

    @Test void downloadsOnceAndReadsSameImmutableFileFromCache() throws Exception {
        var client = mock(Storage.class);
        var blob = mock(Blob.class);
        var key = "silver/test/file.parquet";
        when(client.get(BlobId.of("test-bucket", key))).thenReturn(blob);
        when(blob.getSize()).thenReturn(3L);
        doAnswer(invocation -> { Files.write(invocation.getArgument(0), new byte[]{1,2,3}); return null; })
                .when(blob).downloadTo(any(Path.class), any(Blob.BlobSourceOption.class));
        var lake = storage(client, "sdk_cache");
        assertArrayEquals(new byte[]{1,2,3}, Files.readAllBytes(lake.resolveReadablePath(key)));
        assertArrayEquals(new byte[]{1,2,3}, Files.readAllBytes(lake.resolveReadablePath(key)));
        verify(client, times(1)).get(BlobId.of("test-bucket", key));
    }

    @Test void missingObjectDoesNotCreateCacheFileAndMountModeDoesNotDownload() {
        var client = mock(Storage.class);
        var key = "silver/test/missing.parquet";
        var cache = storage(client, "sdk_cache");
        assertFalse(Files.exists(cache.resolveReadablePath(key)));
        verify(client).get(BlobId.of("test-bucket", key));
        clearInvocations(client);
        var mounted = storage(client, "mount");
        assertEquals(root.resolve(key), mounted.resolveReadablePath(key));
        verifyNoInteractions(client);
        assertThrows(IllegalArgumentException.class, () -> mounted.resolveReadablePath("../escape"));
    }

    @Test void mismatchedDownloadIsNotPublishedToCache() throws Exception {
        var client = mock(Storage.class);
        var blob = mock(Blob.class);
        var key = "silver/test/bad.parquet";
        when(client.get(BlobId.of("test-bucket", key))).thenReturn(blob);
        when(blob.getSize()).thenReturn(10L);
        doAnswer(invocation -> { Files.write(invocation.getArgument(0), new byte[]{1}); return null; })
                .when(blob).downloadTo(any(Path.class), any(Blob.BlobSourceOption.class));
        var lake = storage(client, "sdk_cache");
        assertThrows(IllegalStateException.class, () -> lake.resolveReadablePath(key));
        assertFalse(Files.exists(root.resolve(key)));
        try (var files = Files.list(root.resolve("silver/test"))) { assertEquals(0, files.count()); }
    }
}
