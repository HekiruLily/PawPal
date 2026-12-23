package com.cpt202.appointment_system.Controllers;

import com.cpt202.appointment_system.intercepter.AuthenticationInterceptor.ManagerOnly;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.*;
import com.cpt202.appointment_system.Common.ApiException;
import com.cpt202.appointment_system.Common.Result;
import com.cpt202.appointment_system.Common.AppointmentStatus;
import com.cpt202.appointment_system.Models.*;
import com.cpt202.appointment_system.Services.ManagerCustomerService;
import com.cpt202.appointment_system.Services.ManagerPetService;
import com.fasterxml.jackson.databind.JsonNode;

@RestController
@RequestMapping("/maintain")
@ManagerOnly
public class ManagerController {
    @Autowired private com.cpt202.appointment_system.Services.SessionService sessions;
    @Autowired private com.cpt202.appointment_system.Services.CatalogService catalog;
    @Autowired private com.cpt202.appointment_system.Services.BookingService booking;
    @Autowired private com.cpt202.appointment_system.Services.ReportService reports;
    @Autowired private ManagerCustomerService customers;
    @Autowired private ManagerPetService managerPets;

    @GetMapping("/api/pets")
    public Result<?> pets(@RequestParam(required = false) String q, @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size, javax.servlet.http.HttpSession session) {
        sessions.manager(session);
        return Result.success(managerPets.list(q, page, size), "OK");
    }

    @GetMapping("/api/pets/{petKey}")
    public Result<?> pet(@PathVariable String petKey, javax.servlet.http.HttpSession session) {
        sessions.manager(session);
        return Result.success(managerPets.detail(petKey), "OK");
    }

    @PutMapping("/api/pets/{petKey}")
    public Result<?> updatePet(@PathVariable String petKey, @RequestBody JsonNode body,
            javax.servlet.http.HttpSession session) {
        sessions.manager(session);
        return Result.success(managerPets.update(petKey, ManagerPetForm.fromJson(body)), "Đã lưu hồ sơ thú cưng.");
    }

    @GetMapping("/api/services")
    public Result<?> services(@RequestParam(required=false) String q, javax.servlet.http.HttpSession session) {
        sessions.manager(session); return Result.success(catalog.services(true, q), "OK");
    }
    @PostMapping("/api/services")
    public Result<?> createService(@RequestBody ServiceTypeForm input, javax.servlet.http.HttpSession session) {
        sessions.manager(session); return Result.success(catalog.saveService(null, input.toServiceType()), "OK");
    }
    @PutMapping("/api/services/{sid}")
    public Result<?> editService(@org.springframework.web.bind.annotation.PathVariable Integer sid, @RequestBody ServiceTypeForm input, javax.servlet.http.HttpSession session) {
        sessions.manager(session); return Result.success(catalog.saveService(sid, input.toServiceType()), "OK");
    }
    @PostMapping("/api/services/{sid}/active")
    public Result<?> activeService(@org.springframework.web.bind.annotation.PathVariable Integer sid, @RequestParam boolean active, javax.servlet.http.HttpSession session) {
        sessions.manager(session); return Result.success(catalog.serviceActive(sid, active), "OK");
    }
    @PostMapping("/api/groomers")
    public Result<?> createGroomer(@RequestBody GroomerForm input, javax.servlet.http.HttpSession session) {
        sessions.manager(session); return Result.success(catalog.saveGroomer(null, input.toGroomer()), "OK");
    }
    @PutMapping("/api/groomers/{gid}")
    public Result<?> editGroomer(@org.springframework.web.bind.annotation.PathVariable Integer gid, @RequestBody GroomerForm input, javax.servlet.http.HttpSession session) {
        sessions.manager(session); return Result.success(catalog.saveGroomer(gid, input.toGroomer()), "OK");
    }
    @org.springframework.web.bind.annotation.DeleteMapping("/api/groomers/{gid}")
    public Result<?> removeGroomer(@org.springframework.web.bind.annotation.PathVariable Integer gid, javax.servlet.http.HttpSession session) {
        sessions.manager(session); catalog.deleteGroomer(gid); return Result.success();
    }
    @GetMapping("/api/appointments")
    public Result<?> appointments(@RequestParam(defaultValue="false") boolean includeTotal, @RequestParam(required=false) String status, @RequestParam(required=false) String q,
            @RequestParam(required=false) Integer page, @RequestParam(required=false) Integer size,
            @RequestParam(defaultValue="all") String view,
            @RequestParam(required=false) @DateTimeFormat(pattern="uuuu-MM-dd") LocalDate date,
            @RequestParam(required=false) Integer groomerId, javax.servlet.http.HttpSession session) {
        var manager = sessions.manager(session);
        if (includeTotal) return Result.success(booking.managerQueue(manager, status, q, page, size, view, date, groomerId), "OK");
        return Result.success(booking.list(manager, true, status, q, page, size, view, date, groomerId), "OK");
    }
    @GetMapping("/api/appointments/capabilities")
    public Result<?> appointmentCapabilities(javax.servlet.http.HttpSession session) {
        sessions.manager(session);
        return Result.success(Map.of("managerRescheduleEnabled", booking.managerRescheduleEnabled()), "OK");
    }
    @GetMapping("/api/appointments/{aid}")
    public Result<?> appointment(@org.springframework.web.bind.annotation.PathVariable Integer aid, javax.servlet.http.HttpSession session) {
        return Result.success(booking.detail(sessions.manager(session), aid), "OK");
    }
    // Reject duplicate submissions before acquiring a connection. SQL checks the version across servers.
    private final java.util.Set<Integer> confirming = java.util.concurrent.ConcurrentHashMap.newKeySet();

