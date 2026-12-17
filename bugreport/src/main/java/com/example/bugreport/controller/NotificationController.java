package com.example.bugreport.controller;

import com.example.bugreport.security.JwtFilter.AuthPrincipal;
import com.example.bugreport.security.JwtUtil;
import com.example.bugreport.service.NotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.Map;

@RestController
@RequestMapping("/api/notifications")
@RequiredArgsConstructor
@CrossOrigin("*")
public class NotificationController {
    private final NotificationService notificationService;
    private final JwtUtil jwtUtil;

    /** Danh sách thông báo gần đây + số chưa đọc của người đang đăng nhập. */
    @GetMapping
    public ResponseEntity<Map<String, Object>> list(Authentication auth) {
        return ResponseEntity.ok(notificationService.list(requireUserId(auth)));
    }

    @PostMapping("/{id}/read")
    public ResponseEntity<Void> markRead(@PathVariable Long id, Authentication auth) {
        notificationService.markRead(requireUserId(auth), id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/read-all")
    public ResponseEntity<Map<String, Integer>> markAllRead(Authentication auth) {
        return ResponseEntity.ok(Map.of("updated", notificationService.markAllRead(requireUserId(auth))));
    }

    // EventSource của trình duyệt không gửi được header Authorization,
    // nên client truyền JWT qua query parameter.
    @GetMapping({"/subscribe", "/stream"})
    public SseEmitter subscribe(@RequestParam String token) {
        if (token.isBlank() || !jwtUtil.validateToken(token)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Phiên đăng nhập không hợp lệ.");
        }
        Long userId = jwtUtil.extractUserId(token);
        String role = jwtUtil.extractRole(token);
        if (userId == null || role == null || role.isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Thiếu thông tin tài khoản.");
        }
        return notificationService.subscribe(userId, jwtUtil.extractUsername(token), role);
    }

    private Long requireUserId(Authentication auth) {
        if (auth != null && auth.getPrincipal() instanceof AuthPrincipal principal && principal.userId() != null) {
            return principal.userId();
        }
        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    }
}
