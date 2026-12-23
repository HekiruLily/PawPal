package com.cpt202.appointment_system.Repositories;

import com.cpt202.appointment_system.Models.ServiceReview;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.domain.Pageable;
import java.util.List;

public interface ServiceReviewRepo extends JpaRepository<ServiceReview,Integer> {
    List<ServiceReview> findByReplyIsNullOrderByCreatedAtDescIdDesc(Pageable page);
}