    @PostMapping("/api/appointments/{aid}/status")
    public Result<?> status(@org.springframework.web.bind.annotation.PathVariable Integer aid, @RequestBody AppointmentStatusForm input, javax.servlet.http.HttpSession session) {
        User manager = sessions.manager(session);
        boolean confirm = input.getStatus() != null && "confirmed".equals(AppointmentStatus.normalize(input.getStatus()));
        if (confirm && !confirming.add(aid))
            throw new com.cpt202.appointment_system.Common.ApiException(409, "Lịch đang được xác nhận. Vui lòng tải lại.");
        try {
            return Result.success(booking.transition(manager, aid, input.getStatus(), input.getGroomerId(), input.getVersion(), input.getPaymentMethod()), "OK");
        } finally {
            if (confirm) confirming.remove(aid);
        }
    }
    @PostMapping("/api/appointments/{aid}/assign")
    public Result<?> assign(@org.springframework.web.bind.annotation.PathVariable Integer aid, @RequestBody AppointmentStatusForm input, javax.servlet.http.HttpSession session) {
        Integer gid = input.getGroomerId(); com.cpt202.appointment_system.Common.ApiException.require(gid != null, "Chọn nhân viên.");
        return Result.success(booking.transition(sessions.manager(session), aid, null, gid, input.getVersion()), "OK");
    }
    @GetMapping("/api/appointments/{aid}/reschedule-slots")
    public Result<?> rescheduleSlots(@PathVariable Integer aid,
            @RequestParam @DateTimeFormat(pattern="uuuu-MM-dd") LocalDate date,
            @RequestParam Long version, javax.servlet.http.HttpSession session) {
        return Result.success(booking.rescheduleSlots(sessions.manager(session), aid, date, version), "OK");
    }
    @PostMapping("/api/appointments/{aid}/reschedule")
    public Result<?> reschedule(@PathVariable Integer aid, @RequestBody AppointmentRescheduleForm input,
            javax.servlet.http.HttpSession session) {
        return Result.success(booking.reschedule(sessions.manager(session), aid, input), "Đã dời lịch hẹn.");
    }
    @GetMapping("/api/reports")
    public Result<?> report(@RequestParam(defaultValue="7") String period,
            @RequestParam(defaultValue="false") boolean summary,
            @RequestParam(required=false) String from, @RequestParam(required=false) String to,
            javax.servlet.http.HttpServletRequest request) {
        sessions.manager(request.getSession(false));
        LocalDate start = reportDate(from), end = reportDate(to);
        return Result.success(summary ? reports.reportSummary(period, start, end) : reports.report(period, start, end), "OK");
    }
    @GetMapping(value="/api/reports.csv", produces="text/csv;charset=UTF-8")
    public org.springframework.http.ResponseEntity<String> csv(@RequestParam(defaultValue="7") String period,
            @RequestParam(required=false) String from, @RequestParam(required=false) String to,
            javax.servlet.http.HttpSession session) {
        sessions.manager(session);
        return org.springframework.http.ResponseEntity.ok().header("Content-Disposition", "attachment; filename=pawpal-report.csv")
                .body(reports.csv(period, reportDate(from), reportDate(to)));
    }

