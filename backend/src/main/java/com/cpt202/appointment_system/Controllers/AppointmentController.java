package com.cpt202.appointment_system.Controllers;

import javax.servlet.http.HttpSession;
import java.time.LocalDate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.*;
import com.cpt202.appointment_system.Common.Result;

@RestController
@RequestMapping("/Appointment")
public class AppointmentController {
    @Autowired private com.cpt202.appointment_system.Services.BookingService booking;
    @Autowired private com.cpt202.appointment_system.Services.SessionService sessions;
    @PostMapping("/api/quote")
    public Result<?> quote(@RequestBody com.cpt202.appointment_system.Models.BookingForm form, HttpSession session) {
        return Result.success(booking.quote(sessions.customer(session), form), "OK");
    }
    @PostMapping("/api/slots")
    public Result<?> slots(@RequestParam @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate date,
            @RequestBody com.cpt202.appointment_system.Models.BookingForm form, HttpSession session) {
        return Result.success(booking.slots(sessions.customer(session), date, form), "OK");
    }
    @PostMapping("/api/availability")
    public Result<?> availability(@RequestParam @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate date,
            @RequestBody com.cpt202.appointment_system.Models.BookingForm form, HttpSession session) {
        return Result.success(booking.availability(sessions.customer(session), date, form), "OK");
    }
    @PostMapping("/api/appointments")
    public Result<?> create(@RequestBody com.cpt202.appointment_system.Models.BookingForm form, HttpSession session) {
        return Result.success(booking.create(sessions.customer(session), form), "Đã gửi yêu cầu.");
    }
    @GetMapping("/api/home")
    public Result<?> home(javax.servlet.http.HttpServletRequest request) {
        return Result.success(booking.home(sessions.customer(request.getSession(false))), "OK");
    }
    @GetMapping("/api/appointments")
    public Result<?> list(@RequestParam(required = false) String status, @RequestParam(required = false) String q,
            @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer size,
            @RequestParam(defaultValue = "all") String view,
            @RequestParam(required = false) @DateTimeFormat(pattern = "uuuu-MM-dd") LocalDate date, HttpSession session) {
        var customer = sessions.customer(session);
        if ("upcoming".equals(view) && Integer.valueOf(0).equals(page) && Integer.valueOf(1).equals(size)
                && status == null && q == null && date == null)
            return Result.success(booking.nextForCustomer(customer), "OK");
        return Result.success(booking.list(customer, false, status, q, page, size, view, date), "OK");
    }
    @GetMapping("/api/appointments/{aid}")
    public Result<?> detail(@org.springframework.web.bind.annotation.PathVariable Integer aid, HttpSession session) {
        return Result.success(booking.detail(sessions.customer(session), aid), "OK");
    }
    @org.springframework.web.bind.annotation.PutMapping("/api/appointments/{aid}")
    public Result<?> edit(@org.springframework.web.bind.annotation.PathVariable Integer aid, @RequestBody com.cpt202.appointment_system.Models.BookingForm form, HttpSession session) {
        return Result.success(booking.edit(sessions.customer(session), aid, form), "OK");
    }
    @PostMapping("/api/appointments/{aid}/cancel")
    public Result<?> cancel(@org.springframework.web.bind.annotation.PathVariable Integer aid, @RequestParam Long version, HttpSession session) {
        return Result.success(booking.cancel(sessions.customer(session), aid, version), "OK");
    }


}
