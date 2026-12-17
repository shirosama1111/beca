package com.example.bugreport.controller;

import com.example.bugreport.entity.ErrorReport;
import com.example.bugreport.security.JwtFilter.AuthPrincipal;
import com.example.bugreport.service.ReportApprovalService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/reports")
@RequiredArgsConstructor
public class ReportApprovalController {
    private final ReportApprovalService approvals;

    @GetMapping("/pending-approval")
    public ResponseEntity<List<ErrorReport>> pending(Authentication auth) {
        if (!canReview(auth)) return ResponseEntity.status(403).build();
        return ResponseEntity.ok(approvals.pending());
    }

    /** Mức độ gợi ý (rule + ML) cho một báo cáo đang chờ duyệt. */
    @GetMapping("/{id}/severity-suggestion")
    public ResponseEntity<Map<String, Object>> suggestion(@PathVariable Long id, Authentication auth) {
        if (!canReview(auth)) return ResponseEntity.status(403).build();
        return ResponseEntity.ok(approvals.suggest(id));
    }

    @PostMapping("/{id}/approve")
    public ResponseEntity<ErrorReport> approve(@PathVariable Long id, @RequestBody(required = false) Map<String, String> body, Authentication auth) {
        if (!canReview(auth)) return ResponseEntity.status(403).build();
        String reviewer = auth.getPrincipal() instanceof AuthPrincipal principal ? principal.username() : "reviewer";
        return ResponseEntity.ok(approvals.approve(id, body == null ? null : body.get("priority"), reviewer));
    }

    private boolean canReview(Authentication auth) {
        return auth != null && auth.isAuthenticated() && auth.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority).anyMatch(role -> role.equals("ROLE_ADMIN") || role.equals("ROLE_DEVELOPER"));
    }
}
