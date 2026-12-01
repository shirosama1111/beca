package com.example.bugreport.repository;

import com.example.bugreport.entity.AnalysisRule;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface AnalysisRuleRepository extends JpaRepository<AnalysisRule, Long> {
    List<AnalysisRule> findByEnabledTrueOrderByIdAsc();
}
