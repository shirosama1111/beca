package com.example.bugreport.repository;

import com.example.bugreport.entity.UserNotification;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface UserNotificationRepository extends JpaRepository<UserNotification, Long> {
    List<UserNotification> findTop50ByUserIdOrderByCreatedAtDescIdDesc(Long userId);
    long countByUserIdAndSeenFalse(Long userId);
    Optional<UserNotification> findByIdAndUserId(Long id, Long userId);

    @Modifying
    @Query("UPDATE UserNotification n SET n.seen = true WHERE n.userId = :userId AND n.seen = false")
    int markAllSeen(@Param("userId") Long userId);
}
