package com.example.bugreport.service;

import com.example.bugreport.entity.ErrorReport;
import com.example.bugreport.repository.ErrorReportRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class ReportApprovalService {
    private static final Set<String> PRIORITIES = Set.of("LOW", "MEDIUM", "HIGH", "CRITICAL");
    private final ErrorReportRepository reports;
    private final MlClassificationService ml;
    private final RuleBasedAnalysisService rules;
    private final NotificationService notifications;

    @Transactional
    public ErrorReport approve(Long id, String requestedPriority, String reviewer) {
        ErrorReport report = reports.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Report not found"));
        if ("APPROVED".equals(report.getApprovalStatus())) throw new ResponseStatusException(HttpStatus.CONFLICT, "Báo cáo đã được duyệt trước đó.");
        String priority = requestedPriority == null || requestedPriority.isBlank() ? null : requestedPriority.trim().toUpperCase(Locale.ROOT);
        if (priority != null && !PRIORITIES.contains(priority)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Mức độ không hợp lệ.");
        if (priority == null) priority = String.valueOf(suggest(report).get("recommended"));
        report.setPriority(priority);
        report.setApprovalStatus("APPROVED");
        report.setApprovedBy(reviewer);
        ErrorReport saved = reports.save(report);
        // Chỉ gửi một thông báo tới người báo cáo (trước đây bị gửi 2 lần: ở service và controller).
        notifications.notifyUser(saved.getReporterUserId(), "report-reviewed", saved,
                "Báo cáo \"" + (saved.getTitle() == null ? "#" + saved.getId() : saved.getTitle()) + "\" đã được duyệt, mức độ: " + priority + ".");
        return saved;
    }

    @Transactional(readOnly = true)
    public List<ErrorReport> pending() { return reports.findByApprovalStatusOrderByCreatedAtDesc("PENDING"); }

    /** Gợi ý mức độ từ rule-based + ML để admin tham khảo khi chọn. */
    @Transactional(readOnly = true)
    public Map<String, Object> suggest(Long id) {
        ErrorReport report = reports.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Report not found"));
        return suggest(report);
    }

    private Map<String, Object> suggest(ErrorReport report) {
        var matches = rules.match(report.getTitle(), report.getDescription(), report.getConsoleErrors());
        String ruleSeverity = rules.highestSeverity(matches);
        var prediction = ml.predict(report);
        String mlSeverity = "COMPLETED".equals(prediction.status()) && prediction.severity() != null
                && PRIORITIES.contains(prediction.severity().toUpperCase(Locale.ROOT)) ? prediction.severity().toUpperCase(Locale.ROOT) : null;

        String recommended = "MEDIUM";
        String source = "DEFAULT";
        if (ruleSeverity != null && mlSeverity != null) {
            recommended = rank(ruleSeverity) >= rank(mlSeverity) ? ruleSeverity : mlSeverity;
            source = "RULE_ML";
        } else if (ruleSeverity != null) {
            recommended = ruleSeverity;
            source = "RULE";
        } else if (mlSeverity != null) {
            recommended = mlSeverity;
            source = "ML";
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("recommended", recommended);
        result.put("source", source);
        result.put("ruleSeverity", ruleSeverity);
        result.put("rules", matches.stream().map(m -> Map.of("name", m.name(), "severity", m.severity(), "category", m.category())).toList());
        result.put("mlSeverity", mlSeverity);
        result.put("mlConfidence", prediction.confidence());
        result.put("mlStatus", prediction.status());
        return result;
    }

    private int rank(String severity) { return RuleBasedAnalysisService.SEVERITIES.indexOf(severity); }
}
