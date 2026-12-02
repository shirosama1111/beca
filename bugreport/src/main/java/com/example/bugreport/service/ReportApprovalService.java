package com.example.bugreport.service;

import com.example.bugreport.entity.ErrorReport;
import com.example.bugreport.repository.ErrorReportRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class ReportApprovalService {
    private static final Set<String> PRIORITIES = Set.of("LOW", "MEDIUM", "HIGH", "CRITICAL");
    private final ErrorReportRepository reports;
    private final MlClassificationService ml;
    private final NotificationService notifications;

    @Transactional
    public ErrorReport approve(Long id, String requestedPriority, String reviewer) {
        ErrorReport report = reports.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Report not found"));
        if ("APPROVED".equals(report.getApprovalStatus())) throw new ResponseStatusException(HttpStatus.CONFLICT, "Report already approved");
        String priority = requestedPriority == null || requestedPriority.isBlank() ? null : requestedPriority.trim().toUpperCase();
        if (priority != null && !PRIORITIES.contains(priority)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid priority");
        if (priority == null) {
            var prediction = ml.predict(report);
            priority = PRIORITIES.contains(prediction.severity()) ? prediction.severity() : "MEDIUM";
        }
        report.setPriority(priority);
        report.setApprovalStatus("APPROVED");
        report.setApprovedBy(reviewer);
        ErrorReport saved = reports.save(report);
        notifications.publishReviewResult(saved);
        return saved;
    }

    @Transactional(readOnly = true)
    public java.util.List<ErrorReport> pending() { return reports.findByApprovalStatusOrderByCreatedAtDesc("PENDING"); }
}
