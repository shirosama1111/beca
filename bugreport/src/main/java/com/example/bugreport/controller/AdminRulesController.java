package com.example.bugreport.controller;

import com.example.bugreport.entity.AnalysisRule;
import com.example.bugreport.repository.AnalysisRuleRepository;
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

    private Map<String, String> validate(AnalysisRule rule) {
        Map<String, String> errors = new LinkedHashMap<>();
        if (rule == null) {
            errors.put("form", "Dữ liệu rule không hợp lệ.");
            return errors;
        }

        String name = trimToNull(rule.getName());
        String keywords = trimToNull(rule.getKeywords());
        String finding = trimToNull(rule.getFinding());

        if (name == null) errors.put("name", "Tên rule không được để trống.");
        else if (name.length() > NAME_LIMIT) errors.put("name", "Tên rule tối đa " + NAME_LIMIT + " ký tự.");

        if (keywords == null) {
            errors.put("keywords", "Cần nhập ít nhất một từ khóa.");
        } else if (keywords.length() > KEYWORDS_LIMIT) {
            errors.put("keywords", "Danh sách từ khóa tối đa " + KEYWORDS_LIMIT + " ký tự.");
        } else {
            String[] terms = keywords.split(",", -1);
            List<String> cleaned = new ArrayList<>();
            for (String term : terms) {
                String value = term.trim();
                if (value.isEmpty()) {
                    errors.put("keywords", "Từ khóa phải được phân tách bằng dấu phẩy và không được có mục rỗng.");
                    break;
                }
                if (cleaned.stream().anyMatch(existing -> existing.equalsIgnoreCase(value))) {
                    errors.put("keywords", "Danh sách không được chứa từ khóa trùng lặp: " + value);
                    break;
                }
                cleaned.add(value);
            }
        }

        if (finding == null) errors.put("finding", "Nội dung phân tích không được để trống.");
        else if (finding.length() > FINDING_LIMIT) errors.put("finding", "Nội dung phân tích tối đa " + FINDING_LIMIT + " ký tự.");
        return errors;
    }

    private void normalize(AnalysisRule rule) {
        rule.setName(rule.getName().trim());
        rule.setKeywords(String.join(", ", List.of(rule.getKeywords().split(",", -1)).stream().map(String::trim).toList()));
        rule.setFinding(rule.getFinding().trim());
    }

    private String trimToNull(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
