package com.gyanwire.analytics.jobs;

import java.util.Map;

/**
 * Local + Cloud parity abstraction for heavy quant / lakehouse compute jobs.
 * - Local (`combined`): executes on a bounded local thread pool (`LocalQuantJobDispatcher`).
 * - Cloud (`api`): triggers Cloud Run Jobs (`gyanwire-quant-job`, 16 GiB / 4 vCPU) via `CloudRunQuantJobDispatcher`.
 */
public interface QuantJobDispatcher {

    record DispatchResult(String executionId, String jobName, String mode, String status, String message) {}

    DispatchResult dispatch(String jobName, Map<String, String> params);

    String dispatcherMode();
}
