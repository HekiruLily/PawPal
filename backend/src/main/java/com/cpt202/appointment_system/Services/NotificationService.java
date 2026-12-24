package com.cpt202.appointment_system.Services;

import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.cpt202.appointment_system.Common.*;
import com.cpt202.appointment_system.Models.*;
import com.cpt202.appointment_system.Repositories.NotificationRepo;

@Service
public class NotificationService {
    private static final DateTimeFormatter SHOP_TIME = DateTimeFormatter.ofPattern("dd/MM/uuuu HH:mm").withZone(ApiViews.ZONE);
    private final NotificationRepo notifications;
    public NotificationService(NotificationRepo notifications) { this.notifications = notifications; }
    public long unreadCount(int userId) {
        return notifications.countByUserIdAndReadAtIsNull(userId);
    }
    public void changed(Appointment a) {
        save(a, "Lịch " + (a.getReference() == null ? a.getAid() : a.getReference()) + ": " + AppointmentStatus.current(a));
    }
    public void rescheduled(Appointment a, Instant previous) {
        save(a, "Lịch " + ApiViews.appointmentReference(a) + " đã dời từ " + SHOP_TIME.format(previous)
                + " sang " + SHOP_TIME.format(a.getStartTime().toInstant()) + " (giờ cửa hàng).");
    }
    private void save(Appointment a, String message) {
        Notification n = new Notification();
        n.setUserId(a.getUser().getUid()); n.setAppointmentId(a.getAid());
        n.setStatus(AppointmentStatus.current(a));
        n.setMessage(message);
        n.setCreatedAt(Instant.now()); notifications.save(n);
    }
    public List<Notification> list(User user) { return notifications.findByUserIdOrderByCreatedAtDesc(user.getUid()); }
    public record Page(List<Notification> items, Long nextBefore) {}
    public Page page(User user, int limit, Long before) {
        if (limit < 1 || limit > 50 || (before != null && before <= 0))
            throw new ApiException(400, "Tham số phân trang không hợp lệ.");
        List<Notification> rows = notifications.page(user.getUid(), before,
                org.springframework.data.domain.PageRequest.of(0, limit + 1));
        return rows.size() > limit
                ? new Page(rows.subList(0, limit), rows.get(limit - 1).getId())
                : new Page(rows, null);
    }
    @Transactional
    public Notification read(User user, Long id) {
        Notification n = notifications.findById(id).orElseThrow(() -> new ApiException(404, "Không tìm thấy thông báo."));
        if (!user.getUid().equals(n.getUserId())) throw new ApiException(404, "Không tìm thấy thông báo.");
        if (n.getReadAt() == null) n.setReadAt(Instant.now());
        return n;
    }
}
