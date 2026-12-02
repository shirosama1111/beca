package com.example.bugreport.controller;

import com.example.bugreport.entity.AnalysisRule;
import com.example.bugreport.repository.AnalysisRuleRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/admin/ai/rules")
@RequiredArgsConstructor
public class AdminRulesController {
    private final AnalysisRuleRepository rules;

    @GetMapping public List<AnalysisRule> list() { return rules.findAll(); }
    @PostMapping public ResponseEntity<?> create(@RequestBody AnalysisRule rule) {
        if (!valid(rule)) return ResponseEntity.badRequest().body("name, keywords and finding are required");
        rule.setId(null);
        return ResponseEntity.ok(rules.save(rule));
    }
    @PutMapping("/{id}") public ResponseEntity<?> update(@PathVariable Long id, @RequestBody AnalysisRule input) {
        if (!valid(input)) return ResponseEntity.badRequest().body("name, keywords and finding are required");
        return rules.findById(id).map(rule -> {
            rule.setName(input.getName().trim()); rule.setKeywords(input.getKeywords().trim());
            rule.setFinding(input.getFinding().trim()); rule.setEnabled(input.isEnabled());
            return ResponseEntity.ok(rules.save(rule));
        }).orElseGet(() -> ResponseEntity.notFound().build());
    }
    @DeleteMapping("/{id}") public ResponseEntity<Void> delete(@PathVariable Long id) {
        if (!rules.existsById(id)) return ResponseEntity.notFound().build();
        rules.deleteById(id); return ResponseEntity.noContent().build();
    }
    private boolean valid(AnalysisRule r) {
        return r != null && text(r.getName()) && text(r.getKeywords()) && text(r.getFinding())
                && r.getName().length() <= 200 && r.getKeywords().length() <= 2000 && r.getFinding().length() <= 2000;
    }
    private boolean text(String s) { return s != null && !s.isBlank(); }
}
