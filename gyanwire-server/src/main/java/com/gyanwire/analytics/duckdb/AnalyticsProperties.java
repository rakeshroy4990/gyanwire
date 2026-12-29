package com.gyanwire.analytics.duckdb;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.nio.file.Path;
import java.util.Locale;

@Component
@ConfigurationProperties(prefix = "app.analytics")
public class AnalyticsProperties {

    public enum RuntimeMode { COMBINED, API, JOB }

    private String runtimeMode = "combined";
    private String lakeProvider = "local";
    private String localDir = "./data/lake";
    private String gcsBucket = "gyanwire-analytics-lake";
    private String gcsMountDir = "/mnt/lake";
    private String gcsReadMode = "mount";
    private String gcsEndpoint = "";
    private String memoryLimit = "2GB";
    private int threads = 4;
    private String spillDir = "./data/duckdb-spill";
    private String maxTempSize = "2GB";
    private String extensionDir = "./.duckdb/extensions";
    private int queryTimeoutSeconds = 10;
    private String jobDispatcher = "local";
    private String cloudRunProject = "gyanwire";
    private String cloudRunRegion = "asia-south1";
    private String cloudRunJobName = "gyanwire-quant-job";
    private boolean localSchedulerEnabled = false;
    private String kmsProvider = "local";
    private String localMasterKey = "dev-local-32-byte-aes-master-key!!";
    private String hmacPepper = "dev-local-hmac-pepper-change-in-prod";
    private int hmacPepperVersion = 1;
    private String ledgerSignerProvider = "local";
    private String ledgerAnchorProvider = "local";
    private String ledgerWormBucket = "gyanwire-signal-ledger-worm";
    private boolean licensingCleared = false;
    private boolean gateAEnabled = false;
    private boolean personalizedDiffsEnabled = false;
    private boolean llmHoldingsDpaReady = false;
    private int brokerRetentionMonths = 24;

    public RuntimeMode resolvedRuntimeMode() {
        String v = runtimeMode == null ? "combined" : runtimeMode.trim().toLowerCase(Locale.ROOT);
        return switch (v) {
            case "api" -> RuntimeMode.API;
            case "job" -> RuntimeMode.JOB;
            default -> RuntimeMode.COMBINED;
        };
    }

    public boolean isApiOnly() {
        return resolvedRuntimeMode() == RuntimeMode.API;
    }

    public boolean isJobOnly() {
        return resolvedRuntimeMode() == RuntimeMode.JOB;
    }

    public boolean isGcsLake() {
        return "gcs".equalsIgnoreCase(lakeProvider == null ? "" : lakeProvider.trim());
    }

    public Path readBasePath() {
        return Path.of(isGcsLake() ? gcsMountDir : localDir).toAbsolutePath().normalize();
    }

