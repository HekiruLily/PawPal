package com.cpt202.appointment_system.Services;

import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.cpt202.appointment_system.Common.*;
import com.cpt202.appointment_system.Models.*;
import com.cpt202.appointment_system.Repositories.AppointmentRepo;

@Service
@Transactional(readOnly = true)
public class ReportService {
    private final AppointmentRepo appointments;
    public ReportService(AppointmentRepo appointments) { this.appointments = appointments; }
    @org.springframework.beans.factory.annotation.Autowired private com.cpt202.appointment_system.Repositories.UserRepo users;
    public Map<String, Object> dashboard(String period, boolean summary) {
        Map<String, Object> result = report(period, null, null, summary);
        result.put("customerCount", users.countByType(0));
        result.put("pendingAppointments", appointments.countCurrent("pending", Timestamp.from(Instant.now())));
        return result;
    }
    public List<Appointment> rows(String period, LocalDate from, LocalDate to) {
        return rows(resolveWindow(period, from, to, Instant.now()));
    }

    private record ReportWindow(Timestamp start, Timestamp end) {}

    private static ReportWindow resolveWindow(String period, LocalDate from, LocalDate to, Instant now) {
        if (from == null && to == null) {
            if ("all".equals(period)) return new ReportWindow(null, null);
            ApiException.require("7".equals(period) || "30".equals(period), "Kỳ báo cáo là 7, 30 hoặc all.");
            to = now.atZone(ApiViews.ZONE).toLocalDate();
            from = to.minusDays(Integer.parseInt(period) - 1L);
        }
        ApiException.require(from != null && to != null && !from.isAfter(to), "Khoảng ngày không hợp lệ.");
        return new ReportWindow(
                Timestamp.from(from.atStartOfDay(ApiViews.ZONE).toInstant()),
                Timestamp.from(to.plusDays(1).atStartOfDay(ApiViews.ZONE).toInstant()));
    }

    private List<Appointment> rows(ReportWindow window) {
        List<Appointment> rows = window.start() == null ? appointments.findAll()
                : appointments.findByStartTimeGreaterThanEqualAndStartTimeLessThan(window.start(), window.end());
        return rows.stream().sorted(Comparator.comparing(Appointment::getStartTime).thenComparing(Appointment::getAid))
                .collect(Collectors.toList());
    }
    public Map<String, Object> report(String period, LocalDate from, LocalDate to) { return report(period, from, to, false); }
    public Map<String, Object> report(String period, LocalDate from, LocalDate to, boolean summary) {
        Instant instant = Instant.now();
        ReportWindow window = resolveWindow(period, from, to, instant);
        Timestamp start = window.start(), end = window.end(), now = Timestamp.from(instant);
        Map<String, Long> counts = new LinkedHashMap<>();
        for (String status : List.of("pending", "confirmed", "completed", "cancelled", "rejected", "expired")) counts.put(status, 0L);
        Map<LocalDate, Map<String, Object>> daily = new TreeMap<>(); long revenue = 0, total = 0;
        for (Object[] row : appointments.reportDaily(start, end, now)) {
            LocalDate date = row[0] instanceof java.sql.Date ? ((java.sql.Date)row[0]).toLocalDate() : LocalDate.parse(row[0].toString());
            String status = row[1].toString(); long count = ((Number)row[2]).longValue(), amount = ((Number)row[3]).longValue();
            counts.merge(status, count, Long::sum); total += count;
            boolean counted = !Set.of("cancelled", "rejected", "expired").contains(status);
            Map<String,Object> day = daily.computeIfAbsent(date, d -> new LinkedHashMap<>(Map.of("date", d, "appointments", 0L, "revenue", 0L)));
            if (counted) day.put("appointments", (Long)day.get("appointments") + count);
            if ("completed".equals(status)) { revenue += amount; day.put("revenue", (Long)day.get("revenue") + amount); }
        }
        Map<String, Long> services = new LinkedHashMap<>();
        for (Object[] row : appointments.reportServiceCounts(start, end, now)) services.put((String)row[0], ((Number)row[1]).longValue());
        Map<String,Object> out = new LinkedHashMap<>(); out.put("totalAppointments", total); out.put("revenue", revenue);
        out.put("statusCounts", counts); out.put("serviceCounts", services); out.put("daily", daily.values());
        out.put("uniqueCustomerCount", appointments.reportUniqueCustomerCount(start, end, now));
        if (!summary) out.put("appointments", rows(window).stream().map(ApiViews::appointment).collect(Collectors.toList()));
        return out;
    }
    public String csv(String period, LocalDate from, LocalDate to) {
        List<String> lines = new ArrayList<>(); lines.add("Mã lịch,Ngày,Giờ,Khách hàng,Thú cưng,Dịch vụ,Nhân viên,Tổng (VND),Trạng thái");
        for (Appointment a : rows(period, from, to)) {
            ZonedDateTime time = a.getStartTime().toInstant().atZone(ApiViews.ZONE);
            List<Object> cells = Arrays.asList(a.getReference() == null ? "PP-" + a.getAid() : a.getReference(), time.toLocalDate(), time.toLocalTime(),
                    a.getUser().getName() == null ? a.getUser().getUsername() : a.getUser().getName(), a.getPetName() == null ? a.getPet().getName() : a.getPetName(),
                    ApiViews.serviceNames(a), a.getGroomer().getName(), a.getTotalprice() == null ? 0 : a.getTotalprice().longValue(), AppointmentStatus.current(a));
            lines.add(cells.stream().map(ReportService::cell).collect(Collectors.joining(",")));
        }
        return "\uFEFF" + String.join("\r\n", lines);
    }
    private static String cell(Object value) {
        String s = Objects.toString(value, "");
        if (s.stripLeading().matches("(?s)^[=+@-].*")) s = "'" + s;
        return "\"" + s.replace("\"", "\"\"") + "\"";
    }
}
