package com.cpt202.appointment_system.Repositories;

import java.util.List;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.jpa.repository.JpaRepository;
import com.cpt202.appointment_system.Models.Notification;

public interface NotificationRepo extends JpaRepository<Notification, Long> {
    long countByUserIdAndReadAtIsNull(Integer userId);
    List<Notification> findByUserIdOrderByCreatedAtDesc(Integer userId);

    @Query("select n from Notification n where n.userId = ?1 and (?2 is null or "
            + "n.createdAt < (select c.createdAt from Notification c where c.id = ?2 and c.userId = ?1) or "
            + "(n.createdAt = (select c.createdAt from Notification c where c.id = ?2 and c.userId = ?1) and n.id < ?2)) "
            + "order by n.createdAt desc, n.id desc")
    List<Notification> page(Integer userId, Long before, Pageable size);
}
