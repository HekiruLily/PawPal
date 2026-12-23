package com.cpt202.appointment_system.Controllers;

import javax.servlet.http.HttpSession;
import org.springframework.web.bind.annotation.*;
import com.cpt202.appointment_system.Common.Result;
import com.cpt202.appointment_system.Services.*;

@RestController
public class InvoiceController {
    private final InvoiceService invoices;
    private final SessionService sessions;
    public InvoiceController(InvoiceService invoices, SessionService sessions) {
        this.invoices=invoices; this.sessions=sessions;
    }
    @GetMapping("/api/appointments/{aid}/invoice")
    public Result<?> get(@PathVariable("aid") Integer aid, HttpSession session) {
        return Result.success(invoices.find(aid, sessions.user(session)), "OK");
    }
}
