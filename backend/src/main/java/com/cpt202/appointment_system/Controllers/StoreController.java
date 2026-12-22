package com.cpt202.appointment_system.Controllers;

import java.time.LocalDate;
import javax.servlet.http.HttpSession;
import org.springframework.web.bind.annotation.*;
import com.cpt202.appointment_system.Common.Result;
import com.cpt202.appointment_system.Services.*;
import com.cpt202.appointment_system.intercepter.AuthenticationInterceptor.ManagerOnly;

@RestController
public class StoreController {
    private final StoreService stores;
    private final SessionService sessions;
    public StoreController(StoreService stores, SessionService sessions) {
        this.stores=stores; this.sessions=sessions;
    }

    @GetMapping("/api/store")
    public Result<?> get(HttpSession session) {
        sessions.user(session); return Result.success(stores.get(),"OK");
    }

    @ManagerOnly @PutMapping("/maintain/api/store")
    public Result<?> update(@RequestBody StoreService.Info info) {
        return Result.success(stores.update(info),"OK");
    }

    @ManagerOnly @PutMapping("/maintain/api/store/hours")
    public Result<?> hours(@RequestBody StoreService.Hours input) {
        return Result.success(stores.hours(input),"OK");
    }

    @ManagerOnly @PutMapping("/maintain/api/store/closures")
    public Result<?> closure(@RequestBody StoreService.Closure input) {
        return Result.success(stores.closure(input),"OK");
    }

    @ManagerOnly @DeleteMapping("/maintain/api/store/closures/{date}")
    public Result<?> remove(@PathVariable("date") @org.springframework.format.annotation.DateTimeFormat(iso=org.springframework.format.annotation.DateTimeFormat.ISO.DATE) LocalDate date,
                            @RequestParam("version") long version) {
        return Result.success(stores.remove(date, version),"OK");
    }
}
