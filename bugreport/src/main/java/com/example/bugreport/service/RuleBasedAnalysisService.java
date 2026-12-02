package com.example.bugreport.service;

import com.example.bugreport.entity.AnalysisRule;
import com.example.bugreport.repository.AnalysisRuleRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import java.util.*;

/** Explainable built-in and administrator-managed keyword rules. */
@Service
@RequiredArgsConstructor
public class RuleBasedAnalysisService {
    private final AnalysisRuleRepository customRules;

    public List<String> analyze(String title, String description, String consoleErrors) {
        String text = (safe(title) + " " + safe(description) + " " + safe(consoleErrors)).toLowerCase(Locale.ROOT);
        List<String> findings = new ArrayList<>();
        addIfMatches(findings, text, "nullpointerexception|null pointer|undefined is not|cannot read properties", "Có dấu hiệu null/undefined; kiểm tra dữ liệu đầu vào và vị trí stack trace.");
        addIfMatches(findings, text, "failed to fetch|timeout|connection refused|cors", "Có dấu hiệu lỗi mạng; kiểm tra kết nối, endpoint, CORS và timeout.");
        addIfMatches(findings, text, "outofmemory|memory leak|high cpu|slow|latency", "Có dấu hiệu hiệu năng/tài nguyên; xem metrics và log tại thời điểm xảy ra.");
        addIfMatches(findings, text, "unauthorized|forbidden|permission denied|token expired", "Có dấu hiệu xác thực/phân quyền; kiểm tra quyền truy cập và thời hạn phiên.");
        addIfMatches(findings, text, "sql|database|deadlock|constraint violation", "Có dấu hiệu liên quan cơ sở dữ liệu; kiểm tra truy vấn, constraint và transaction.");
        for (AnalysisRule rule : customRules.findByEnabledTrueOrderByIdAsc()) {
            boolean matched = Arrays.stream(rule.getKeywords().split(","))
                    .map(String::trim).filter(term -> !term.isEmpty())
                    .map(term -> term.toLowerCase(Locale.ROOT)).anyMatch(text::contains);
            if (matched) findings.add(rule.getFinding());
        }
        if (findings.isEmpty()) findings.add("Chưa khớp quy tắc phổ biến; cần thêm log và các bước tái hiện.");
        return findings;
    }

    private void addIfMatches(List<String> findings, String text, String keywords, String finding) {
        if (Arrays.stream(keywords.split("\\|" )).anyMatch(text::contains)) findings.add(finding);
    }
    private String safe(String value) { return value == null ? "" : value; }
}
