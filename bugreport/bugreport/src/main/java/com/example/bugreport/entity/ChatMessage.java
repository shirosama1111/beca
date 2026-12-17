package com.example.bugreport.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/** Tin nhắn chat giữa người báo cáo (customer) và developer/admin trên một báo cáo. */
@Entity
@Table(name = "chat_messages", indexes = @Index(name = "idx_chat_report", columnList = "reportId"))
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class ChatMessage {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @Column(nullable = false) private Long reportId;
    private Long senderId;
    private String senderName;
    /** ADMIN | DEVELOPER | USER */
    private String senderRole;
    @Column(columnDefinition = "TEXT", nullable = false) private String text;
    private LocalDateTime createdAt;
}
