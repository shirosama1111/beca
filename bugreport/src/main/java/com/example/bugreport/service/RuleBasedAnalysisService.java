package com.example.bugreport.service;

import com.example.bugreport.entity.AnalysisRule;
import com.example.bugreport.repository.AnalysisRuleRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.*;

/** Rule có thể giải thích: rule dựng sẵn + rule do admin quản lý (chọn mức độ / nhóm lỗi từ danh sách). */
@Service
@RequiredArgsConstructor
public class RuleBasedAnalysisService {
    public static final List<String> SEVERITIES = List.of("LOW", "MEDIUM", "HIGH", "CRITICAL");
    public static final List<String> CATEGORIES = List.of("UI", "API", "PERFORMANCE", "SECURITY", "DATABASE", "LOGIC", "OTHER");

    /** Một rule đã khớp với báo cáo. */
    public record RuleMatch(String name, String severity, String category, String finding, boolean builtIn) {}

    private record BuiltIn(String name, String[] keywords, String severity, String category, String finding) {}

    /** Các rule mặc định nay được tạo sẵn trong DB (DefaultRulesSeeder) để admin xem/sửa/xóa được. */
    private static final List<BuiltIn> BUILT_IN = List.of();

    private final AnalysisRuleRepository customRules;

    /** Danh sách kết luận dạng chữ (giữ nguyên hành vi cũ cho các màn hình AI). */
    public List<String> analyze(String title, String description, String consoleErrors) {
        List<String> findings = new ArrayList<>();
        for (RuleMatch match : match(title, description, consoleErrors)) findings.add(match.finding());
        if (findings.isEmpty()) findings.add("Chưa khớp quy tắc phổ biến; cần thêm log và các bước tái hiện.");
        return findings;
    }

    /** Các rule khớp, kèm mức độ + nhóm lỗi mà rule đề xuất. */
    public List<RuleMatch> match(String title, String description, String consoleErrors) {
        String text = (safe(title) + " " + safe(description) + " " + safe(consoleErrors)).toLowerCase(Locale.ROOT);
        List<RuleMatch> matches = new ArrayList<>();
        for (BuiltIn rule : BUILT_IN) {
            if (Arrays.stream(rule.keywords()).anyMatch(text::contains)) {
                matches.add(new RuleMatch(rule.name(), rule.severity(), rule.category(), rule.finding(), true));
            }
        }
        for (AnalysisRule rule : customRules.findByEnabledTrueOrderByIdAsc()) {
            boolean matched = Arrays.stream(rule.getKeywords().split(","))
                    .map(String::trim).filter(term -> !term.isEmpty())
                    .map(term -> term.toLowerCase(Locale.ROOT)).anyMatch(text::contains);
            if (matched) {
                matches.add(new RuleMatch(rule.getName(), normalizeSeverity(rule.getSeverity()),
                        rule.getCategory() == null ? "OTHER" : rule.getCategory(), rule.getFinding(), false));
            }
        }
        return matches;
    }

    /** Mức độ cao nhất trong các rule khớp; null nếu không có rule nào khớp. */
    public String highestSeverity(List<RuleMatch> matches) {
        return matches.stream().map(RuleMatch::severity).max(Comparator.comparingInt(SEVERITIES::indexOf)).orElse(null);
    }

    private String normalizeSeverity(String value) {
        String upper = value == null ? "" : value.trim().toUpperCase(Locale.ROOT);
        return SEVERITIES.contains(upper) ? upper : "MEDIUM";
    }

    private String safe(String value) { return value == null ? "" : value; }
}
