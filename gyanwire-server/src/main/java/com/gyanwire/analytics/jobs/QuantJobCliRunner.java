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

    @org.springframework.beans.factory.annotation.Autowired
    private com.gyanwire.analytics.history.ExchangeSync exchangeSync;
    @org.springframework.beans.factory.annotation.Autowired
    private com.gyanwire.analytics.history.MarketReferenceImport referenceImport;
    @org.springframework.beans.factory.annotation.Autowired
    private com.gyanwire.analytics.history.IndustryClassificationSync industrySync;
    private final AnalyticsProperties props;
    private final QuantJobDispatcher dispatcher;

    public QuantJobCliRunner(AnalyticsProperties props, QuantJobDispatcher dispatcher) {
        this.props = props;
        this.dispatcher = dispatcher;
    }

    @Override
    public void run(ApplicationArguments args) throws Exception {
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
        if ("exchange-industry-sync".equals(jobName)) {
            if(!"true".equals(params.get("allow_nse_quotes")))throw new IllegalArgumentException("Confirm authorized use of the NSE quote source with allow_nse_quotes:true");
            log.info("Exchange industry sync: {}",industrySync.sync(params.containsKey("taxonomy")?java.nio.file.Path.of(params.get("taxonomy")):null,Integer.parseInt(params.getOrDefault("limit","50"))));
            return;
        }
        if ("exchange-industry-audit".equals(jobName)) {
            log.info("Exchange industry coverage: {}",referenceImport.industryCoverage());
            return;
        }
        if ("exchange-reference".equals(jobName)) {
            referenceImport.load(java.nio.file.Path.of(java.util.Objects.requireNonNull(params.get("directory"))));
            return;
        }
        if ("exchange-history".equals(jobName)) {
            exchangeSync.run(params.getOrDefault("mode","pilot"),
                    java.time.LocalDate.parse(params.getOrDefault("date",java.time.LocalDate.now(TradingCalendarService.IST).toString())),
                    Integer.parseInt(params.getOrDefault("limit","20")));
            return;
        }
        dispatcher.dispatch(jobName, params);
    }
}
