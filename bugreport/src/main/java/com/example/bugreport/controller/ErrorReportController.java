package com.example.bugreport.controller;

import com.example.bugreport.dto.CommentRequest;
import com.example.bugreport.dto.CreateReportRequest;
import com.example.bugreport.dto.UpdateReportRequest;
import com.example.bugreport.entity.Comment;
import com.example.bugreport.entity.ErrorReport;
import com.example.bugreport.entity.ErrorReportHistory;
import com.example.bugreport.security.JwtFilter.AuthPrincipal;
import com.example.bugreport.service.ErrorReportService;
import com.example.bugreport.service.NotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

@RestController
@RequestMapping("/api/reports")
@RequiredArgsConstructor
@CrossOrigin("*")
public class ErrorReportController {
    private static final Set<String> STATUSES = Set.of("OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED", "WONT_FIX");
    private static final Set<String> PRIORITIES = Set.of("LOW", "MEDIUM", "HIGH", "CRITICAL");
    private final ErrorReportService service;
    private final NotificationService notifications;

    @PostMapping
    public ResponseEntity<ErrorReport> create(@RequestBody CreateReportRequest request, Authentication auth) {
        Long userId = extractUserId(auth);
        if (userId == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        if (request == null || request.getTitle() == null || request.getTitle().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tiêu đề báo cáo không được để trống.");
        }
        if (request.getTitle().trim().length() > 200) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tiêu đề tối đa 200 ký tự.");
        if (auth.getPrincipal() instanceof AuthPrincipal principal) request.setReporterName(principal.username());
        return ResponseEntity.ok(service.create(request, userId));
    }

    @GetMapping
    public ResponseEntity<List<ErrorReport>> getAll(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String priority,
            @RequestParam(required = false) String assignee,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String reporterType,
            @RequestParam(required = false) String search,
            Authentication auth) {
        if (isReviewer(auth)) {
            if (search != null && !search.isBlank()) return ResponseEntity.ok(service.searchByTitle(search.trim()));
            boolean filtered = status != null || priority != null || assignee != null || category != null || reporterType != null;
            return ResponseEntity.ok(filtered ? service.getFiltered(status, priority, assignee, category, reporterType) : service.getAll());
        }
        Long userId = extractUserId(auth);
        if (userId == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        List<ErrorReport> mine = service.getByUserId(userId);
        return ResponseEntity.ok(mine.stream()
                .filter(r -> blank(status) || status.equalsIgnoreCase(r.getStatus()))
                .filter(r -> blank(priority) || priority.equalsIgnoreCase(r.getPriority()))
                .filter(r -> blank(category) || category.equalsIgnoreCase(r.getCategory()))
                .filter(r -> blank(reporterType) || reporterType.equalsIgnoreCase(r.getReporterType()))
                .filter(r -> blank(search) || (r.getTitle() != null && r.getTitle().toLowerCase(Locale.ROOT).contains(search.trim().toLowerCase(Locale.ROOT))))
                .toList());
    }

    @GetMapping("/my")
    public ResponseEntity<List<ErrorReport>> getMyReports(Authentication auth) {
        Long userId = extractUserId(auth);
        if (userId == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        return ResponseEntity.ok(service.getByUserId(userId));
    }

    @GetMapping("/stats/overview")
    public ResponseEntity<Map<String, Long>> getStats(Authentication auth) {
        if (!isReviewer(auth)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        return ResponseEntity.ok(service.getStats());
    }

    @GetMapping("/stats/priority")
    public ResponseEntity<Map<String, Long>> getStatsByPriority(Authentication auth) {
        if (!isReviewer(auth)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        return ResponseEntity.ok(service.getStatsByPriority());
    }

    @GetMapping("/unassigned")
    public ResponseEntity<List<ErrorReport>> getUnassigned(@RequestParam(defaultValue = "10") int limit, Authentication auth) {
        if (!isReviewer(auth)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        return ResponseEntity.ok(service.getTopUnassigned(Math.max(1, Math.min(limit, 100))));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ErrorReport> getById(@PathVariable Long id, Authentication auth) {
        ErrorReport report = service.getById(id);
        requireReportAccess(report, auth);
        return ResponseEntity.ok(report);
    }

    @GetMapping("/{id}/comments")
    public ResponseEntity<List<Comment>> getComments(@PathVariable Long id, Authentication auth) {
        ErrorReport report = service.getById(id);
        requireReportAccess(report, auth);
        return ResponseEntity.ok(isReviewer(auth) ? service.getComments(id) : service.getPublicComments(id));
    }

    @PostMapping("/{id}/comments")
    public ResponseEntity<Comment> addComment(@PathVariable Long id, @RequestBody CommentRequest request, Authentication auth) {
        if (request == null || request.getText() == null || request.getText().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Nội dung bình luận không được để trống.");
        }
        String text = request.getText().trim();
        if (text.length() > 4000) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Bình luận tối đa 4000 ký tự.");
        ErrorReport report = service.getById(id);
        requireReportAccess(report, auth);
        boolean reviewer = isReviewer(auth);
        String type = reviewer ? (request.getType() == null ? "PUBLIC" : request.getType().trim().toUpperCase(Locale.ROOT)) : "PUBLIC";
        if (!Set.of("PUBLIC", "INTERNAL").contains(type)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Loại bình luận không hợp lệ.");
        request.setText(text);
        request.setType(type);
        Comment saved = service.addComment(id, request, auth);
        Long actorId = extractUserId(auth);
        if ("INTERNAL".equals(type)) {
            notifications.notifyReviewers("report-comment", report, "Có ghi chú nội bộ mới ở báo cáo \"" + titleOf(report) + "\".", actorId);
        } else if (!reviewer) {
            notifications.notifyAssigneeOrReviewers("report-comment", report, "Người gửi đã bình luận ở báo cáo \"" + titleOf(report) + "\".", actorId, null);
        } else {
            notifications.notifyUser(report.getReporterUserId(), "report-comment", report, "Developer đã bình luận ở báo cáo \"" + titleOf(report) + "\".");
        }
        return ResponseEntity.ok(saved);
    }

    @PatchMapping("/{id}")
    public ResponseEntity<ErrorReport> update(@PathVariable Long id, @RequestBody UpdateReportRequest request, Authentication auth) {
        if (!isReviewer(auth)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        if (request == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Dữ liệu cập nhật không hợp lệ.");
        ErrorReport before = service.getById(id);
        validateUpdate(before, request, auth);
        ErrorReport saved = service.update(id, request, username(auth));
        publishUpdate(before, saved, request, auth);
        return ResponseEntity.ok(saved);
    }

    @PostMapping("/{id}/status")
    public ResponseEntity<ErrorReport> changeStatus(@PathVariable Long id, @RequestBody Map<String, String> body, Authentication auth) {
        UpdateReportRequest request = new UpdateReportRequest();
        request.setStatus(body == null ? null : body.get("status"));
        request.setConfirmStatusChange(body != null && Boolean.parseBoolean(body.get("confirmed")));
        request.setCloseReason(body == null ? null : body.get("reason"));
        return update(id, request, auth);
    }

    @PostMapping("/{id}/assign")
    public ResponseEntity<ErrorReport> assign(@PathVariable Long id, Authentication auth) {
        if (!isReviewer(auth)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        String username = username(auth);
        if (username == null || username.isBlank()) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        ErrorReport saved;
        try {
            saved = service.claim(id, username);
        } catch (IllegalStateException conflict) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, conflict.getMessage());
        }
        Long actorId = extractUserId(auth);
        notifications.notifyReviewers("report-updated", saved, username + " đã nhận xử lý báo cáo \"" + titleOf(saved) + "\".", actorId);
        notifications.notifyUser(saved.getReporterUserId(), "report-updated", saved, "Developer " + username + " đã nhận xử lý báo cáo \"" + titleOf(saved) + "\" của bạn.");
        return ResponseEntity.ok(saved);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id, Authentication auth) {
        if (!hasRole(auth, "ROLE_ADMIN")) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        service.delete(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id}/history")
    public ResponseEntity<List<ErrorReportHistory>> getHistory(@PathVariable Long id, Authentication auth) {
        ErrorReport report = service.getById(id);
        requireReportAccess(report, auth);
        return ResponseEntity.ok(service.getHistory(id));
    }

    private void validateUpdate(ErrorReport current, UpdateReportRequest request, Authentication auth) {
        if (request.getStatus() != null) {
            String next = request.getStatus().trim().toUpperCase(Locale.ROOT);
            if (!STATUSES.contains(next)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Trạng thái không hợp lệ.");
            request.setStatus(next);
            if (!hasRole(auth, "ROLE_ADMIN") && !Objects.equals(current.getAssignee(), username(auth))) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Hãy nhận xử lý báo cáo trước; chỉ developer đang phụ trách mới được cập nhật trạng thái.");
            }
            if (Set.of("CLOSED", "WONT_FIX").contains(next) && !next.equals(current.getStatus())) {
                if (!Boolean.TRUE.equals(request.getConfirmStatusChange())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cần xác nhận trước khi đóng hoặc từ chối báo cáo.");
                if (request.getCloseReason() == null || request.getCloseReason().trim().length() < 10) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cần ghi lý do đóng/từ chối (ít nhất 10 ký tự).");
                }
            }
        }
        if (request.getPriority() != null && !PRIORITIES.contains(request.getPriority().trim().toUpperCase(Locale.ROOT))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Mức độ ưu tiên không hợp lệ.");
        }
        if (request.getDevelopmentNotes() != null && request.getDevelopmentNotes().length() > 10000) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Ghi chú nội bộ tối đa 10000 ký tự.");
        }
        if (request.getAssignee() != null && !request.getAssignee().equals(username(auth)) && !hasRole(auth, "ROLE_ADMIN")) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Developer chỉ được tự nhận báo cáo.");
        }
    }

    private void publishUpdate(ErrorReport before, ErrorReport saved, UpdateReportRequest request, Authentication auth) {
        Long actorId = extractUserId(auth);
        if (request.getStatus() != null && !Objects.equals(before.getStatus(), saved.getStatus())) {
            String message = "Trạng thái báo cáo \"" + titleOf(saved) + "\" đã đổi thành " + saved.getStatus() + ".";
            notifications.notifyReviewers("report-updated", saved, message, actorId);
            notifications.notifyUser(saved.getReporterUserId(), "report-updated", saved, message);
            if (Set.of("CLOSED", "WONT_FIX").contains(saved.getStatus()) && request.getCloseReason() != null) {
                CommentRequest closeComment = new CommentRequest();
                closeComment.setText("Lý do đóng/từ chối: " + request.getCloseReason().trim());
                closeComment.setType("PUBLIC");
                service.addComment(saved.getId(), closeComment, auth);
                notifications.notifyUser(saved.getReporterUserId(), "report-comment", saved, "Developer đã thêm lý do xử lý cho báo cáo \"" + titleOf(saved) + "\".");
            }
        }
        if (request.getDevelopmentNotes() != null && !Objects.equals(before.getDevelopmentNotes(), saved.getDevelopmentNotes())) {
            notifications.notifyReviewers("report-updated", saved, "Ghi chú nội bộ của báo cáo \"" + titleOf(saved) + "\" đã được cập nhật.", actorId);
        }
    }

    private String titleOf(ErrorReport report) {
        return report.getTitle() == null || report.getTitle().isBlank() ? "#" + report.getId() : report.getTitle();
    }

    private void requireReportAccess(ErrorReport report, Authentication auth) {
        if (isReviewer(auth)) return;
        Long userId = extractUserId(auth);
        if (userId == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        if (report.getReporterUserId() == null || !report.getReporterUserId().equals(userId)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    }

    private boolean isReviewer(Authentication auth) { return hasRole(auth, "ROLE_ADMIN") || hasRole(auth, "ROLE_DEVELOPER"); }
    private boolean hasRole(Authentication auth, String role) {
        return auth != null && auth.getAuthorities().stream().map(GrantedAuthority::getAuthority).anyMatch(role::equals);
    }
    private Long extractUserId(Authentication auth) {
        return auth != null && auth.getPrincipal() instanceof AuthPrincipal principal ? principal.userId() : null;
    }
    private String username(Authentication auth) {
        return auth != null && auth.getPrincipal() instanceof AuthPrincipal principal ? principal.username() : null;
    }
    private boolean blank(String value) { return value == null || value.isBlank(); }
}
