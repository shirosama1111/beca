package com.example.bugreport.service;

import com.example.bugreport.entity.ErrorReport;
import com.example.bugreport.entity.User;
import com.example.bugreport.entity.UserNotification;
import com.example.bugreport.repository.UserNotificationRepository;
import com.example.bugreport.repository.UserRepository;
import jakarta.annotation.PreDestroy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Thông báo realtime (SSE) + lưu DB.
 * Mỗi thông báo được lưu cho từng người nhận trước, sau đó mới đẩy qua SSE tới các tab đang mở của người đó.
 * Nhờ vậy người dùng không mất thông báo khi đang offline hoặc chuyển trang.
 */
@Service
public class NotificationService {
    private static final Set<String> REVIEWER_ROLES = Set.of("ADMIN", "DEVELOPER");

    private record Client(Long userId, String username, String role, SseEmitter emitter) {}

    private final UserNotificationRepository repository;
    private final UserRepository users;
    private final Set<Client> clients = ConcurrentHashMap.newKeySet();
    private final ScheduledExecutorService heartbeat = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread thread = new Thread(r, "notification-sse-heartbeat");
        thread.setDaemon(true);
        return thread;
    });

    public NotificationService(UserNotificationRepository repository, UserRepository users) {
        this.repository = repository;
        this.users = users;
        heartbeat.scheduleAtFixedRate(this::sendHeartbeats, 20, 20, TimeUnit.SECONDS);
    }

    /* ───────────── SSE subscription ───────────── */

    public SseEmitter subscribe(Long userId, String username, String role) {
        SseEmitter emitter = new SseEmitter(0L);
        Client client = new Client(userId, username, role, emitter);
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

    /* ───────────── Gửi thông báo ───────────── */

    /** Gửi cho đúng một người dùng (thường là người báo cáo). */
    public void notifyUser(Long userId, String event, ErrorReport report, String message) {
        notifyUser(userId, event, report, message, null);
    }

    public void notifyUser(Long userId, String event, ErrorReport report, String message, Map<String, Object> extra) {
        if (userId == null || report == null) return;
        deliver(userId, event, report, message, extra);
    }

    /** Gửi cho toàn bộ developer + admin, trừ người thực hiện hành động. */
    public void notifyReviewers(String event, ErrorReport report, String message, Long excludeUserId) {
        notifyReviewers(event, report, message, excludeUserId, null);
    }

    public void notifyReviewers(String event, ErrorReport report, String message, Long excludeUserId, Map<String, Object> extra) {
        if (report == null) return;
        for (User reviewer : users.findByRoleIn(REVIEWER_ROLES)) {
            if (reviewer.getId() != null && !reviewer.getId().equals(excludeUserId)) {
                deliver(reviewer.getId(), event, report, message, extra);
            }
        }
    }

    /** Nếu báo cáo đã có người phụ trách thì chỉ báo người đó; nếu chưa thì báo toàn bộ reviewer. */
    public void notifyAssigneeOrReviewers(String event, ErrorReport report, String message, Long excludeUserId, Map<String, Object> extra) {
        if (report == null) return;
        String assignee = report.getAssignee();
        if (assignee != null && !assignee.isBlank()) {
            var assigneeUser = users.findByUsername(assignee);
            if (assigneeUser.isPresent()) {
                Long id = assigneeUser.get().getId();
                if (id != null && !id.equals(excludeUserId)) deliver(id, event, report, message, extra);
                return;
            }
        }
        notifyReviewers(event, report, message, excludeUserId, extra);
    }

    /** Giữ lại cho code cũ: báo cáo mới tới reviewer. */
    public void publishNewReport(Object report) {
        if (report instanceof ErrorReport r) {
            notifyReviewers("new-report", r, "Có báo cáo mới: " + titleOf(r), r.getReporterUserId());
        }
    }

    /* ───────────── Danh sách / đánh dấu đã đọc ───────────── */

    @Transactional(readOnly = true)
    public Map<String, Object> list(Long userId) {
        List<Map<String, Object>> items = repository.findTop50ByUserIdOrderByCreatedAtDescIdDesc(userId)
                .stream().map(n -> toPayload(n, null)).toList();
        return Map.of("items", items, "unread", repository.countByUserIdAndSeenFalse(userId));
    }

    @Transactional
    public boolean markRead(Long userId, Long notificationId) {
        return repository.findByIdAndUserId(notificationId, userId).map(n -> {
            n.setSeen(true);
            repository.save(n);
            return true;
        }).orElse(false);
    }

    @Transactional
    public int markAllRead(Long userId) {
        return repository.markAllSeen(userId);
    }

    /* ───────────── nội bộ ───────────── */

    private void deliver(Long userId, String event, ErrorReport report, String message, Map<String, Object> extra) {
        UserNotification saved;
        try {
            saved = repository.save(UserNotification.builder()
                    .userId(userId).type(event).reportId(report.getId()).title(titleOf(report))
                    .message(trim(message, 1000)).seen(false).createdAt(LocalDateTime.now()).build());
        } catch (RuntimeException error) {
            // Không để lỗi lưu thông báo làm hỏng thao tác chính (đổi trạng thái, gửi chat...).
            return;
        }
        Map<String, Object> payload = toPayload(saved, extra);
        payload.put("priority", report.getPriority());
        payload.put("status", report.getStatus());
        for (Client client : clients) {
            if (!userId.equals(client.userId())) continue;
            try {
                client.emitter().send(SseEmitter.event().name(event).data(payload));
            } catch (IOException | IllegalStateException error) {
                clients.remove(client);
                client.emitter().completeWithError(error);
            }
        }
    }

    private Map<String, Object> toPayload(UserNotification n, Map<String, Object> extra) {
        Map<String, Object> payload = new HashMap<>();
        payload.put("id", n.getId());
        payload.put("type", n.getType());
        payload.put("reportId", n.getReportId());
        payload.put("title", n.getTitle() == null ? "" : n.getTitle());
        payload.put("message", n.getMessage() == null ? "" : n.getMessage());
        payload.put("seen", n.isSeen());
        payload.put("createdAt", n.getCreatedAt() == null ? "" : n.getCreatedAt().toString());
        if (extra != null) payload.putAll(extra);
        return payload;
    }

    private String titleOf(ErrorReport report) {
        return report.getTitle() == null || report.getTitle().isBlank() ? "Báo cáo #" + report.getId() : report.getTitle();
    }

    private String trim(String value, int max) {
        if (value == null) return "";
        return value.length() > max ? value.substring(0, max) : value;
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
