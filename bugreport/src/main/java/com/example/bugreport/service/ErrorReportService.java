package com.example.bugreport.service;

import com.example.bugreport.dto.CommentRequest;
import com.example.bugreport.dto.CreateReportRequest;
import com.example.bugreport.dto.UpdateReportRequest;
import com.example.bugreport.entity.Comment;
import com.example.bugreport.entity.ErrorReport;
import com.example.bugreport.entity.ErrorReportHistory;
import com.example.bugreport.repository.CommentRepository;
import com.example.bugreport.repository.ErrorReportHistoryRepository;
import com.example.bugreport.repository.ErrorReportRepository;
import com.example.bugreport.security.JwtFilter.AuthPrincipal;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class ErrorReportService {
    private final ErrorReportRepository repository;
    private final CommentRepository commentRepository;
    private final NotificationService notificationService;
    private final ErrorReportHistoryRepository historyRepository;

    public ErrorReport create(CreateReportRequest request, Long reporterUserId) {
        LocalDateTime now = LocalDateTime.now();
        ErrorReport report = ErrorReport.builder().title(request.getTitle().trim()).description(request.getDescription())
                .image(request.getImage()).url(request.getUrl()).priority(null).approvalStatus("PENDING")
                .reporterType(request.getReporterType() != null ? request.getReporterType() : "USER")
                .reporterName(request.getReporterName()).reporterEmail(request.getReporterEmail())
                .category(request.getCategory() != null ? request.getCategory() : "OTHER")
                .browserInfo(request.getBrowserInfo()).consoleErrors(request.getConsoleErrors()).steps(request.getSteps())
                .version(request.getVersion()).createdAt(now).updatedAt(now).status("OPEN").viewCount(0)
                .reporterUserId(reporterUserId).build();
        ErrorReport saved = repository.save(report);
        notificationService.publishNewReport(saved);
        return saved;
    }

    public List<ErrorReportHistory> getHistory(Long reportId) {
        return historyRepository.findByReportIdOrderByCreatedAtDesc(reportId);
    }

    public List<ErrorReport> getAll() { return repository.findAllByOrderByCreatedAtDesc(); }
    public List<ErrorReport> getFiltered(String status, String priority, String assignee, String category, String reporterType) {
        return repository.findFiltered(status, priority, assignee, category, reporterType);
    }
    public List<ErrorReport> searchByTitle(String keyword) { return repository.findByTitleContainingIgnoreCaseOrderByCreatedAtDesc(keyword); }
    public List<ErrorReport> getByUserId(Long userId) { return repository.findByReporterUserIdOrderByCreatedAtDesc(userId); }

    public ErrorReport getById(Long id) {
        ErrorReport report = repository.findById(id).orElseThrow(() -> new RuntimeException("Report not found: " + id));
        report.setViewCount(report.getViewCount() + 1);
        return repository.save(report);
    }

    private void recordChange(Long reportId, String changeType, String oldValue, String newValue, String currentUser) {
        historyRepository.save(ErrorReportHistory.builder().reportId(reportId).changeType(changeType)
                .oldValue(oldValue).newValue(newValue).changedBy(currentUser).createdAt(LocalDateTime.now()).build());
    }

    @Transactional
    public ErrorReport update(Long id, UpdateReportRequest request, String actor) {
        ErrorReport report = repository.findByIdForUpdate(id).orElseThrow(() -> new RuntimeException("Report not found: " + id));
        String changedBy = actor == null || actor.isBlank() ? "SYSTEM" : actor;
        if (request.getStatus() != null && !request.getStatus().equals(report.getStatus())) {
            recordChange(id, "STATUS", report.getStatus(), request.getStatus(), changedBy);
            report.setStatus(request.getStatus());
        }
        if (request.getPriority() != null && "APPROVED".equals(report.getApprovalStatus())) {
            String nextPriority = request.getPriority().trim().toUpperCase();
            if (!nextPriority.equals(report.getPriority())) recordChange(id, "PRIORITY", report.getPriority(), nextPriority, changedBy);
            report.setPriority(nextPriority);
        }
        if (request.getCategory() != null && !request.getCategory().equals(report.getCategory())) {
            recordChange(id, "CATEGORY", report.getCategory(), request.getCategory(), changedBy);
            report.setCategory(request.getCategory());
        }
        if (request.getDevelopmentNotes() != null && !request.getDevelopmentNotes().equals(report.getDevelopmentNotes())) {
            recordChange(id, "DEVELOPMENT_NOTES", "(đã lưu)", "(đã cập nhật)", changedBy);
            report.setDevelopmentNotes(request.getDevelopmentNotes());
        }
        if (request.getAssignee() != null && !request.getAssignee().equals(report.getAssignee())) {
            recordChange(id, "ASSIGNEE", report.getAssignee(), request.getAssignee(), changedBy);
            report.setAssignee(request.getAssignee());
            if ("OPEN".equals(report.getStatus())) {
                recordChange(id, "STATUS", "OPEN", "IN_PROGRESS", changedBy);
                report.setStatus("IN_PROGRESS");
            }
        }
        report.setUpdatedAt(LocalDateTime.now());
        return repository.save(report);
    }

    @Transactional
    public ErrorReport claim(Long id, String username) {
        ErrorReport report = repository.findByIdForUpdate(id).orElseThrow(() -> new RuntimeException("Report not found: " + id));
        if (report.getAssignee() != null && !report.getAssignee().isBlank() && !report.getAssignee().equals(username)) {
            throw new IllegalStateException("Báo cáo này đã được developer khác nhận.");
        }
        if (!username.equals(report.getAssignee())) {
            recordChange(id, "ASSIGNEE", report.getAssignee(), username, username);
            report.setAssignee(username);
        }
        if ("OPEN".equals(report.getStatus())) {
            recordChange(id, "STATUS", "OPEN", "IN_PROGRESS", username);
            report.setStatus("IN_PROGRESS");
        }
        report.setUpdatedAt(LocalDateTime.now());
        return repository.save(report);
    }

    public Comment addComment(Long reportId, CommentRequest request, Authentication auth) {
        ErrorReport report = repository.findById(reportId).orElseThrow(() -> new RuntimeException("Report not found: " + reportId));
        String author = auth != null && auth.getPrincipal() instanceof AuthPrincipal principal ? principal.username() : "Anonymous";
        String type = request.getType() == null ? "PUBLIC" : request.getType().trim().toUpperCase();
        return commentRepository.save(Comment.builder().errorReport(report).text(request.getText().trim()).author(author)
                .type(type).createdAt(LocalDateTime.now()).build());
    }

    public List<Comment> getComments(Long reportId) { return commentRepository.findByErrorReportIdOrderByCreatedAtDesc(reportId); }
    public List<Comment> getPublicComments(Long reportId) { return commentRepository.findPublicByReportId(reportId); }
    public void delete(Long id) { repository.deleteById(id); }
    public Map<String, Long> getStats() {
        return Map.of("OPEN", repository.countByStatus("OPEN"), "IN_PROGRESS", repository.countByStatus("IN_PROGRESS"),
                "RESOLVED", repository.countByStatus("RESOLVED"), "TOTAL", repository.count());
    }
    public Map<String, Long> getStatsByPriority() {
        return Map.of("LOW", repository.countByPriority("LOW"), "MEDIUM", repository.countByPriority("MEDIUM"),
                "HIGH", repository.countByPriority("HIGH"), "CRITICAL", repository.countByPriority("CRITICAL"));
    }
    public List<ErrorReport> getTopUnassigned(int limit) { return repository.findTopUnassigned(PageRequest.of(0, limit)); }
}
