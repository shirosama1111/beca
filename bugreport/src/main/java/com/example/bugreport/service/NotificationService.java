package com.example.bugreport.service;

import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import java.io.IOException;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class NotificationService {
    private record Client(Long userId, String role, SseEmitter emitter) {}
    private final Set<Client> clients = ConcurrentHashMap.newKeySet();

    public SseEmitter subscribe(Long userId, String role) {
        SseEmitter emitter = new SseEmitter(0L);
        Client client = new Client(userId, role, emitter);
        clients.add(client);
        emitter.onCompletion(() -> clients.remove(client));
        emitter.onTimeout(() -> clients.remove(client));
        emitter.onError(error -> clients.remove(client));
        return emitter;
    }
    public void publishNewReport(Object report) { publishToReviewers("new-report", report); }
    public void publishReviewResult(com.example.bugreport.entity.ErrorReport report) {
        if (report.getReporterUserId() == null) return;
        publish("report-reviewed", report, c -> report.getReporterUserId().equals(c.userId()));
    }
    private void publishToReviewers(String event, Object data) {
        publish(event, data, c -> "ADMIN".equals(c.role()) || "DEVELOPER".equals(c.role()));
    }
    private void publish(String event, Object data, java.util.function.Predicate<Client> target) {
        for (Client client : clients) if (target.test(client)) {
            try { client.emitter().send(SseEmitter.event().name(event).data(data)); }
            catch (IOException | IllegalStateException e) { clients.remove(client); }
        }
    }
}
