package com.example.bugreport.service;

import jakarta.annotation.PreDestroy;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.Predicate;

/** Delivers short-lived, role-targeted live events to currently connected browsers. */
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

    public void publishNewReport(Object report) {
        publishToReviewers("new-report", reportSummary(report));
    }

    public void publishReviewResult(com.example.bugreport.entity.ErrorReport report) {
        if (report.getReporterUserId() == null) return;
        publish("report-reviewed", reportSummary(report), client -> report.getReporterUserId().equals(client.userId()));
    }

    /** Notify the reporter about a public update without exposing internal notes or email addresses. */
    public void publishReportUpdate(String event, com.example.bugreport.entity.ErrorReport report, String message) {
        if (report.getReporterUserId() == null) return;
        Map<String, Object> payload = reportSummary(report);
        payload.put("message", message);
        publish(event, payload, client -> report.getReporterUserId().equals(client.userId()));
    }

    public void publishToReviewers(String event, Object data) {
        publish(event, data, client -> "ADMIN".equals(client.role()) || "DEVELOPER".equals(client.role()));
    }

    private Map<String, Object> reportSummary(Object value) {
        Map<String, Object> summary = new ConcurrentHashMap<>();
        if (value instanceof com.example.bugreport.entity.ErrorReport report) {
            summary.put("reportId", report.getId());
            summary.put("title", report.getTitle() == null ? "Báo cáo mới" : report.getTitle());
            if (report.getPriority() != null) summary.put("priority", report.getPriority());
            if (report.getStatus() != null) summary.put("status", report.getStatus());
            if (report.getCategory() != null) summary.put("category", report.getCategory());
        } else {
            summary.put("message", "Có cập nhật mới.");
        }
        return summary;
    }

    private void publish(String event, Object data, Predicate<Client> target) {
        for (Client client : clients) {
            if (!target.test(client)) continue;
            try {
                client.emitter().send(SseEmitter.event().name(event).data(data));
            } catch (IOException | IllegalStateException error) {
                clients.remove(client);
                client.emitter().completeWithError(error);
            }
        }
    }

    private void sendHeartbeats() {
        for (Client client : clients) {
            try {
                client.emitter().send(SseEmitter.event().comment("keepalive"));
            } catch (IOException | IllegalStateException error) {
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
