package com.gyanwire.analytics.jobs;

import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.util.HashMap;
import java.util.Map;

/**
 * CLI entrypoint when running the single JAR as a Cloud Run Job (`APP_RUNTIME_MODE=job`).
 * Accepts `--job=<name>` and `--param=key:val` args; runs without starting a web workload.
 */
@Component
@ConditionalOnProperty(name = "app.analytics.runtime-mode", havingValue = "job")
public class QuantJobCliRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(QuantJobCliRunner.class);

    private final AnalyticsProperties props;
    private final QuantJobDispatcher dispatcher;

    public QuantJobCliRunner(AnalyticsProperties props, QuantJobDispatcher dispatcher) {
        this.props = props;
        this.dispatcher = dispatcher;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (!props.isJobOnly()) {
            return;
        }
        String jobName = args.containsOption("job")
                ? args.getOptionValues("job").get(0)
                : System.getenv().getOrDefault("QUANT_JOB_NAME", "noop");
        Map<String, String> params = new HashMap<>();
        if (args.containsOption("param")) {
            for (String p : args.getOptionValues("param")) {
                int idx = p.indexOf(':');
                if (idx > 0) {
                    params.put(p.substring(0, idx), p.substring(idx + 1));
                }
            }
        }
        log.info("QuantJobCliRunner starting job={} mode={}", jobName, props.getRuntimeMode());
        dispatcher.dispatch(jobName, params);
    }
}
