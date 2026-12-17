package com.example.bugreport.controller;

import com.example.bugreport.entity.AnalysisRule;
import com.example.bugreport.repository.AnalysisRuleRepository;
import com.example.bugreport.service.RuleBasedAnalysisService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@RestController
@RequestMapping("/api/admin/ai/rules")
@RequiredArgsConstructor
public class AdminRulesController {
    private static final int NAME_LIMIT = 200;
    private static final int KEYWORDS_LIMIT = 2000;
    private static final int FINDING_LIMIT = 2000;

    private final AnalysisRuleRepository rules;

    /**
     * Các lựa chọn để form rule hiển thị dạng chọn mục (không phải gõ tay):
     * mức độ, nhóm lỗi, từ khóa gợi ý theo nhóm và mẫu nội dung phân tích theo nhóm.
     */
    @GetMapping("/options")
    public Map<String, Object> options() {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("severities", List.of(
                option("LOW", "Thấp", "Ảnh hưởng nhỏ, có cách khắc phục tạm, không chặn người dùng."),
                option("MEDIUM", "Trung bình", "Ảnh hưởng một phần chức năng nhưng vẫn dùng được."),
                option("HIGH", "Cao", "Chức năng quan trọng lỗi, nhiều người dùng bị ảnh hưởng."),
                option("CRITICAL", "Nghiêm trọng", "Hệ thống ngừng hoạt động, mất/lộ dữ liệu hoặc lỗ hổng bảo mật.")));
        result.put("categories", List.of(
                option("UI", "Giao diện", ""), option("API", "API / Mạng", ""), option("PERFORMANCE", "Hiệu năng", ""),
                option("SECURITY", "Bảo mật / Phân quyền", ""), option("DATABASE", "Cơ sở dữ liệu", ""),
                option("LOGIC", "Logic / Null", ""), option("OTHER", "Khác", "")));

        Map<String, List<String>> keywords = new LinkedHashMap<>();
        keywords.put("UI", List.of("layout", "css", "button", "responsive", "overflow", "không hiển thị", "render"));
        keywords.put("API", List.of("failed to fetch", "timeout", "500", "404", "cors", "connection refused", "bad gateway"));
        keywords.put("PERFORMANCE", List.of("slow", "latency", "memory leak", "high cpu", "outofmemory", "lag", "chậm"));
        keywords.put("SECURITY", List.of("unauthorized", "forbidden", "token expired", "permission denied", "xss", "csrf", "401", "403"));
        keywords.put("DATABASE", List.of("sql", "deadlock", "constraint violation", "database", "duplicate key", "lock wait"));
        keywords.put("LOGIC", List.of("nullpointerexception", "null pointer", "undefined is not", "cannot read properties", "typeerror"));
        keywords.put("OTHER", List.of("exception", "error", "crash", "freeze"));
        result.put("keywordSuggestions", keywords);

        Map<String, List<String>> templates = new LinkedHashMap<>();
        templates.put("UI", List.of("Có dấu hiệu lỗi hiển thị giao diện; kiểm tra CSS, layout và kích thước màn hình.",
                "Thành phần giao diện không phản hồi; kiểm tra sự kiện click và trạng thái disabled."));
        templates.put("API", List.of("Có dấu hiệu lỗi gọi API; kiểm tra endpoint, mã HTTP trả về, CORS và timeout.",
                "Dịch vụ phía sau không phản hồi; kiểm tra trạng thái server và kết nối mạng."));
        templates.put("PERFORMANCE", List.of("Có dấu hiệu chậm hoặc tốn tài nguyên; xem metrics CPU/RAM và log tại thời điểm lỗi.",
                "Nghi ngờ rò rỉ bộ nhớ; kiểm tra các vòng lặp, listener và cache không được giải phóng."));
        templates.put("SECURITY", List.of("Có dấu hiệu lỗi xác thực/phân quyền; kiểm tra token, vai trò và thời hạn phiên.",
                "Có thể có rủi ro bảo mật; cần xem xét ngay và hạn chế quyền truy cập liên quan."));
        templates.put("DATABASE", List.of("Có dấu hiệu lỗi cơ sở dữ liệu; kiểm tra truy vấn, constraint và transaction.",
                "Nghi ngờ khóa/deadlock; kiểm tra thứ tự truy cập bảng và thời gian giữ transaction."));
        templates.put("LOGIC", List.of("Có dấu hiệu null/undefined; kiểm tra dữ liệu đầu vào và vị trí stack trace.",
                "Luồng xử lý trả kết quả sai; kiểm tra điều kiện rẽ nhánh và dữ liệu đầu vào."));
        templates.put("OTHER", List.of("Chưa xác định rõ nguyên nhân; cần thêm log và các bước tái hiện."));
        result.put("findingTemplates", templates);
        return result;
    }

