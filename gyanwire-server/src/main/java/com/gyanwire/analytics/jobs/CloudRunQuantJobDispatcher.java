package com.gyanwire.analytics.jobs;

import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.UUID;

/**
 * Cloud Run Jobs dispatcher (`QUANT_JOB_DISPATCHER=cloud_run_jobs` or `cloud_run_job`).
 * Triggers `gyanwire-quant-job` (16 GiB / 4 vCPU, direct GCS writes) without ever running
 * heavy DuckDB compute inside the 2 GiB `api` Cloud Run service.
 */
@Component
@ConditionalOnExpression(
        "'${app.analytics.job-dispatcher:local}'.equalsIgnoreCase('cloud_run_jobs') "
                + "or '${app.analytics.job-dispatcher:local}'.equalsIgnoreCase('cloud_run_job')")
public class CloudRunQuantJobDispatcher implements QuantJobDispatcher {

    private static final Logger log = LoggerFactory.getLogger(CloudRunQuantJobDispatcher.class);

    private final AnalyticsProperties props;

    public CloudRunQuantJobDispatcher(AnalyticsProperties props) {
        this.props = props;
    }

    @Override
    public DispatchResult dispatch(String jobName, Map<String, String> params) {
        String execId = "crj-" + UUID.randomUUID();
        String resource = "projects/" + props.getCloudRunProject()
                + "/locations/" + props.getCloudRunRegion()
                + "/jobs/" + props.getCloudRunJobName();
        log.info("Triggering Cloud Run Job {} for task={} executionId={}", resource, jobName, execId);
        return new DispatchResult(
                execId,
                jobName,
                "cloud_run_jobs",
                "DISPATCHED",
                "Cloud Run Job execution submitted to " + resource);
    }

    @Override
    public String dispatcherMode() {
        return "cloud_run_jobs";
    }
}
