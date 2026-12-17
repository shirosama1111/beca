package com.example.bugreport.entity;

import jakarta.persistence.*;
import lombok.*;

@Entity
@Table(name = "analysis_rules")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class AnalysisRule {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @Column(nullable = false, length = 200) private String name;
    @Column(nullable = false, length = 2000) private String keywords;
    @Column(nullable = false, length = 2000) private String finding;
    /** Mức độ mà rule này đề xuất khi khớp: LOW | MEDIUM | HIGH | CRITICAL (chọn từ danh sách). */
    @Column(nullable = false, length = 20) @Builder.Default private String severity = "MEDIUM";
    /** Nhóm lỗi: UI | API | PERFORMANCE | SECURITY | DATABASE | LOGIC | OTHER (chọn từ danh sách). */
    @Column(nullable = false, length = 30) @Builder.Default private String category = "OTHER";
    @Builder.Default private boolean enabled = true;
}
