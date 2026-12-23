package com.cpt202.appointment_system.intercepter;

import javax.servlet.http.*;
import java.util.*;
import java.lang.annotation.*;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerMapping;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;
import com.cpt202.appointment_system.Common.ApiException;
import com.cpt202.appointment_system.Services.SessionService;

@Component
public class AuthenticationInterceptor implements HandlerInterceptor {
    @Retention(RetentionPolicy.RUNTIME)
    @Target({ElementType.TYPE, ElementType.METHOD})
    public @interface ManagerOnly {}

    @Value("${pawpal.rate.ip:300}") private int ipLimit = 300;
    @Value("${pawpal.rate.account:180}") private int accountLimit = 180;
    @Value("${pawpal.rate.auth:20}") private int authLimit = 20;
    private final Map<String, Integer> requests = new HashMap<>();
    private long windowStart = System.nanoTime();
    private synchronized void limit(String key, int max, HttpServletResponse response) {
        long now = System.nanoTime();
        long seconds = java.util.concurrent.TimeUnit.NANOSECONDS.toSeconds(now - windowStart);
        if (seconds >= 60) {
            requests.clear();
            windowStart = now;
            seconds = 0;
        }
        int used = requests.getOrDefault(key, 0);
        if (used >= max || (used == 0 && requests.size() >= 20000)) {
            response.setHeader("Retry-After", Long.toString(60 - seconds));
            throw new ApiException(429, "Quá nhiều yêu cầu. Vui lòng thử lại sau.");
        }
        requests.put(key, used + 1);
    }

    private final SessionService sessions;
    @org.springframework.beans.factory.annotation.Autowired
    private com.cpt202.appointment_system.Services.FirebaseBridgeService firebase;
    private final Set<String> allowed;
    public AuthenticationInterceptor(SessionService sessions, @Value("${pawpal.allowed-origins:http://localhost:8081}") String origins) {
        this.sessions = sessions; allowed = new HashSet<>(Arrays.asList(origins.split(",")));
    }
    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws Exception {
        // Use Spring's resolved route, including when a request contains matrix parameters.
        Object matched = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
        String path = handler instanceof HandlerMethod && matched != null
                ? matched.toString() : request.getRequestURI();
        if ("OPTIONS".equals(request.getMethod())) return true;
        if (!Set.of("GET", "HEAD").contains(request.getMethod())) {
            String origin = request.getHeader("Origin");
            String same = request.getScheme() + "://" + request.getServerName() + ((request.getServerPort() == 80 || request.getServerPort() == 443) ? "" : ":" + request.getServerPort());
            if ((origin != null && !origin.equals(same) && !allowed.contains(origin)) || "cross-site".equals(request.getHeader("Sec-Fetch-Site")))
                throw new ApiException(403, "Nguồn yêu cầu không được phép.");
        }
        boolean publicPath = path.equals("/error") || path.startsWith("/assets/") || path.startsWith("/uploads/")
            || path.equals("/appointment-system") || path.equals("/appointment-system/")
            || Set.of("/appointment-system/login", "/appointment-system/reg", "/appointment-system/logout", "/appointment-system/check-unique", "/appointment-system/check-uniqueem",
                "/appointment-system/reset-password-form", "/appointment-system/sendForgotPasswordCode", "/appointment-system/change-password",
                "/appointment-system/api/auth/login", "/appointment-system/api/auth/register", "/appointment-system/api/auth/reset-code", "/appointment-system/api/auth/reset-password", "/appointment-system/api/auth/logout").contains(path);
        if (handler instanceof HandlerMethod method && !path.equals("/error")) {
            String ip = request.getRemoteAddr();
            limit("ip:" + ip, ipLimit, response);
            if (publicPath && method.getBeanType() == com.cpt202.appointment_system.Controllers.LoginController.class
                    && !path.endsWith("/logout") && !path.endsWith("/reset-password-form"))
                limit("auth:" + ip, authLimit, response);
        }
        if (publicPath) return true;
        String authorization = request.getHeader("Authorization");
        if (authorization != null) {
            if (!authorization.startsWith("Bearer ")) throw new ApiException(401, "Token không hợp lệ.");
            com.cpt202.appointment_system.Models.User trusted;
            try { trusted = firebase.authenticate(authorization.substring(7)); }
            catch (org.springframework.dao.DataIntegrityViolationException race) {
                // Parallel first requests may both attempt the same unique UID link.
                trusted = firebase.authenticate(authorization.substring(7));
            }
            request.setAttribute(com.cpt202.appointment_system.Services.FirebaseBridgeService.REQUEST_USER, trusted);
        }
        try {
            boolean manager = handler instanceof HandlerMethod method
                    && (method.hasMethodAnnotation(ManagerOnly.class) || method.getBeanType().isAnnotationPresent(ManagerOnly.class));
            HttpSession session = request.getSession(false);
            com.cpt202.appointment_system.Models.User account;
            if (manager) account = sessions.manager(session);
            else if ((path.startsWith("/customer/") && !path.equals("/customer/api/uploads"))
                    || (path.startsWith("/Appointment/") && !path.equals("/Appointment/appointmentList/view")))
                account = sessions.customer(session);
            else account = sessions.user(session);
            limit("uid:" + account.getUid(), accountLimit, response);
        } catch (ApiException e) {
            if (path.contains("/api/") || path.endsWith(".csv")) throw e;
            if (e.getStatus() == 401) { response.sendRedirect("/appointment-system"); return false; }
            throw e;
        }
        return true;
    }
}
