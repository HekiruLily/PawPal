package com.cpt202.appointment_system.Services;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.cpt202.appointment_system.Models.Appointment;
import com.cpt202.appointment_system.Repositories.*;

@Service
@EnableScheduling
@ConditionalOnProperty(name = "pawpal.expiry.enabled", havingValue = "true", matchIfMissing = true)
public class AppointmentExpiryService {
    private final GroomerRepo groomers;
    private final AppointmentRepo appointments;
    private final NotificationService notifications;
    public AppointmentExpiryService(GroomerRepo groomers, AppointmentRepo appointments, NotificationService notifications) {
        this.groomers = groomers; this.appointments = appointments; this.notifications = notifications;
    }
    @Scheduled(fixedDelayString = "${pawpal.expiry.interval:60000}", initialDelayString = "${pawpal.expiry.interval:60000}")
    @Transactional
    public void expire() {
        java.sql.Timestamp now = java.sql.Timestamp.from(java.time.Instant.now());
        // Bound each run and avoid taking the schedule lock when nothing is due.
        java.util.List<Integer> ids = appointments.findDueIds(now, org.springframework.data.domain.PageRequest.of(0, 100));
        if (ids.isEmpty()) return;
        groomers.lockSchedule();
        // A locking read sees the committed status after another backend finishes its run.
        for (Appointment a : appointments.lockDue(ids, now)) {
            a.setStatus("expired"); notifications.changed(a);
        }
    }
}
