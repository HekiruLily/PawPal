package com.cpt202.appointment_system.Repositories;

import com.cpt202.appointment_system.Models.ServiceReview;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Slice;

public interface ServiceReviewRepo extends JpaRepository<ServiceReview,Integer> {
    Slice<ServiceReview> findByReplyIsNullOrderByCreatedAtDescIdDesc(Pageable page);
}
