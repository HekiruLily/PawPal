package com.cpt202.appointment_system.Services;

import java.time.Instant;
import java.util.*;
import org.slf4j.*;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.cpt202.appointment_system.Common.AppointmentStatus;
import com.cpt202.appointment_system.Models.*;
import com.cpt202.appointment_system.Repositories.*;

/** Conservative distributed lock: lock Firebase before reading a pet; unlock only after SQL commit. */
@Service
public class FirebaseBookingService {
    private static final Logger log = LoggerFactory.getLogger(FirebaseBookingService.class);
    private final FirebaseService firebase;
    private final AppointmentRepo appointments;
    @org.springframework.beans.factory.annotation.Value("${pawpal.firebase.reconcile-interval:300000}")
    private long intervalMs = 300000;
    private final TransactionTemplate reconciliation;
    @org.springframework.beans.factory.annotation.Value("${pawpal.firebase.enabled:false}") private boolean enabled;
    @org.springframework.beans.factory.annotation.Value("${pawpal.firebase.booking-scope:legacy}") private String bookingScope = "legacy";
    private final org.springframework.core.task.TaskExecutor tasks;
    public FirebaseBookingService(@org.springframework.beans.factory.annotation.Qualifier("applicationTaskExecutor")
            org.springframework.core.task.TaskExecutor tasks,FirebaseService firebase, AppointmentRepo appointments,
            org.springframework.transaction.PlatformTransactionManager transactions) {
        this.tasks = tasks;
        this.firebase = firebase; this.appointments = appointments;
        reconciliation = new TransactionTemplate(transactions);
        reconciliation.setTimeout(15);
        reconciliation.setReadOnly(true);
    }
    public String reserve(User user, BookingForm form) {
        if (user.getFirebaseUid() == null) return null;
        String path = "petBookings/" + FirebaseService.key(user.getFirebaseUid()) + "/" + FirebaseService.key(form.getFirebasePetId())
                + "/" + lockPrefix() + UUID.randomUUID().toString().replace("-", "");
        try { firebase.write(path, Map.of("createdAt", Instant.now().toEpochMilli())); }
        catch (RuntimeException e) { removeSafely(path); throw e; }
        return path;
    }
    public <T> T reserved(User user, BookingForm form, java.util.function.Function<String, T> work) {
        String path = reserve(user, form);
        try { return work.apply(path); }
        catch (org.springframework.dao.ConcurrencyFailureException | org.springframework.dao.DataIntegrityViolationException rolledBack) {
            // TransactionTemplate has rolled back lock/version conflicts before returning here.
            if (path != null) removeSafely(path);
            throw rolledBack;
        }
        catch (org.springframework.transaction.TransactionException | org.springframework.dao.DataAccessException uncertain) {
            // The database may have committed before the connection failed.
            // Keep the guard until reconciliation can check the durable state.
            throw uncertain;
        }
        catch (RuntimeException | Error e) { if (path != null) removeSafely(path); throw e; }
    }
    public void releaseAfterCommit(String path) {
        if (path == null) return;
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override public void afterCommit() { removeSafely(path); }
        });
    }
    // Only a superseded guard for the SAME pet may be cleaned up off the response path.
    // The replacement already exists in RTDB and becomes authoritative at SQL commit.
    public void releaseReplacedGuard(String previous, String replacement) {
        if (previous == null) return;
        if (previous.equals(replacement)) return;
        if (replacement == null || !previous.substring(0, previous.lastIndexOf('/') + 1)
                .equals(replacement.substring(0, replacement.lastIndexOf('/') + 1))) {
            releaseAfterCommit(previous);
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override public void afterCommit() {
                try { tasks.execute(() -> removeSafely(previous)); }
                catch (java.util.concurrent.RejectedExecutionException full) { removeSafely(previous); }
            }
        });
    }
    private void removeSafely(String path) {
        if (!path.matches("petBookings/[A-Za-z0-9_-]{1,128}/[A-Za-z0-9_-]{1,128}/[A-Za-z0-9_-]+")
                || !ownsReservation(path.substring(path.lastIndexOf('/') + 1))) return;
        try { firebase.remove(path); }
        catch (RuntimeException e) { log.warn("Firebase booking guard cleanup deferred; scheduled reconciliation will retry."); }
    }
    private String lockPrefix() {
        if ("legacy".equals(bookingScope)) return "spring_";
        if (bookingScope == null || !bookingScope.matches("[A-Za-z0-9-]{1,64}"))
            throw new com.cpt202.appointment_system.Common.ApiException(503, "Cấu hình booking scope của backend không hợp lệ.");
        return "spring_" + bookingScope + "_";
    }
    private boolean ownsReservation(String key) {
        String prefix = lockPrefix();
        return key.startsWith(prefix) && (!"legacy".equals(bookingScope) || !key.substring(prefix.length()).contains("_"));
    }
    /** SQL and RTDB cannot share a transaction. Retry terminal guards and recover abandoned reservations. */
    @Scheduled(fixedDelayString = "${pawpal.firebase.reconcile-interval:300000}", initialDelayString = "${pawpal.firebase.reconcile-initial-delay:60000}")
    public void scheduledReconciliation() {
        if (!enabled) return;
        try {
            if (firebase.claimReconciliation(bookingScope, intervalMs)) reconcile();
        } catch (RuntimeException e) {
            log.warn("Cannot acquire Firebase booking reconciliation lease; retrying next interval.");
        }
    }
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    public void reconcile() {
        if (!enabled) return;
        try {
            // Never hold a SQL connection during network calls to Firebase.
            JsonNode root = firebase.read("petBookings");
            Map<String, Long> candidates = new LinkedHashMap<>();
            root.fields().forEachRemaining(owner -> owner.getValue().fields().forEachRemaining(pet -> pet.getValue().fields().forEachRemaining(lock -> {
                String path = "petBookings/" + owner.getKey() + "/" + pet.getKey() + "/" + lock.getKey();
                if (ownsReservation(lock.getKey())) candidates.put(path, lock.getValue().path("createdAt").asLong(Long.MAX_VALUE));
            })));
            if (candidates.isEmpty()) return;
            Set<String> removable = reconciliation.execute(tx -> {
                List<String> paths = new ArrayList<>(candidates.keySet());
                Map<String, Boolean> linked = new HashMap<>();
                long now = System.currentTimeMillis();
                // A guard is never reused. Only look up candidates, without blocking staff writes.
                for (int i = 0; i < paths.size(); i += 250) {
                    for (Object[] row : appointments.bookingGuards(paths.subList(i, Math.min(i + 250, paths.size())))) {
                        String state = AppointmentStatus.normalize((String) row[1]);
                        boolean open = "confirmed".equals(state) || "pending".equals(state)
                                && row[2] != null && ((java.sql.Timestamp) row[2]).getTime() > now;
                        linked.merge((String) row[0], open, (first, second) -> first || second);
                    }
                }
                Set<String> result = new HashSet<>();
                candidates.forEach((path, created) -> {
                    // Guards are UUIDs, created once and never reused. Fresh uncommitted creates
                    // remain protected. Their SQL write is bounded to 15s, well below this 10m grace.
                    if (Boolean.FALSE.equals(linked.get(path)) || !linked.containsKey(path) && created < now - 600000)
                        result.add(path);
                });
                return result;
            });
            removable.forEach(this::removeSafely);
        } catch (RuntimeException e) { log.warn("Firebase booking guard reconciliation unavailable; guards remain locked."); }
    }
}
