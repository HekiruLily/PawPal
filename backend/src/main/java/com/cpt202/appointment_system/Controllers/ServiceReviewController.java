package com.cpt202.appointment_system.Controllers;

import javax.servlet.http.HttpSession;
import org.springframework.web.bind.annotation.*;
import com.cpt202.appointment_system.Common.Result;
import com.cpt202.appointment_system.Services.*;
import com.cpt202.appointment_system.intercepter.AuthenticationInterceptor.ManagerOnly;

@RestController
public class ServiceReviewController {
    private final ServiceReviewService reviews;
    private final SessionService sessions;
    private final BookingService booking;
    public ServiceReviewController(ServiceReviewService reviews, SessionService sessions, BookingService booking) {
        this.reviews=reviews; this.sessions=sessions; this.booking=booking;
    }
    @GetMapping("/api/appointments/{aid}/review")
    public Result<?> get(@PathVariable("aid") Integer aid, HttpSession session) {
        booking.detail(sessions.user(session),aid);
        return Result.success(reviews.find(aid),"OK");
    }
    @PostMapping("/api/appointments/{aid}/review")
    public Result<?> post(@PathVariable("aid") Integer aid, @RequestBody ServiceReviewService.Input input,HttpSession session) {
        return Result.success(reviews.create(sessions.customer(session),aid,input),"OK");
    }
    @ManagerOnly @GetMapping("/maintain/api/feedback")
    public Result<?> pending(@RequestParam(name="page", defaultValue="0") int page,
                             @RequestParam(name="paged", defaultValue="false") boolean paged) {
        var pending = reviews.pending(page);
        return Result.success(paged ? pending : pending.items(), "OK");
    }
    @ManagerOnly @PutMapping("/maintain/api/feedback/{aid}/reply")
    public Result<?> reply(@PathVariable("aid") Integer aid,@RequestBody ServiceReviewService.Response input,HttpSession session) {
        return Result.success(reviews.reply(sessions.manager(session),aid,input),"OK");
    }
}
