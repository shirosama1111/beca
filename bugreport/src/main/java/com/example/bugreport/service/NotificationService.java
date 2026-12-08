package com.example.bugreport.service;

import jakarta.annotation.PreDestroy;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.Predicate;

@Service
public class NotificationService {
    private record Client(Long userId, String role, SseEmitter emitter) {}
    private final Set<Client> clients = ConcurrentHashMap.newKeySet();
    private final ScheduledExecutorService heartbeat = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread thread = new Thread(r, "notification-sse-heartbeat");
        thread.setDaemon(true);
        return thread;
    });

    public NotificationService() {
        heartbeat.scheduleAtFixedRate(this::sendHeartbeats, 25, 25, TimeUnit.SECONDS);
    }

    public SseEmitter subscribe(Long userId, String role) {
        SseEmitter emitter = new SseEmitter(0L);
        Client client = new Client(userId, role, emitter);
        clients.add(client);
        Runnable remove = () -> clients.remove(client);
        emitter.onCompletion(remove);
        emitter.onTimeout(remove);
        emitter.onError(error -> remove.run());
        try {
            emitter.send(SseEmitter.event().name("connected").data(Map.of("connected", true)));
        } catch (IOException | IllegalStateException error) {
            clients.remove(client);
            emitter.completeWithError(error);
        }
        return emitter;
    }

    public void publishNewReport(Object report) { publishToReviewers("new-report", safeSummary(report)); }

    public void publishReviewResult(com.example.bugreport.entity.ErrorReport report) {
        if (report.getReporterUserId() != null) {
            publish("report-reviewed", summary(report, "Báo cáo đã được duyệt."), client -> report.getReporterUserId().equals(client.userId()));
        }
    }

    public void publishReportUpdate(String event, com.example.bugreport.entity.ErrorReport report, String message) {
        if (report.getReporterUserId() != null) {
            publish(event, summary(report, message), client -> report.getReporterUserId().equals(client.userId()));
        }
    }

    public void publishToReviewers(String event, Object data) {
        publish(event, safeSummary(data), client -> "ADMIN".equals(client.role()) || "DEVELOPER".equals(client.role()));
    }

    private Object safeSummary(Object value) {
        if (value instanceof com.example.bugreport.entity.ErrorReport report) return summary(report, "");
        return value;
    }

    private Map<String, Object> summary(com.example.bugreport.entity.ErrorReport report, String message) {
        Map<String, Object> result = new HashMap<>();
        result.put("reportId", report.getId());
        result.put("title", report.getTitle() == null ? "Báo cáo" : report.getTitle());
        if (report.getPriority() != null) result.put("priority", report.getPriority());
        if (report.getStatus() != null) result.put("status", report.getStatus());
        if (report.getCategory() != null) result.put("category", report.getCategory());
        if (message != null && !message.isBlank()) result.put("message", message);
        return result;
    }

    private void publish(String eventName, Object data, Predicate<Client> target) {
        for (Client client : clients) {
            if (!target.test(client)) continue;
            try {
                client.emitter().send(SseEmitter.event().name(eventName).data(data));
            } catch (IOException | IllegalStateException error) {
                clients.remove(client);
                client.emitter().completeWithError(error);
            }
        }
    }

    private void sendHeartbeats() {
        for (Client client : clients) {
            try { client.emitter().send(SseEmitter.event().comment("keepalive")); }
            catch (IOException | IllegalStateException error) {
                clients.remove(client);
                client.emitter().completeWithError(error);
            }
        }
    }

    @PreDestroy
    void shutdown() {
        heartbeat.shutdownNow();
        clients.forEach(client -> client.emitter().complete());
        clients.clear();
    }
}
