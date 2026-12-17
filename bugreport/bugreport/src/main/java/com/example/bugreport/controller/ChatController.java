package com.example.bugreport.controller;

import com.example.bugreport.dto.ChatRequest;
import com.example.bugreport.entity.ChatMessage;
import com.example.bugreport.entity.ErrorReport;
import com.example.bugreport.repository.ChatMessageRepository;
import com.example.bugreport.repository.ErrorReportRepository;
import com.example.bugreport.security.JwtFilter.AuthPrincipal;
import com.example.bugreport.service.NotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Chat giữa người báo cáo (customer) và developer/admin trên từng báo cáo.
 * Người báo cáo chỉ chat được trên báo cáo của chính mình; developer/admin chat được trên mọi báo cáo.
 */
@RestController
@RequestMapping("/api/reports/{reportId}/chat")
@RequiredArgsConstructor
@CrossOrigin("*")
public class ChatController {
    private static final int MAX_LENGTH = 2000;

    private final ChatMessageRepository messages;
    private final ErrorReportRepository reports;
    private final NotificationService notifications;

    @GetMapping
    public ResponseEntity<List<ChatMessage>> list(@PathVariable Long reportId,
                                                  @RequestParam(required = false) Long after,
                                                  Authentication auth) {
        requireAccess(findReport(reportId), auth);
        return ResponseEntity.ok(after == null
                ? messages.findByReportIdOrderByIdAsc(reportId)
                : messages.findByReportIdAndIdGreaterThanOrderByIdAsc(reportId, after));
    }

    @PostMapping
    public ResponseEntity<ChatMessage> send(@PathVariable Long reportId, @RequestBody ChatRequest request, Authentication auth) {
        ErrorReport report = findReport(reportId);
        requireAccess(report, auth);
        if (request == null || request.getText() == null || request.getText().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Nội dung tin nhắn không được để trống.");
        }
        String text = request.getText().trim();
        if (text.length() > MAX_LENGTH) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tin nhắn tối đa " + MAX_LENGTH + " ký tự.");
        }
        AuthPrincipal principal = (AuthPrincipal) auth.getPrincipal();
        boolean reviewer = isReviewer(auth);
        String role = hasRole(auth, "ROLE_ADMIN") ? "ADMIN" : hasRole(auth, "ROLE_DEVELOPER") ? "DEVELOPER" : "USER";

        ChatMessage saved = messages.save(ChatMessage.builder().reportId(reportId).senderId(principal.userId())
                .senderName(principal.username()).senderRole(role).text(text).createdAt(LocalDateTime.now()).build());

        String preview = text.length() > 120 ? text.substring(0, 120) + "…" : text;
        String notice = principal.username() + ": " + preview;
        Map<String, Object> extra = new LinkedHashMap<>();
        extra.put("chat", saved);
        if (reviewer) {
            // developer/admin trả lời -> báo cho người báo cáo
            if (report.getReporterUserId() != null && !report.getReporterUserId().equals(principal.userId())) {
                notifications.notifyUser(report.getReporterUserId(), "chat-message", report, notice, extra);
            }
        } else {
            // customer nhắn -> báo cho developer phụ trách (hoặc tất cả reviewer nếu chưa ai nhận)
            notifications.notifyAssigneeOrReviewers("chat-message", report, notice, principal.userId(), extra);
        }
        return ResponseEntity.ok(saved);
    }

    private ErrorReport findReport(Long reportId) {
        return reports.findById(reportId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy báo cáo."));
    }

    private void requireAccess(ErrorReport report, Authentication auth) {
        if (auth == null || !(auth.getPrincipal() instanceof AuthPrincipal principal)) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        if (isReviewer(auth)) return;
        if (report.getReporterUserId() == null || !report.getReporterUserId().equals(principal.userId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Bạn không có quyền chat trên báo cáo này.");
        }
    }

    private boolean isReviewer(Authentication auth) { return hasRole(auth, "ROLE_ADMIN") || hasRole(auth, "ROLE_DEVELOPER"); }

    private boolean hasRole(Authentication auth, String role) {
        return auth != null && auth.getAuthorities().stream().map(GrantedAuthority::getAuthority).anyMatch(role::equals);
    }
}
