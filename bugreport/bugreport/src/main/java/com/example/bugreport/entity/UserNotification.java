package com.example.bugreport.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/** Thông báo được lưu cho từng người nhận, để không bị mất khi chuyển trang hoặc đang offline. */
@Entity
@Table(name = "user_notifications", indexes = @Index(name = "idx_notif_user", columnList = "userId, seen"))
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class UserNotification {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @Column(nullable = false) private Long userId;
    /** new-report | report-updated | report-comment | report-reviewed | chat-message */
    @Column(nullable = false, length = 40) private String type;
    private Long reportId;
    @Column(length = 300) private String title;
    @Column(length = 1000) private String message;
    @Builder.Default private boolean seen = false;
    private LocalDateTime createdAt;
}
