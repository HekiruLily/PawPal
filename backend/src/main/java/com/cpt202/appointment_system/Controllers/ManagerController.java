package com.cpt202.appointment_system.Controllers;

import com.cpt202.appointment_system.intercepter.AuthenticationInterceptor.ManagerOnly;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;
import com.cpt202.appointment_system.Common.Result;
import com.cpt202.appointment_system.Common.AppointmentStatus;
import com.cpt202.appointment_system.Models.*;
import com.cpt202.appointment_system.Services.UserService;

@RestController
@RequestMapping("/maintain")
@ManagerOnly
public class ManagerController {
    @Autowired private com.cpt202.appointment_system.Services.SessionService sessions;
    @Autowired private com.cpt202.appointment_system.Services.CatalogService catalog;
    @Autowired private com.cpt202.appointment_system.Services.BookingService booking;
    @Autowired private com.cpt202.appointment_system.Services.ReportService reports;
    @Autowired private UserService userService;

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
    public Result<?> appointments(@RequestParam(required=false) String status, @RequestParam(required=false) String q,
            @RequestParam(required=false) Integer page, @RequestParam(required=false) Integer size,
            @RequestParam(defaultValue="all") String view, javax.servlet.http.HttpSession session) {
        return Result.success(booking.list(sessions.manager(session), true, status, q, page, size, view), "OK");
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
    @GetMapping("/api/reports")
    public Result<?> report(@RequestParam(defaultValue="7") String period,
            @RequestParam(defaultValue="false") boolean summary,
            @RequestParam(required=false) @org.springframework.format.annotation.DateTimeFormat(iso=org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate from,
            @RequestParam(required=false) @org.springframework.format.annotation.DateTimeFormat(iso=org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate to,
            javax.servlet.http.HttpServletRequest request) {
        sessions.manager(request.getSession(false));
        return Result.success(summary ? reports.reportSummary(period, from, to) : reports.report(period, from, to), "OK");
    }
    @GetMapping(value="/api/reports.csv", produces="text/csv;charset=UTF-8")
    public org.springframework.http.ResponseEntity<String> csv(@RequestParam(defaultValue="7") String period,
            @RequestParam(required=false) @org.springframework.format.annotation.DateTimeFormat(iso=org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate from,
            @RequestParam(required=false) @org.springframework.format.annotation.DateTimeFormat(iso=org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate to,
            javax.servlet.http.HttpSession session) {
        sessions.manager(session); return org.springframework.http.ResponseEntity.ok().header("Content-Disposition", "attachment; filename=pawpal-report.csv").body(reports.csv(period, from, to));
    }
    @GetMapping("/api/dashboard")
    public Result<?> dashboard(@RequestParam(defaultValue="7") String period, @RequestParam(defaultValue="false") boolean summary, javax.servlet.http.HttpSession session) {
        sessions.manager(session); return Result.success(summary ? reports.dashboardSummary(period) : reports.dashboard(period, false), "OK");
    }
    @GetMapping("/api/users")
    public Result<?> users(@RequestParam(required=false) String q, javax.servlet.http.HttpSession session) {
        sessions.manager(session);
        java.util.List<User> all = q == null || q.isBlank() ? userService.listAllCustomers_M() : userService.searchCustomerByName_M(q);
        return Result.success(all.stream().filter(u -> Integer.valueOf(0).equals(u.getType())).map(com.cpt202.appointment_system.Common.ApiViews::user).collect(java.util.stream.Collectors.toList()), "OK");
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
