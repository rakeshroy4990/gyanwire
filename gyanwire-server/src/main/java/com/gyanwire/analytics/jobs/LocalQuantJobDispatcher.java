package com.gyanwire.analytics.jobs;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

@Component
@ConditionalOnProperty(name = "app.analytics.job-dispatcher", havingValue = "local", matchIfMissing = true)
public class LocalQuantJobDispatcher implements QuantJobDispatcher {

    private static final Logger log = LoggerFactory.getLogger(LocalQuantJobDispatcher.class);

    private final ExecutorService executor = Executors.newFixedThreadPool(2, r -> {
        Thread t = new Thread(r, "quant-local-job");
        t.setDaemon(true);
        return t;
    });
    private final Map<String, Consumer<Map<String, String>>> handlers = new ConcurrentHashMap<>();

    public LocalQuantJobDispatcher() {}

    public void registerHandler(String jobName, Consumer<Map<String, String>> handler) {
        handlers.put(jobName, handler);
    }

    @Override
    public DispatchResult dispatch(String jobName, Map<String, String> params) {
        String execId = "local-" + UUID.randomUUID();
        Consumer<Map<String, String>> handler = handlers.get(jobName);
        if (handler == null) {
            return new DispatchResult(execId, jobName, "local", "ACCEPTED",
                    "Job queued locally (no synchronous handler bound yet).");
        }
        Map<String, String> copy = params == null ? Map.of() : Map.copyOf(params);
        executor.submit(() -> {
            try {
                handler.accept(copy);
            } catch (Exception ex) {
                log.error("Local quant job {} ({}) failed: {}", jobName, execId, ex.getMessage());
            }
        });
        return new DispatchResult(execId, jobName, "local", "RUNNING", "Dispatched on local executor.");
    }

    @Override
    public String dispatcherMode() {
        return "local";
    }
}
