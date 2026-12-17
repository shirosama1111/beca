package com.example.bugreport.repository;

import com.example.bugreport.entity.ChatMessage;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ChatMessageRepository extends JpaRepository<ChatMessage, Long> {
    List<ChatMessage> findByReportIdOrderByIdAsc(Long reportId);
    List<ChatMessage> findByReportIdAndIdGreaterThanOrderByIdAsc(Long reportId, Long afterId);
}
