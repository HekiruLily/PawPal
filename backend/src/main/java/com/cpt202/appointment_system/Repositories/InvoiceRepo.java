package com.cpt202.appointment_system.Repositories;

import com.cpt202.appointment_system.Models.Invoice;
import com.cpt202.appointment_system.Models.ServiceReview;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface InvoiceRepo extends JpaRepository<Invoice,Integer> {
    interface Receipt {
        String getStatus();
        Invoice getBill();
        ServiceReview getReview();
    }

    // Preserve the appointment row even before payment, without loading its full object graph.
    @Query("select a.status as status, i as bill, r as review from Appointment a " +
           "left join Invoice i on i.aid=a.aid left join ServiceReview r on r.id=i.aid " +
           "where a.aid=?1 and (a.user.uid=?2 or ?3=true)")
    Receipt receipt(Integer aid, Integer uid, boolean manager);
}