    @GetMapping
    public List<AnalysisRule> list() {
        return rules.findAll();
    }

    @PostMapping
    public ResponseEntity<?> create(@RequestBody(required = false) AnalysisRule rule) {
        Map<String, String> errors = validate(rule);
        if (!errors.isEmpty()) return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng kiểm tra dữ liệu rule.", "errors", errors));

        normalize(rule);
        rule.setId(null);
        return ResponseEntity.ok(rules.save(rule));
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> update(@PathVariable Long id, @RequestBody(required = false) AnalysisRule input) {
        Map<String, String> errors = validate(input);
        if (!errors.isEmpty()) return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng kiểm tra dữ liệu rule.", "errors", errors));

        return rules.findById(id).map(rule -> {
            normalize(input);
            rule.setName(input.getName());
            rule.setKeywords(input.getKeywords());
            rule.setFinding(input.getFinding());
            rule.setSeverity(input.getSeverity());
            rule.setCategory(input.getCategory());
            rule.setEnabled(input.isEnabled());
            return ResponseEntity.ok(rules.save(rule));
        }).orElseGet(() -> ResponseEntity.notFound().build());
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        if (!rules.existsById(id)) return ResponseEntity.notFound().build();
        rules.deleteById(id);
        return ResponseEntity.noContent().build();
    }

    private Map<String, Object> option(String value, String label, String description) {
        Map<String, Object> option = new LinkedHashMap<>();
        option.put("value", value);
        option.put("label", label);
        option.put("description", description);
        return option;
    }

    private Map<String, String> validate(AnalysisRule rule) {
        Map<String, String> errors = new LinkedHashMap<>();
        if (rule == null) {
            errors.put("form", "Dữ liệu rule không hợp lệ.");
            return errors;
        }

        String name = trimToNull(rule.getName());
        String keywords = trimToNull(rule.getKeywords());
        String finding = trimToNull(rule.getFinding());
        String severity = rule.getSeverity() == null ? null : rule.getSeverity().trim().toUpperCase(Locale.ROOT);
        String category = rule.getCategory() == null ? null : rule.getCategory().trim().toUpperCase(Locale.ROOT);

        if (name == null) errors.put("name", "Tên rule không được để trống.");
        else if (name.length() > NAME_LIMIT) errors.put("name", "Tên rule tối đa " + NAME_LIMIT + " ký tự.");

        if (severity == null || !RuleBasedAnalysisService.SEVERITIES.contains(severity)) errors.put("severity", "Hãy chọn một mức độ.");
        if (category == null || !RuleBasedAnalysisService.CATEGORIES.contains(category)) errors.put("category", "Hãy chọn một nhóm lỗi.");

        if (keywords == null) {
            errors.put("keywords", "Cần chọn hoặc thêm ít nhất một từ khóa.");
        } else if (keywords.length() > KEYWORDS_LIMIT) {
            errors.put("keywords", "Danh sách từ khóa tối đa " + KEYWORDS_LIMIT + " ký tự.");
        } else {
            String[] terms = keywords.split(",", -1);
            List<String> cleaned = new ArrayList<>();
            for (String term : terms) {
                String value = term.trim();
                if (value.isEmpty()) {
                    errors.put("keywords", "Từ khóa không được để trống.");
                    break;
                }
                if (cleaned.stream().anyMatch(existing -> existing.equalsIgnoreCase(value))) {
                    errors.put("keywords", "Danh sách không được chứa từ khóa trùng lặp: " + value);
                    break;
                }
                cleaned.add(value);
            }
        }

        if (finding == null) errors.put("finding", "Hãy chọn một mẫu nội dung phân tích hoặc nhập nội dung.");
        else if (finding.length() > FINDING_LIMIT) errors.put("finding", "Nội dung phân tích tối đa " + FINDING_LIMIT + " ký tự.");
        return errors;
    }

    private void normalize(AnalysisRule rule) {
        rule.setName(rule.getName().trim());
        rule.setKeywords(String.join(", ", List.of(rule.getKeywords().split(",", -1)).stream().map(String::trim).toList()));
        rule.setFinding(rule.getFinding().trim());
        rule.setSeverity(rule.getSeverity().trim().toUpperCase(Locale.ROOT));
        rule.setCategory(rule.getCategory().trim().toUpperCase(Locale.ROOT));
    }

    private String trimToNull(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
