package com.example.bugreport.repository;

import com.example.bugreport.entity.Comment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface CommentRepository extends JpaRepository<Comment, Long> {
    List<Comment> findByErrorReportIdOrderByCreatedAtDesc(Long reportId);

    @Query("SELECT c FROM Comment c WHERE c.errorReport.id = :reportId AND (c.type IS NULL OR UPPER(c.type) <> 'INTERNAL') ORDER BY c.createdAt DESC")
    List<Comment> findPublicByReportId(@Param("reportId") Long reportId);
}
