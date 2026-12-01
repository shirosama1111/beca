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
    @Builder.Default private boolean enabled = true;
}