    public String getRuntimeMode() { return runtimeMode; }
    public void setRuntimeMode(String runtimeMode) { this.runtimeMode = runtimeMode; }
    public String getLakeProvider() { return lakeProvider; }
    public void setLakeProvider(String lakeProvider) { this.lakeProvider = lakeProvider; }
    public String getLocalDir() { return localDir; }
    public void setLocalDir(String localDir) { this.localDir = localDir; }
    public String getGcsBucket() { return gcsBucket; }
    public void setGcsBucket(String gcsBucket) { this.gcsBucket = gcsBucket; }
    public boolean isGcsSdkCache() { return "sdk_cache".equalsIgnoreCase(gcsReadMode); }
    public String getGcsReadMode() { return gcsReadMode; }
    public void setGcsReadMode(String gcsReadMode) {
        if (!"mount".equalsIgnoreCase(gcsReadMode) && !"sdk_cache".equalsIgnoreCase(gcsReadMode)) {
            throw new IllegalArgumentException("GCS read mode must be mount or sdk_cache");
        }
        this.gcsReadMode = gcsReadMode;
    }
    public String getGcsMountDir() { return gcsMountDir; }
    public void setGcsMountDir(String gcsMountDir) { this.gcsMountDir = gcsMountDir; }
    public String getGcsEndpoint() { return gcsEndpoint; }
    public void setGcsEndpoint(String gcsEndpoint) { this.gcsEndpoint = gcsEndpoint; }
    public String getMemoryLimit() { return memoryLimit; }
    public void setMemoryLimit(String memoryLimit) { this.memoryLimit = memoryLimit; }
    public int getThreads() { return Math.max(1, threads); }
    public void setThreads(int threads) { this.threads = threads; }
    public String getSpillDir() { return spillDir; }
    public void setSpillDir(String spillDir) { this.spillDir = spillDir; }
    public String getMaxTempSize() { return maxTempSize; }
    public void setMaxTempSize(String maxTempSize) { this.maxTempSize = maxTempSize; }
    public String getExtensionDir() { return extensionDir; }
    public void setExtensionDir(String extensionDir) { this.extensionDir = extensionDir; }
    public int getQueryTimeoutSeconds() { return Math.max(1, queryTimeoutSeconds); }
    public void setQueryTimeoutSeconds(int queryTimeoutSeconds) { this.queryTimeoutSeconds = queryTimeoutSeconds; }
    public String getJobDispatcher() { return jobDispatcher; }
    public void setJobDispatcher(String jobDispatcher) { this.jobDispatcher = jobDispatcher; }
    public String getCloudRunProject() { return cloudRunProject; }
    public void setCloudRunProject(String cloudRunProject) { this.cloudRunProject = cloudRunProject; }
    public String getCloudRunRegion() { return cloudRunRegion; }
    public void setCloudRunRegion(String cloudRunRegion) { this.cloudRunRegion = cloudRunRegion; }
    public String getCloudRunJobName() { return cloudRunJobName; }
    public void setCloudRunJobName(String cloudRunJobName) { this.cloudRunJobName = cloudRunJobName; }
    public boolean isLocalSchedulerEnabled() { return localSchedulerEnabled; }
    public void setLocalSchedulerEnabled(boolean localSchedulerEnabled) { this.localSchedulerEnabled = localSchedulerEnabled; }
    public String getKmsProvider() { return kmsProvider; }
    public void setKmsProvider(String kmsProvider) { this.kmsProvider = kmsProvider; }
    public String getLocalMasterKey() { return localMasterKey; }
    public void setLocalMasterKey(String localMasterKey) { this.localMasterKey = localMasterKey; }
    public String getHmacPepper() { return hmacPepper; }
    public void setHmacPepper(String hmacPepper) { this.hmacPepper = hmacPepper; }
    public int getHmacPepperVersion() { return Math.max(1, hmacPepperVersion); }
    public void setHmacPepperVersion(int hmacPepperVersion) { this.hmacPepperVersion = hmacPepperVersion; }
    public String getLedgerSignerProvider() { return ledgerSignerProvider; }
    public void setLedgerSignerProvider(String ledgerSignerProvider) { this.ledgerSignerProvider = ledgerSignerProvider; }
    public String getLedgerAnchorProvider() { return ledgerAnchorProvider; }
    public void setLedgerAnchorProvider(String ledgerAnchorProvider) { this.ledgerAnchorProvider = ledgerAnchorProvider; }
    public String getLedgerWormBucket() { return ledgerWormBucket; }
    public void setLedgerWormBucket(String ledgerWormBucket) { this.ledgerWormBucket = ledgerWormBucket; }
    public boolean isLicensingCleared() { return licensingCleared; }
    public void setLicensingCleared(boolean licensingCleared) { this.licensingCleared = licensingCleared; }
    public boolean isGateAEnabled() { return gateAEnabled; }
    public void setGateAEnabled(boolean gateAEnabled) { this.gateAEnabled = gateAEnabled; }
    public boolean isPersonalizedDiffsEnabled() { return personalizedDiffsEnabled; }
    public void setPersonalizedDiffsEnabled(boolean personalizedDiffsEnabled) { this.personalizedDiffsEnabled = personalizedDiffsEnabled; }
    public boolean isLlmHoldingsDpaReady() { return llmHoldingsDpaReady; }
    public void setLlmHoldingsDpaReady(boolean llmHoldingsDpaReady) { this.llmHoldingsDpaReady = llmHoldingsDpaReady; }
    public int getBrokerRetentionMonths() { return Math.max(1, brokerRetentionMonths); }
    public void setBrokerRetentionMonths(int brokerRetentionMonths) { this.brokerRetentionMonths = brokerRetentionMonths; }
}
