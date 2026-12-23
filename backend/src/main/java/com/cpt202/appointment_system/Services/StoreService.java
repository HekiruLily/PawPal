package com.cpt202.appointment_system.Services;

import java.time.*;
import java.util.*;
import java.sql.Timestamp;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import com.cpt202.appointment_system.Models.*;
import com.cpt202.appointment_system.Repositories.*;
import com.cpt202.appointment_system.Common.*;
import static com.cpt202.appointment_system.Common.ApiException.require;

@Service
public class StoreService {
    private final StoreRepo stores;
    private final AppointmentRepo appointments;
    public StoreService(StoreRepo stores, AppointmentRepo appointments) {
        this.stores = stores;
        this.appointments = appointments;
    }

    // settings fetches both maps in one statement. Join any caller transaction.
    public Store get() {
        Store s = stores.settings();
        if (s == null) throw new ApiException(503, "Chưa khởi tạo thông tin cửa hàng.");
        return s;
    }

    public record Window(int start, int end) {
        public boolean accepts(int minute, int duration) {
            return minute >= start && duration > 0 && minute + duration <= end;
        }
    }
    private static int minutes(String value) { return LocalTime.parse(value).toSecondOfDay()/60; }

    public static Window window(Store store, LocalDate date) {
        return store.isActive() ? configuredWindow(store,date) : new Window(0,0);
    }

    private static Window configuredWindow(Store store, LocalDate date) {
        String range = store.getHours().get(date.getDayOfWeek().getValue());
        return dailyWindow(range, store.getClosures().containsKey(date));
    }

    static Window dailyWindow(String range, boolean closed) {
        if (range == null || closed) return new Window(0,0);
        return new Window(minutes(range.substring(0,5)), minutes(range.substring(6)));
    }

    // A pause applies to new bookings and rescheduling, not to existing appointments.
    static boolean fitsSchedule(Store store, Appointment a) {
        return fitsSchedule(store, a.getStartTime(), a.getFinishTime());
    }

    private static boolean fitsSchedule(Store store, Timestamp from, Timestamp to) {
        if (from == null || to == null) return false;
        ZonedDateTime start = from.toInstant().atZone(ApiViews.ZONE);
        Instant end = to.toInstant();
        Window window = configuredWindow(store, start.toLocalDate());
        Instant midnight = start.toLocalDate().atStartOfDay(ApiViews.ZONE).toInstant();
        return end.isAfter(start.toInstant())
                && !start.toInstant().isBefore(midnight.plusSeconds(window.start() * 60L))
                && !end.isAfter(midnight.plusSeconds(window.end() * 60L));
    }

    // The shared lock lasts until the booking commits, including when several servers are running.
    @Transactional(propagation = Propagation.MANDATORY)
    public Store lockForBooking() {
        Store store = stores.forBooking();
        if (store == null) throw new ApiException(503, "Chưa khởi tạo thông tin cửa hàng.");
        return store;
    }

    public static String text(String value, int max, boolean required) {
        String v = value == null ? "" : value.strip();
        require((!required || !v.isBlank()) && v.length() <= max, "Nội dung trống hoặc quá dài.");
        return v;
    }

    public static String image(String value) {
        String url = text(value,1024,false);
        require(url.isEmpty() || url.matches("https://res\\.cloudinary\\.com/uowipkpx/image/upload/[A-Za-z0-9_.,%/-]+")
                && !url.contains(".."), "Ảnh không thuộc Cloudinary của PawPal.");
        return url;
    }

    public record Info(long version, String name, String address, String phone, String email,
            String description, String imageUrl, Boolean active) {}
    public record Hours(long version, Map<Integer,String> hours) {}
    public record Closure(long version, LocalDate date, LocalDate originalDate, String reason) {}

    private Store edit(long version) {
        Store s = stores.forUpdate();
        if (s == null || s.getVersion()!=version) throw new ApiException(409,"Thông tin đã thay đổi. Hãy tải lại.");
        return s;
    }

    @Transactional
    public Store update(Info info) {
        Store s = edit(info.version());
        String phone = text(info.phone(),20,false), email = text(info.email(),120,false);
        require(phone.isEmpty() || phone.matches("\\+?[0-9]{7,15}"), "Số điện thoại chưa hợp lệ.");
        require(email.isEmpty() || email.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+"), "Email chưa hợp lệ.");
        require(info.active()!=null, "Thiếu trạng thái nhận lịch.");
        s.setActive(info.active()); s.setName(text(info.name(),80,true));
        s.setPhone(phone); s.setEmail(email); s.setAddress(text(info.address(),200,true));
        s.setDescription(text(info.description(),1000,false)); s.setImageUrl(image(info.imageUrl()));
        return saved(s);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Store hours(Hours input) {
        Map<Integer,String> hours = input.hours();
        require(hours!=null && hours.size()<=7,"Lịch tuần không hợp lệ.");
        hours.forEach((day,range)->{
            require(day!=null && day>=1 && day<=7 && range!=null
                    && range.matches("([01]\\d|2[0-3]):(00|30)-([01]\\d|2[0-3]):(00|30)")
                    && range.substring(0,5).compareTo(range.substring(6))<0, "Giờ mở và đóng phải theo bước 30 phút và cùng ngày.");
        });
        Store s = edit(input.version());
        if (!s.getHours().equals(hours)) {
            s.getHours().clear(); s.getHours().putAll(hours);
            checkSchedule(s, null);
        }
        return saved(s);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Store closure(Closure input) {
        LocalDate date = input.date(), original = input.originalDate();
        require(date != null && !date.isBefore(LocalDate.now(ApiViews.ZONE)), "Ngày nghỉ phải từ hôm nay.");
        Store s = edit(input.version());
        if (original != null) require(s.getClosures().remove(original)!=null, "Không tìm thấy ngày nghỉ.");
        require(!s.getClosures().containsKey(date),"Ngày nghỉ đã tồn tại.");
        s.getClosures().put(date,text(input.reason(),160,true));
        checkSchedule(s,date);
        return saved(s);
    }

    @Transactional
    public Store remove(LocalDate date,long version) {
        Store s=edit(version);
        require(s.getClosures().remove(date)!=null,"Không tìm thấy ngày nghỉ.");
        return saved(s);
    }

    private void checkSchedule(Store store, LocalDate only) {
        // Validate hours independently of the temporary pause on new bookings.
        Timestamp from = only == null ? null : Timestamp.from(only.atStartOfDay(ApiViews.ZONE).toInstant());
        Timestamp to = only == null ? null : Timestamp.from(only.plusDays(1).atStartOfDay(ApiViews.ZONE).toInstant());
        List<String> conflicts = appointments.upcomingForStore(Timestamp.from(Instant.now()), from, to).stream()
            .filter(a -> !fitsSchedule(store, a.getStartTime(), a.getFinishTime()))
            .map(a -> a.getReference()==null ? "PP-"+a.getAid() : a.getReference()).limit(5).collect(Collectors.toList());
        if (!conflicts.isEmpty()) throw new ApiException(409,"Cần xử lý lịch trước khi lưu: "+String.join(", ",conflicts));
    }

    private Store saved(Store s) {
        stores.flush();
        s.getClosures().size(); s.getHours().size();
        return s;
    }
}