    private static LocalDate reportDate(String value) {
        if (value == null) return null;
        String message = "Ngày báo cáo phải có định dạng YYYY-MM-DD và là ngày hợp lệ.";
        ApiException.require(value.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}") && !value.startsWith("0000"), message);
        try {
            return LocalDate.parse(value);
        } catch (DateTimeParseException error) {
            throw new ApiException(400, message);
        }
    }
    @GetMapping("/api/dashboard")
    public Result<?> dashboard(@RequestParam(defaultValue="7") String period, @RequestParam(defaultValue="false") boolean summary, javax.servlet.http.HttpSession session) {
        sessions.manager(session);
        Map<String, Object> result = summary ? reports.dashboardSummary(period) : reports.dashboard(period, false);
        result.put("petCount", managerPets.countActivePets());
        return Result.success(result, "OK");
    }
    @GetMapping("/api/users")
    public Result<?> users(@RequestParam(required=false) String q, @RequestParam(defaultValue="false") boolean archived,
                           javax.servlet.http.HttpSession session) {
        sessions.manager(session);
        return Result.success(customers.list(q, archived), "OK");
    }

    @GetMapping("/api/users/{uid}")
    public Result<?> user(@PathVariable int uid, javax.servlet.http.HttpSession session) {
        sessions.manager(session);
        return Result.success(customers.detail(uid), "OK");
    }

    @GetMapping("/api/users/{uid}/pets")
    public Result<?> userPets(@PathVariable int uid, javax.servlet.http.HttpSession session) {
        sessions.manager(session);
        return Result.success(customers.pets(uid), "OK");
    }

    @GetMapping("/api/users/{uid}/appointments")
    public Result<?> userAppointments(@PathVariable int uid, @RequestParam(defaultValue="0") int page,
                                      @RequestParam(defaultValue="20") int size, javax.servlet.http.HttpSession session) {
        sessions.manager(session);
        return Result.success(customers.history(uid, page, size), "OK");
    }

    @PostMapping("/api/users")
    public Result<?> createUser(@RequestBody JsonNode body, javax.servlet.http.HttpSession session) {
        User manager = sessions.manager(session);
        return Result.success(customers.create(manager, ManagerCustomerForm.parse(body, true)), "Đã thêm khách hàng.");
    }

    @PutMapping("/api/users/{uid}")
    public Result<?> updateUser(@PathVariable int uid, @RequestBody JsonNode body, javax.servlet.http.HttpSession session) {
        sessions.manager(session);
        return Result.success(customers.update(uid, ManagerCustomerForm.parse(body, false)), "Đã lưu hồ sơ khách hàng.");
    }

    @DeleteMapping("/api/users/{uid}")
    public Result<?> archiveUser(@PathVariable int uid, javax.servlet.http.HttpSession session) {
        customers.archive(uid, sessions.manager(session));
        return Result.success();
    }


    @GetMapping("/api/groomers")
    public List<Map<String, Object>> listGroomersForMobile() {
        return catalog.groomers(true, null);
    }

    @PostMapping("/api/groomers/{gid}/accepting")
    public Map<String, Object> setGroomerAcceptingStatus(
            @org.springframework.web.bind.annotation.PathVariable Integer gid,
            @RequestParam("accepting") boolean accepting) {
        Groomer groomer = catalog.accepting(gid, accepting);
        return java.util.Map.of("gid", gid, "acceptingAppointments", groomer.getAcceptingAppointments());
    }

}
