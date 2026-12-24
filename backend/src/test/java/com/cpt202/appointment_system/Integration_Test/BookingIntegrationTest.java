package com.cpt202.appointment_system.Integration_Test;

import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.http.MediaType;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.cpt202.appointment_system.Common.*;
import com.cpt202.appointment_system.Models.*;
import com.cpt202.appointment_system.Repositories.*;
import com.cpt202.appointment_system.Services.*;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class BookingIntegrationTest {
    @Autowired BookingService booking;
    @Autowired com.cpt202.appointment_system.Config.LegacyDataMigration migration;
    @Autowired AppointmentExpiryService expiry;
    @Autowired CatalogService catalog;
    @Autowired ReportService reports;
    @Autowired LoginService login;
    @Autowired AppointmentRepo appointments;
    @Autowired GroomerRepo groomers;
    @Autowired ServiceTypeRepo services;
    @Autowired PetRepo pets;
    @Autowired UserRepo users;
    @Autowired NotificationRepo notifications;
    @Autowired PasswordResetRepo resets;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired javax.persistence.EntityManagerFactory entityManagerFactory;
    User customer, other, manager;
    Pet pet, otherPet;
    Groomer groomer;
    ServiceType bath, nails;
    @Autowired StoreService stores;
    @Autowired InvoiceRepo invoiceRepo;
    @Autowired InvoiceService invoiceService;
    @Autowired org.springframework.transaction.PlatformTransactionManager transactionManager;
    @Autowired ServiceReviewRepo reviewRepo;

    @Test void storeRejectsUnsafeImagesAndInvalidHours() {
        assertThrows(ApiException.class, () -> StoreService.image("https://example.org/p.jpg"));
        long version = stores.get().getVersion();
        for (String range : List.of("10:30-10:00", "10:00-10:00", "09:15-11:00", "08:00-24:00")) {
            assertThrows(ApiException.class, () -> stores.hours(new StoreService.Hours(version, Map.of(7,range))));
        }
        assertEquals(version,stores.get().getVersion());
        StoreService.Window window = new StoreService.Window(480, 600);
        assertTrue(window.accepts(480,120));
        assertFalse(window.accepts(480,121));
    }

    @Test void storeHoursAndClosureGuardBothSlotsAndWrites() throws Exception {
        BookingForm f=form(pet,bath);
        LocalDate date=f.getStartTime().toLocalDate();
        int day=date.getDayOfWeek().getValue();
        Store original=stores.get();
        Map<Integer,String> before=new TreeMap<>(original.getHours());
        try {
            mvc.perform(get("/api/store").session(session(customer))).andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.name").value("PawPal"));
            mvc.perform(put("/maintain/api/store/hours").session(session(customer))
                    .contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isForbidden());
            Store shortDay=stores.hours(new StoreService.Hours(original.getVersion(),Map.of(day,"10:00-11:00")));
            assertEquals(1,booking.slots(customer,date,f).size());
            assertTrue(booking.slots(customer,date.plusDays(1),f).isEmpty());
            assertThrows(ApiException.class,()->stores.hours(new StoreService.Hours(original.getVersion(),before)));
            Store closed=stores.closure(new StoreService.Closure(shortDay.getVersion(),date,null,"Nghỉ lễ"));
            assertTrue(booking.slots(customer,date,f).isEmpty());
            assertEquals(1, booking.slots(customer,date.plusWeeks(1),f).size());
            assertThrows(ApiException.class,()->booking.create(customer,f));
            Store opened=stores.remove(date,closed.getVersion());
            booking.create(customer,f);
            assertEquals(409,assertThrows(ApiException.class,()->stores.closure(
                new StoreService.Closure(opened.getVersion(),date,null,"Nghỉ"))).getStatus());
            assertEquals(409,assertThrows(ApiException.class,()->stores.hours(
                new StoreService.Hours(opened.getVersion(),Map.of(day,"10:00-10:30")))).getStatus());
        } finally {
            if(stores.get().getClosures().containsKey(date)) stores.remove(date,stores.get().getVersion());
            stores.hours(new StoreService.Hours(stores.get().getVersion(),before));
        }
    }

    @Test void confirmationChecksImportedSchedulesAndReassignment() {
        BookingForm f = form(pet,bath);
        LocalDate date = f.getStartTime().toLocalDate();
        Store initial = stores.get();
        Map<Integer,String> before = new TreeMap<>(initial.getHours());
        try {
            Store closed = stores.closure(new StoreService.Closure(initial.getVersion(),date,null,"Nghỉ"));
            // A pending record imported outside the application can predate these rules.
            Appointment a = row("pending",f.getStartTime().toInstant());
            assertEquals(409,assertThrows(ApiException.class, () ->
                    booking.transition(manager,a.getAid(),"accepted",null,a.getVersion())).getStatus());
            assertEquals(409,assertThrows(ApiException.class, () ->
                    booking.transition(manager,a.getAid(),null,groomer.getGid(),a.getVersion())).getStatus());
            assertEquals("pending",appointments.findById(a.getAid()).orElseThrow().getStatus());
            stores.remove(date,closed.getVersion());
            appointments.deleteAll();
            stores.hours(new StoreService.Hours(stores.get().getVersion(),Map.of(date.getDayOfWeek().getValue(),"10:00-10:30")));
            Appointment tooLong = row("pending",f.getStartTime().toInstant());
            assertEquals(409,assertThrows(ApiException.class, () ->
                    booking.transition(manager,tooLong.getAid(),"confirmed",null,tooLong.getVersion())).getStatus());
            assertEquals("pending",appointments.findById(tooLong.getAid()).orElseThrow().getStatus());
        } finally {
            if (stores.get().getClosures().containsKey(date)) stores.remove(date,stores.get().getVersion());
            stores.hours(new StoreService.Hours(stores.get().getVersion(),before));
        }
    }

    @Test void confirmationRechecksStaffQualificationAvailabilityAndConflicts() {
        Instant start=form(pet,bath).getStartTime().toInstant();
        Appointment a=row("pending",start);
        groomer.setAcceptingAppointments(false);
        groomers.saveAndFlush(groomer);
        assertEquals(409,assertThrows(ApiException.class,()->booking.transition(manager,a.getAid(),"confirmed",null,a.getVersion())).getStatus());
        groomer.setAcceptingAppointments(true);
        groomer.setVeterinary(true);
        groomers.saveAndFlush(groomer);
        assertEquals(409,assertThrows(ApiException.class,()->booking.transition(manager,a.getAid(),"confirmed",null,a.getVersion())).getStatus());
        groomer.setVeterinary(false);
        groomer.setTitle(" Bác sĩ thú y ");
        groomers.saveAndFlush(groomer);
        assertEquals(409,assertThrows(ApiException.class,()->booking.transition(manager,a.getAid(),"confirmed",null,a.getVersion())).getStatus());
        groomer.setTitle(null);
        groomers.saveAndFlush(groomer);
        Appointment collision=row("confirmed",start);
        collision.setPet(otherPet); collision.setUser(other);
        collision = appointments.saveAndFlush(collision);
        assertEquals(409,assertThrows(ApiException.class,()->booking.transition(manager,a.getAid(),"confirmed",null,a.getVersion())).getStatus());
        Groomer second=new Groomer();
        second.setName("Mai"); second.setGender("Nữ"); second.setRank(1); second.setAcceptingAppointments(true);
        groomers.saveAndFlush(second);
        collision.setGroomer(second); collision.setPet(pet); collision.setUser(customer);
        collision = appointments.saveAndFlush(collision);
        assertEquals(409,assertThrows(ApiException.class,()->booking.transition(manager,a.getAid(),"confirmed",null,a.getVersion())).getStatus());
        appointments.delete(collision);
        assertEquals("confirmed",booking.transition(manager,a.getAid(),"confirmed",null,a.getVersion()).get("status"));
    }

    @Autowired StoreRepo storeRepo;

    @Test void notificationPagesKeepTiesAndScopeTheCursorToTheOwner() throws Exception {
        Instant at = Instant.now().minusSeconds(60);
        for (User owner : List.of(customer, customer, other, customer)) {
            Notification n = new Notification();
            n.setUserId(owner.getUid()); n.setCreatedAt(at); n.setMessage("QA");
            notifications.saveAndFlush(n);
        }
        var rows = notifications.findAll(org.springframework.data.domain.Sort.by("id"));
        String path = "/customer/api/notifications";
        String cursor = rows.get(1).getId().toString();
        mvc.perform(get(path).session(session(customer)).param("limit", "2")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(2))
                .andExpect(jsonPath("$.data.items[0].id").value(rows.get(3).getId().intValue()))
                .andExpect(jsonPath("$.data.nextBefore").value(rows.get(1).getId().intValue()));
        Notification newer = new Notification();
        newer.setUserId(customer.getUid()); newer.setCreatedAt(Instant.now()); newer.setMessage("New");
        notifications.saveAndFlush(newer);
        mvc.perform(get(path).session(session(customer)).param("limit", "2").param("before", cursor))
                .andExpect(jsonPath("$.data.items.length()").value(1))
                .andExpect(jsonPath("$.data.items[0].id").value(rows.get(0).getId().intValue()))
                .andExpect(jsonPath("$.data.nextBefore").doesNotExist());
        mvc.perform(get(path).session(session(other)).param("before", cursor))
                .andExpect(jsonPath("$.data.items.length()").value(0));
        mvc.perform(get(path).session(session(customer))).andExpect(jsonPath("$.data.length()").value(4));
        mvc.perform(get(path).session(session(customer)).param("limit", "51")).andExpect(status().isBadRequest());
        mvc.perform(get(path).session(session(customer)).param("before", "0")).andExpect(status().isBadRequest());
    }

    @Test void staffListCountsOnlyUpcomingVisitsInOneRead() {
        Groomer paused = new Groomer();
        paused.setName("Mai"); paused.setGender("Nữ"); paused.setRank(1);
        paused.setAcceptingAppointments(false);
        groomers.saveAndFlush(paused);
        Instant now = Instant.now();
        row("pending", now.plusSeconds(3600));
        row("accepted", now.plusSeconds(7200));
        row("confirmed", now.plusSeconds(10800));
        row("cancelled", now.plusSeconds(14400));
        row("confirmed", now.minusSeconds(7200));
        var stats = entityManagerFactory.unwrap(org.hibernate.SessionFactory.class).getStatistics();
        stats.setStatisticsEnabled(true);
        stats.clear();
        try {
            var staff = catalog.groomers(true, null);
            assertEquals(1L, stats.getPrepareStatementCount());
            assertEquals(2, staff.size());
            assertEquals(3L, staff.get(0).get("upcomingAppointmentCount"));
            assertEquals(0L, staff.get(1).get("upcomingAppointmentCount"));
        } finally { stats.setStatisticsEnabled(false); }
        var visible = catalog.groomers(false, null);
        assertEquals(1, visible.size());
        assertFalse(visible.get(0).containsKey("upcomingAppointmentCount"));
    }

    @Test void sharedScheduleConfirmationPreservesAssignedStaffAndUsesOneScheduleStatement() {
        Groomer second = new Groomer();
        second.setName("Mai"); second.setGender("Nữ"); second.setRank(1);
        second.setAcceptingAppointments(true);
        groomers.saveAndFlush(second);
        Appointment pending = row("pending", form(pet, bath).getStartTime().toInstant());
        pending.setGroomer(second);
        pending = appointments.saveAndFlush(pending);
        var stats = entityManagerFactory.unwrap(org.hibernate.SessionFactory.class).getStatistics();
        stats.setStatisticsEnabled(true);
        stats.clear();
        try {
            var result = booking.transition(manager, pending.getAid(), "confirmed", null, pending.getVersion());
            assertEquals(second.getGid(), result.get("groomerId"));
            assertEquals("confirmed", result.get("status"));
            // Shared schedule, conflict lock, appointment details, update and notification.
            assertEquals(5L, stats.getPrepareStatementCount());
        } finally { stats.setStatisticsEnabled(false); }
    }

    @Test void pauseStillAllowsConfirmationOfAnExistingVisit() {
        BookingForm f = form(pet,bath);
        Appointment pending = row("pending",f.getStartTime().toInstant());
        var tx = new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        boolean active = stores.get().isActive();
        try {
            tx.executeWithoutResult(status -> storeRepo.forUpdate().setActive(false));
            assertTrue(booking.slots(customer,f.getStartTime().toLocalDate(),f).isEmpty());
            assertEquals("confirmed",booking.transition(manager,pending.getAid(),"confirmed",null,pending.getVersion()).get("status"));
        } finally {
            tx.executeWithoutResult(status -> storeRepo.forUpdate().setActive(active));
        }
    }

    @Test void hoursWriteBeforeConfirmation() throws Exception { raceStoreFirst(false); }
    @Test void closureWriteBeforeConfirmation() throws Exception { raceStoreFirst(true); }

    private void raceStoreFirst(boolean closure) throws Exception {
        BookingForm f = form(pet,bath);
        LocalDate date = f.getStartTime().toLocalDate();
        Appointment a = row("pending",f.getStartTime().toInstant());
        Store initial = stores.get();
        var tx = new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        ExecutorService pool = Executors.newSingleThreadExecutor();
        CountDownLatch started = new CountDownLatch(1);
        try {
            // Hold the same exclusive lock as an admin edit, then let confirmation contend for it.
            var confirmation = new java.util.concurrent.atomic.AtomicReference<Future<Map<String,Object>>>();
            ApiException failure = assertThrows(ApiException.class, () -> tx.executeWithoutResult(status -> {
                storeRepo.forUpdate();
                confirmation.set(pool.submit(() -> {
                    started.countDown();
                    return booking.transition(manager,a.getAid(),"confirmed",null,a.getVersion());
                }));
                try { assertTrue(started.await(3,TimeUnit.SECONDS)); }
                catch (InterruptedException e) { Thread.currentThread().interrupt(); throw new AssertionError(e); }
                assertThrows(TimeoutException.class, () -> confirmation.get().get(150,TimeUnit.MILLISECONDS));
                if (closure) stores.closure(new StoreService.Closure(initial.getVersion(),date,null,"Nghỉ"));
                else stores.hours(new StoreService.Hours(initial.getVersion(),Map.of(date.getDayOfWeek().getValue(),"11:00-18:00")));
            }));
            assertEquals(409,failure.getStatus());
            assertEquals("confirmed",confirmation.get().get(5,TimeUnit.SECONDS).get("status"));
            Store actual = stores.get();
            assertEquals(initial.getVersion(),actual.getVersion());
            assertEquals(initial.getClosures(),actual.getClosures());
            assertEquals(initial.getHours(),actual.getHours());
        } finally {
            pool.shutdownNow();
        }
    }

    @Test void confirmationAndHoursSerialize() throws Exception { raceConfirmation(false); }
    @Test void confirmationAndClosureSerialize() throws Exception { raceConfirmation(true); }

    private void raceConfirmation(boolean closure) throws Exception {
        BookingForm f=form(pet,bath);
        LocalDate date=f.getStartTime().toLocalDate();
        Appointment a=row("pending",f.getStartTime().toInstant());
        Store initial=stores.get();
        var tx=new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        ExecutorService pool=Executors.newFixedThreadPool(2);
        CountDownLatch held=new CountDownLatch(1), release=new CountDownLatch(1), writing=new CountDownLatch(1);
        try {
            Future<?> confirm=pool.submit(()->tx.executeWithoutResult(status->{
                booking.transition(manager,a.getAid(),"confirmed",null,a.getVersion());
                held.countDown();
                try { assertTrue(release.await(5,TimeUnit.SECONDS)); }
                catch (InterruptedException e) { Thread.currentThread().interrupt(); throw new AssertionError(e); }
            }));
            assertTrue(held.await(5,TimeUnit.SECONDS));
            Future<?> change=pool.submit(()->{
                writing.countDown();
                if (closure) return stores.closure(new StoreService.Closure(initial.getVersion(),date,null,"Nghỉ"));
                return stores.hours(new StoreService.Hours(initial.getVersion(),Map.of(date.getDayOfWeek().getValue(),"10:00-10:30")));
            });
            assertTrue(writing.await(3,TimeUnit.SECONDS));
            assertThrows(TimeoutException.class,()->change.get(150,TimeUnit.MILLISECONDS));
            release.countDown();
            confirm.get(5,TimeUnit.SECONDS);
            ExecutionException conflict=assertThrows(ExecutionException.class,()->change.get(5,TimeUnit.SECONDS));
            assertEquals(409,((ApiException)conflict.getCause()).getStatus());
            assertEquals("confirmed",appointments.findById(a.getAid()).orElseThrow().getStatus());
            assertEquals(initial.getHours(),stores.get().getHours());
            assertEquals(initial.getClosures(),stores.get().getClosures());
        } finally {
            release.countDown();
            pool.shutdownNow();
        }
    }

    @Test void missingGroomerOnDetachedLegacyAppointmentCannotIssueInvoice() {
        Appointment a = row("confirmed", Instant.now().minusSeconds(7200));
        // Simulate an inconsistent legacy object without disabling the database foreign key.
        a.setGroomer(null);
        var tx = new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        ApiException failure = assertThrows(ApiException.class, () ->
                tx.executeWithoutResult(status -> invoiceService.issue(a,manager,"cash")));
        assertEquals(409, failure.getStatus());
        assertFalse(invoiceRepo.existsById(a.getAid()));
        assertEquals("confirmed", appointments.findById(a.getAid()).orElseThrow().getStatus());
    }

    @Test void blankGroomerNameBlocksCompletionWithoutChangingTheBooking() {
        groomer.setName("  ");
        groomers.saveAndFlush(groomer);
        Appointment a = row("confirmed", Instant.now().minusSeconds(7200));
        assertEquals(409, assertThrows(ApiException.class, () ->
                booking.transition(manager,a.getAid(),"completed",null,a.getVersion(),"cash")).getStatus());
        assertFalse(invoiceRepo.existsById(a.getAid()));
        assertEquals("confirmed", appointments.findById(a.getAid()).orElseThrow().getStatus());
    }

    @Test void noReviewForLegacyCompletionWithoutInvoice() throws Exception {
        Appointment a = row("completed", Instant.now().minusSeconds(7200));
        String path = "/api/appointments/" + a.getAid();
        mvc.perform(get(path+"/invoice").session(session(customer))).andExpect(status().isOk())
            .andExpect(jsonPath("$.data.paid").value(false)).andExpect(jsonPath("$.data.canReview").value(false));
        mvc.perform(post(path+"/review").session(session(customer)).contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(Map.of("stars",4)))).andExpect(status().isBadRequest());
        assertFalse(reviewRepo.existsById(a.getAid()));
    }

    @Test void invoiceReadsOneStatementAndKeepsTransferOwnership() {
        Appointment a = row("confirmed", Instant.now().minusSeconds(7200));
        booking.transition(manager, a.getAid(), "completed", null, a.getVersion(), "transfer");
        var stats = entityManagerFactory.unwrap(org.hibernate.SessionFactory.class).getStatistics();
        stats.setStatisticsEnabled(true); stats.clear();
        try {
            var receipt = invoiceService.find(a.getAid(), customer);
            assertEquals(true, receipt.get("canReview"));
            assertEquals("transfer", ((Invoice)receipt.get("invoice")).getMethod());
            assertEquals(1L, stats.getPrepareStatementCount());
            assertEquals(false, invoiceService.find(a.getAid(), manager).get("canReview"));
        } finally { stats.setStatisticsEnabled(false); }
    }

    @Test void storeConflictScanKeepsOpenLegacyVisitsAndExcludesAdjacentDays() {
        LocalDate date = LocalDate.now(ApiViews.ZONE).plusDays(4);
        Instant start = date.atStartOfDay(ApiViews.ZONE).toInstant();
        row("cancelled", start.plusSeconds(60));
        row("accepted", start);
        row("confirmed", start.plusSeconds(86400));
        var visits = appointments.upcomingForStore(Timestamp.from(Instant.now()),
                Timestamp.from(start), Timestamp.from(start.plusSeconds(86400)));
        assertEquals(1, visits.size());
        assertEquals(start, visits.get(0).getStartTime().toInstant());
    }

    @Test void completionInvoiceAndReviewRespectOwnershipAndSingleSubmission() throws Exception {
        Appointment a=row("confirmed",Instant.now().minusSeconds(7200));
        String path="/api/appointments/"+a.getAid();
        String payload=json.writeValueAsString(Map.of("stars",5,"content","Tốt"));
        mvc.perform(post(path+"/review").session(session(customer)).contentType(MediaType.APPLICATION_JSON).content(payload))
                .andExpect(status().isBadRequest());
        mvc.perform(get(path+"/invoice").session(session(customer))).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.canReview").value(false));
        for (String method : Arrays.asList(null, "card", "")) {
            assertThrows(ApiException.class,()->booking.transition(manager,a.getAid(),"completed",null,a.getVersion(),method));
            assertFalse(invoiceRepo.existsById(a.getAid()));
        }
        mvc.perform(post("/maintain/api/appointments/"+a.getAid()+"/status").session(session(manager))
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of(
                "status","completed","version",a.getVersion(),"paymentMethod","cash")))).andExpect(status().isOk());
        mvc.perform(get(path+"/invoice").session(session(customer))).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.canReview").value(true))
                .andExpect(jsonPath("$.data.invoice.amount").value(180000)).andExpect(jsonPath("$.data.invoice.method").value("cash"));
        mvc.perform(get(path+"/invoice").session(session(manager))).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.canReview").value(false));
        mvc.perform(post(path+"/review").session(session(manager)).contentType(MediaType.APPLICATION_JSON).content(payload))
                .andExpect(status().isForbidden());
        assertEquals(180000L,reports.report("all",null,null).get("collected"));
        mvc.perform(get(path+"/invoice").session(session(other))).andExpect(status().isNotFound());
        mvc.perform(post(path+"/review").session(session(other)).contentType(MediaType.APPLICATION_JSON).content(payload))
                .andExpect(status().isNotFound());
        mvc.perform(post(path+"/review").session(session(customer)).contentType(MediaType.APPLICATION_JSON).content(payload))
                .andExpect(status().isOk());
        mvc.perform(post(path+"/review").session(session(customer)).contentType(MediaType.APPLICATION_JSON).content(payload))
                .andExpect(status().isConflict());
        mvc.perform(get(path+"/invoice").session(session(customer))).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.canReview").value(false)).andExpect(jsonPath("$.data.review.stars").value(5));
        mvc.perform(get(path+"/review").session(session(other))).andExpect(status().isNotFound());
        mvc.perform(get("/maintain/api/feedback").session(session(customer)))
                .andExpect(status().isForbidden());
        mvc.perform(get("/maintain/api/feedback").session(session(manager)))
                .andExpect(jsonPath("$.data[0].id").value(a.getAid()));
        String reply="/maintain/api/feedback/"+a.getAid()+"/reply";
        String text=json.writeValueAsString(Map.of("reply","Cảm ơn"));
        mvc.perform(put(reply).session(session(customer)).contentType(MediaType.APPLICATION_JSON).content(text)).andExpect(status().isForbidden());
        for (String invalid : List.of("   ", "a".repeat(501))) {
            mvc.perform(put(reply).session(session(manager)).contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(Map.of("reply", invalid)))).andExpect(status().isBadRequest());
        }
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        Callable<Integer> send = () -> {
            start.await();
            return mvc.perform(put(reply).session(session(manager)).contentType(MediaType.APPLICATION_JSON).content(text))
                    .andReturn().getResponse().getStatus();
        };
        try {
            Future<Integer> first = pool.submit(send), second = pool.submit(send);
            start.countDown();
            assertEquals(Set.of(200, 409), new HashSet<>(List.of(first.get(5, TimeUnit.SECONDS), second.get(5, TimeUnit.SECONDS))));
        } finally {
            pool.shutdownNow();
        }
        mvc.perform(get("/maintain/api/feedback").session(session(manager)))
                .andExpect(jsonPath("$.data").isEmpty());
        mvc.perform(get(path+"/review").session(session(customer))).andExpect(jsonPath("$.data.reply").value("Cảm ơn"));
        mvc.perform(get(path+"/invoice").session(session(customer)))
                .andExpect(jsonPath("$.data.review.reply").value("Cảm ơn"));
    }

    @Test void feedbackPaginationKeepsTiesAndReportsTheLastPage() throws Exception {
        Instant sameTime = Instant.now();
        List<ServiceReview> pending = new ArrayList<>();
        for (int i = 0; i < 26; i++) {
            ServiceReview review = new ServiceReview();
            review.setId(row("completed", sameTime.minusSeconds(7200L + i * 3600L)).getAid());
            review.setCreatedAt(sameTime);
            review.setStars(5);
            pending.add(review);
        }
        reviewRepo.saveAllAndFlush(pending.subList(1, pending.size()));
        String url = "/maintain/api/feedback?paged=true";
        mvc.perform(get(url).session(session(manager)))
                .andExpect(jsonPath("$.data.items.length()").value(25))
                .andExpect(jsonPath("$.data.hasNext").value(false));
        reviewRepo.saveAndFlush(pending.get(0));
        mvc.perform(get(url).session(session(manager)))
                .andExpect(jsonPath("$.data.items[0].id").value(pending.get(25).getId()))
                .andExpect(jsonPath("$.data.items[24].id").value(pending.get(1).getId()))
                .andExpect(jsonPath("$.data.hasNext").value(true));
        mvc.perform(get(url + "&page=1").session(session(manager)))
                .andExpect(jsonPath("$.data.page").value(1))
                .andExpect(jsonPath("$.data.items.length()").value(1))
                .andExpect(jsonPath("$.data.items[0].id").value(pending.get(0).getId()))
                .andExpect(jsonPath("$.data.hasNext").value(false));
        mvc.perform(get(url + "&page=-1").session(session(manager))).andExpect(status().isBadRequest());
    }

    @BeforeEach void setup() {
        reviewRepo.deleteAll(); invoiceRepo.deleteAll();
        notifications.deleteAll(); resets.deleteAll(); appointments.deleteAll(); pets.deleteAll(); services.deleteAll(); groomers.deleteAll(); users.deleteAll();
        customer = users.save(new User("customer", "password", 0)); other = users.save(new User("other", "password", 0)); manager = users.save(new User("manager", "password", 1));
        pet = pet(customer, "Bơ"); otherPet = pet(other, "Miu");
        Groomer g = new Groomer(); g.setName("Nhân viên"); g.setGender("Nữ"); g.setRank(1); g.setAcceptingAppointments(true); groomer = groomers.save(g);
        bath = services.save(new ServiceType("Tắm", 60, 180000)); nails = services.save(new ServiceType("Cắt móng", 30, 50000));
    }
    @AfterEach void resetReschedulePermission() {
        ReflectionTestUtils.setField(booking, "managerRescheduleEnabled", false);
    }
    private Pet pet(User user, String name) { Pet p = new Pet(); p.setName(name); p.setUser(user); p.setType("Chó"); p.setSize("Vừa"); p.setAge(3); return pets.save(p); }
    private BookingForm form(Pet p, ServiceType... selected) {
        BookingForm f = new BookingForm(); f.setPetId(p.getPid()); f.setServiceIds(Arrays.stream(selected).map(ServiceType::getSid).collect(java.util.stream.Collectors.toList()));
        f.setGroomerId(groomer.getGid()); f.setStartTime(LocalDate.now(ApiViews.ZONE).plusDays(2).atTime(10, 0).atZone(ApiViews.ZONE).toOffsetDateTime());
        User owner = p.getUser(); Map<String,Object> q = booking.quote(owner, f); f.setExpectedTotal((Long)q.get("totalPrice")); f.setExpectedDuration((Integer)q.get("durationMinutes")); return f;
    }
    private MockHttpSession session(User u) { MockHttpSession s = new MockHttpSession(); SessionService.bind(s, u); return s; }
    private Appointment row(String status, Instant start) {
        return row(pet, bath, status, start, 180000);
    }
    private Appointment row(Pet subject, ServiceType service, String status, Instant start, long amount) {
        Appointment a = new Appointment();
        a.setUser(subject.getUser()); a.setPet(subject); a.setPetName(subject.getName()); a.setGroomer(groomer);
        a.setServiceType(service); a.setStatus(status); a.setCreateTime(Timestamp.from(Instant.now()));
        a.setStartTime(Timestamp.from(start)); a.setFinishTime(Timestamp.from(start.plusSeconds(3600)));
        a.setTotalprice((double) amount); a.setDurationMinutes(60);
        return appointments.saveAndFlush(a);
    }

    @Test void managerCombinesDayStaffStatusAndSearchBeforePagination() throws Exception {
        Groomer paused = new Groomer(); paused.setName("Tạm ngưng"); paused.setGender("Nữ");
        paused.setRank(1); paused.setAcceptingAppointments(false);
        paused = groomers.save(paused);
        LocalDate date = LocalDate.now(ApiViews.ZONE).plusDays(2);
        Instant start = date.atStartOfDay(ApiViews.ZONE).toInstant();
        Instant end = date.plusDays(1).atStartOfDay(ApiViews.ZONE).toInstant();
        Appointment first = row("confirmed", start);
        first.setGroomer(paused); appointments.saveAndFlush(first);
        Appointment last = row("accepted", end.minusSeconds(1));
        last.setGroomer(paused); appointments.saveAndFlush(last);
        Appointment outside = row("confirmed", end);
        outside.setGroomer(paused); appointments.saveAndFlush(outside);
        Appointment cancelled = row("cancelled", start.plusSeconds(3600));
        cancelled.setGroomer(paused); appointments.saveAndFlush(cancelled);
        for (int i = 1; i <= 12; i++) row("confirmed", start.plusSeconds(i * 300L));

        String url = "/maintain/api/appointments";
        MockHttpSession session = session(manager);
        String staff = paused.getGid().toString();
        mvc.perform(get(url).session(session).param("date", date.toString()).param("groomerId", staff)
                .param("status", "confirmed").param("q", "bo").param("page", "0").param("size", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data[0].aid").value(last.getAid()));
        mvc.perform(get(url).session(session).param("date", date.toString()).param("groomerId", staff)
                .param("status", "confirmed").param("q", "bo").param("page", "1").param("size", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data[0].aid").value(first.getAid()));
        mvc.perform(get(url).session(session).param("date", date.toString()).param("groomerId", staff))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(3));
        mvc.perform(get(url).session(session).param("view", "today").param("date", date.toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data").isEmpty());
        mvc.perform(get(url).session(session).param("groomerId", "0")).andExpect(status().isBadRequest());
        mvc.perform(get(url).session(session).param("date", "2026-02-30")).andExpect(status().isBadRequest());
    }

    @Test void rescheduleRequiresStorePermissionAndManagerAndNotifiesCustomerOnce() throws Exception {
        LocalDate originalDay = LocalDate.now(ApiViews.ZONE).plusDays(2);
        OffsetDateTime start = originalDay.atTime(10, 0).atZone(ApiViews.ZONE).toOffsetDateTime();
        Appointment appointment = row("accepted", start.toInstant());
        appointment.setDurationMinutes(null);
        appointment.setEditCount(1);
        appointment = appointments.saveAndFlush(appointment);
        String capabilities = "/maintain/api/appointments/capabilities";
        String url = "/maintain/api/appointments/" + appointment.getAid();
        String day = originalDay.plusDays(1).toString();
        OffsetDateTime newTime = start.plusDays(1);
        String version = appointment.getVersion().toString();
        String body = json.writeValueAsString(Map.of("startTime", newTime.toString(), "version", appointment.getVersion()));
        MockHttpSession managerSession = session(manager);
        MockHttpSession customerSession = session(customer);

        mvc.perform(get(capabilities).session(managerSession)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.managerRescheduleEnabled").value(false));
        mvc.perform(get(url + "/reschedule-slots").session(managerSession).param("date", day).param("version", version))
                .andExpect(status().isForbidden());
        mvc.perform(post(url + "/reschedule").session(managerSession).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isForbidden());
        ReflectionTestUtils.setField(booking, "managerRescheduleEnabled", true);
        mvc.perform(get(capabilities).session(managerSession)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.managerRescheduleEnabled").value(true));
        mvc.perform(get(url + "/reschedule-slots").session(customerSession).param("date", day).param("version", version))
                .andExpect(status().isForbidden());
        mvc.perform(post(url + "/reschedule").session(customerSession).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isForbidden());
        mvc.perform(get(url + "/reschedule-slots").session(managerSession).param("date", day).param("version", version))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(19));
        mvc.perform(post(url + "/reschedule").session(managerSession).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("confirmed"))
                .andExpect(jsonPath("$.data.groomerId").value(groomer.getGid()));
        mvc.perform(post(url + "/reschedule").session(managerSession).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isConflict());

        Appointment saved = appointments.findById(appointment.getAid()).orElseThrow();
        assertEquals(newTime.toInstant(), saved.getStartTime().toInstant());
        assertEquals(newTime.plusHours(1).toInstant(), saved.getFinishTime().toInstant());
        assertEquals(appointment.getVersion() + 1, saved.getVersion());
        assertEquals(appointment.getTotalprice(), saved.getTotalprice());
        assertEquals(1, saved.getEditCount());
        var messages = notifications.findByUserIdOrderByCreatedAtDesc(customer.getUid());
        assertEquals(1, messages.size());
        assertTrue(messages.get(0).getMessage().contains("PP-" + appointment.getAid()));
        var format = java.time.format.DateTimeFormatter.ofPattern("dd/MM/uuuu HH:mm");
        assertTrue(messages.get(0).getMessage().contains(start.format(format)));
        assertTrue(messages.get(0).getMessage().contains(newTime.format(format)));
        mvc.perform(get("/Appointment/api/appointments").session(customerSession).param("date", day))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data[0].aid").value(appointment.getAid()));
    }

    @Test void rescheduleSlotsAndWriteEnforceIntervalsAndLegacyBusyRows() {
        ReflectionTestUtils.setField(booking, "managerRescheduleEnabled", true);
        OffsetDateTime start = form(pet, bath).getStartTime();
        Appointment original = row("pending", start.toInstant());
        Appointment legacy = row("confirmed", start.plusHours(2).toInstant());
        legacy.setFinishTime(null);
        appointments.saveAndFlush(legacy);
        List<Map<String, Object>> slots = booking.rescheduleSlots(manager, original.getAid(), start.toLocalDate(), original.getVersion());
        assertTrue(slots.stream().anyMatch(slot -> start.plusMinutes(30).equals(slot.get("startTime"))));
        assertTrue(slots.stream().noneMatch(slot -> start.equals(slot.get("startTime")) || start.plusHours(2).equals(slot.get("startTime"))));
        assertEquals(409, assertThrows(ApiException.class, () -> booking.reschedule(manager, original.getAid(),
                new AppointmentRescheduleForm(start.plusHours(2), original.getVersion()))).getStatus());
        assertEquals(400, assertThrows(ApiException.class, () -> booking.reschedule(manager, original.getAid(),
                new AppointmentRescheduleForm(start.withHour(17).withMinute(30), original.getVersion()))).getStatus());
        Appointment cancelled = row("cancelled", start.plusDays(1).toInstant());
        assertEquals(409, assertThrows(ApiException.class, () -> booking.rescheduleSlots(manager, cancelled.getAid(),
                start.toLocalDate(), cancelled.getVersion())).getStatus());
        groomer.setAcceptingAppointments(false);
        groomers.saveAndFlush(groomer);
        assertTrue(booking.rescheduleSlots(manager, original.getAid(), start.toLocalDate(), original.getVersion()).isEmpty());
    }

    @Test void rescheduleAndBookingForSamePetOnDifferentStaffHaveOneWinner() throws Exception {
        ReflectionTestUtils.setField(booking, "managerRescheduleEnabled", true);
        BookingForm competing = form(pet, bath);
        Appointment original = row("pending", competing.getStartTime().minusHours(2).toInstant());
        Groomer second = new Groomer(); second.setName("Khác"); second.setGender("Nam");
        second.setRank(1); second.setAcceptingAppointments(true);
        competing.setGroomerId(groomers.save(second).getGid());
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            Future<Boolean> moved = pool.submit(() -> {
                start.await();
                try {
                    booking.reschedule(manager, original.getAid(), new AppointmentRescheduleForm(competing.getStartTime(), original.getVersion()));
                    return true;
                } catch (ApiException e) {
                    assertEquals(409, e.getStatus());
                    return false;
                }
            });
            Future<Boolean> created = pool.submit(() -> attempt(customer, competing, start));
            start.countDown();
            assertNotEquals(moved.get(20, TimeUnit.SECONDS), created.get(20, TimeUnit.SECONDS));
            assertEquals(1, appointments.findAll().stream()
                    .filter(a -> a.getStartTime().toInstant().equals(competing.getStartTime().toInstant())).count());
        } finally { pool.shutdownNow(); }
    }
    @Test void webJsonCsvAndRedirectContractsRemainCompatible() throws Exception {
        mvc.perform(get("/maintain/maintainGroomer").session(session(manager)))
                .andExpect(status().isOk()).andExpect(view().name("MaintainGroomer")).andExpect(model().attributeExists("groomers"));
        mvc.perform(get("/maintain/api/groomers").session(session(manager)))
                .andExpect(status().isOk()).andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$[0].gid").value(groomer.getGid()));
        mvc.perform(get("/maintain/api/reports?period=all&summary=true").session(session(manager)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.code").value("0")).andExpect(jsonPath("$.data.appointments").doesNotExist());
        mvc.perform(get("/maintain/api/reports.csv?period=all").session(session(manager)))
                .andExpect(status().isOk()).andExpect(content().contentTypeCompatibleWith("text/csv"))
                .andExpect(header().string("Content-Disposition", "attachment; filename=pawpal-report.csv"));
        mvc.perform(get("/maintain/api/groomers").session(session(customer))).andExpect(status().isForbidden());
        mvc.perform(get("/Appointment/payment")).andExpect(status().is3xxRedirection()).andExpect(redirectedUrl("/appointment-system"));
        MockHttpSession customerSession = session(customer); customerSession.setAttribute("price", 153000d);
        mvc.perform(get("/Appointment/payment").session(customerSession))
                .andExpect(status().isOk()).andExpect(view().name("payment")).andExpect(model().attribute("price", 153000d));
        mvc.perform(post("/maintain/updateGroomer").session(session(manager)).param("gid", groomer.getGid().toString())
                .param("name", "Updated staff").param("gender", "Nữ").param("rank", "1"))
                .andExpect(status().is3xxRedirection()).andExpect(redirectedUrl("/maintain/maintainGroomer"));
    }
    @Test void webBookingKeepsServerPriceAndCreatesOnlyOnce() throws Exception {
        MockHttpSession customerSession = session(customer);
        String time = LocalDate.now(ApiViews.ZONE).plusDays(3).atTime(10, 0).toString();
        mvc.perform(post("/Appointment/appoint").session(customerSession).param("pet.pid", pet.getPid().toString())
                .param("serviceType.sid", bath.getSid().toString()).param("groomer.gid", groomer.getGid().toString())
                .param("startTime", time).param("totalprice", "1"))
                .andExpect(status().is3xxRedirection()).andExpect(redirectedUrl("/Appointment/payment"));
        assertEquals(1, appointments.count()); assertEquals(180000d, customerSession.getAttribute("price"));
    }

    @Test void legacyWebRoutesRenderWithAnAuthenticatedSession() throws Exception {
        Appointment appointment = row("pending", form(pet, bath).getStartTime().toInstant());
        MockHttpSession managerSession = session(manager);
        MockHttpSession customerSession = session(customer);
        Map<String, String> managerViews = Map.of(
                "/manager/groomerList", "MaintainGroomer",
                "/manager/groomerList/add", "addGroomer",
                "/customer/manager/customerList", "MaintainUser",
                "/Appointment/manager/appointmentList", "allAppointments",
                "/Appointment/manager/appointmentList/search", "allAppointments");
        for (var route : managerViews.entrySet()) {
            mvc.perform(get(route.getKey()).session(managerSession))
                    .andExpect(status().isOk()).andExpect(view().name(route.getValue()));
        }
        mvc.perform(post("/Appointment/manager/appointmentList/search").session(managerSession)
                        .param("keyword", appointment.getAid().toString()))
                .andExpect(status().isOk()).andExpect(view().name("allAppointments"))
                .andExpect(content().string(org.hamcrest.Matchers.containsString(ApiViews.appointmentReference(appointment))));
        mvc.perform(post("/manager/groomerList/add").session(managerSession).param("name", "New Groomer").param("gender", "Nữ"))
                .andExpect(redirectedUrl("/manager/groomerList"));
        mvc.perform(get("/Appointment/customer/appointmentList").session(customerSession))
                .andExpect(status().isOk()).andExpect(view().name("allAppointments"));
        for (MockHttpSession actor : List.of(managerSession, customerSession)) {
            mvc.perform(get("/Appointment/appointmentList/view").session(actor).param("aid", appointment.getAid().toString()))
                    .andExpect(status().isOk()).andExpect(view().name("appointmentDetail"));
        }
        mvc.perform(get("/Appointment/appointmentList/view").session(session(other)).param("aid", appointment.getAid().toString()))
                .andExpect(status().isNotFound());
        mvc.perform(get("/customer/makeAppointment").session(customerSession))
                .andExpect(redirectedUrl("/Appointment/appoint"));
        for (String path : List.of("/Appointment/appoint", "/Appointment/makeAppointment")) {
            mvc.perform(get(path).session(customerSession))
                    .andExpect(status().isOk()).andExpect(view().name("makeappointment"))
                    .andExpect(model().attributeExists("pet", "appointmentForm"))
                    .andExpect(content().string(org.hamcrest.Matchers.containsString("name=\"serviceType.sid\"")));
        }
    }

    @Test void legacySearchAndUpdateRoutesReturnJson() throws Exception {
        Appointment appointment = row("pending", form(pet, bath).getStartTime().toInstant());
        MockHttpSession managerSession = session(manager);
        MockHttpSession customerSession = session(customer);
        String searches = "/Appointment/manager/appointmentList/search/";
        mvc.perform(get(searches + "customername").session(managerSession).param("customerName", customer.getUsername()))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].aid").value(appointment.getAid()));
        mvc.perform(get(searches + "service").session(managerSession).param("service", bath.getServiceName()))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].aid").value(appointment.getAid()));
        mvc.perform(get(searches + "grommer").session(managerSession).param("groomerName", groomer.getName()))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].aid").value(appointment.getAid()));
        mvc.perform(get(searches + "grommer").session(managerSession).param("groomerName", "absent"))
                .andExpect(status().isOk()).andExpect(content().json("[]"));
        mvc.perform(get(searches + "customername").session(managerSession).param("customerName", "absent"))
                .andExpect(status().isOk()).andExpect(content().json("[]"));
        mvc.perform(get("/Appointment/customer/appointmentList/search").session(customerSession).param("username", customer.getUsername()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data[0].aid").value(appointment.getAid()));
        mvc.perform(get("/customer/manager/customerList/view").session(managerSession).param("uid", customer.getUid().toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.user.uid").value(customer.getUid()))
                .andExpect(jsonPath("$.data.user.password").doesNotExist());
        mvc.perform(get("/customer/groomerList/search").session(customerSession).param("username", groomer.getName()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data[0].gid").value(groomer.getGid()));
        String managerGroomers = "/appointment-system/manager/groomerList/";
        for (String action : List.of("view", "search")) {
            mvc.perform(get(managerGroomers + action).session(managerSession).param("gid", groomer.getGid().toString()))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data.gid").value(groomer.getGid()));
        }
        mvc.perform(post(managerGroomers + "edit").session(managerSession).contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("gid", groomer.getGid(), "name", "Updated Groomer", "gender", "Nữ"))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.code").value("0"));
        mvc.perform(post("/appointment-system/addService").session(managerSession).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"serviceName\":\"Brush\",\"basicPrice\":50000,\"serviceTime\":30}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.code").value("0"));
        mvc.perform(post("/customer/profile/edit").session(customerSession).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Updated Customer\",\"phoneNumber\":\"0900000000\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.name").value("Updated Customer"));
        String newTime = form(pet, bath).getStartTime().plusDays(1)
                .format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ssXXX"));
        mvc.perform(post("/Appointment/customer/editAppointment").session(customerSession).contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("aid", appointment.getAid(), "startTime", newTime,
                                "pet", Map.of("pid", pet.getPid()), "serviceType", Map.of("sid", bath.getSid()),
                                "groomer", Map.of("gid", groomer.getGid())))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.aid").value(appointment.getAid()));
        mvc.perform(post("/Appointment/customer/cancelAppointment").session(customerSession).contentType(MediaType.APPLICATION_JSON)
                        .content(appointment.getAid().toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("cancelled"));
    }

    @Test void malformedLegacyRequestsReturnClientErrors() throws Exception {
        MockHttpSession managerSession = session(manager);
        MockHttpSession customerSession = session(customer);
        for (String keyword : List.of("", "-", "+", "2147483648", "-2147483649")) {
            mvc.perform(post("/Appointment/manager/appointmentList/search").session(managerSession).param("keyword", keyword))
                    .andExpect(status().isOk()).andExpect(model().attribute("appointmentList", List.of()));
        }
        for (String action : List.of("deleteGroomer", "deleteServiceType")) {
            mvc.perform(post("/maintain/" + action).session(managerSession))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("400"));
        }
        mvc.perform(post("/customer/profile/pet/delete").session(customerSession).param("pid", "2147483647"))
                .andExpect(status().isNotFound());
        mvc.perform(post("/customer/profile/pet/delete").session(customerSession))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/customer/api/uploads").session(customerSession).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("400"));
        for (String time : List.of("invalid-date", "+999999999-12-31T23:59:59")) {
            mvc.perform(post("/Appointment/appoint").session(customerSession).param("startTime", time)
                            .param("pet.pid", pet.getPid().toString()).param("serviceType.sid", bath.getSid().toString()))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("400"));
        }
        mvc.perform(post("/Appointment/appoint").session(customerSession).param("pet.pid", pet.getPid().toString())
                        .param("serviceType.sid", "").param("startTime", form(pet, bath).getStartTime().toLocalDateTime().toString()))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("400"));
        assertEquals(0, appointments.count());
    }
    @Test void managerInputsKeepIdentityServerOwnedAndRejectStringControlFields() throws Exception {
        var created = mvc.perform(post("/maintain/api/groomers").session(session(manager)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("gid", groomer.getGid(), "name", "New staff", "gender", "Nữ", "rank", 1))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        int id = json.readTree(created).path("data").path("gid").asInt();
        assertNotEquals(groomer.getGid(), id); assertEquals("Nhân viên", groomers.findById(groomer.getGid()).orElseThrow().getName());
        mvc.perform(put("/maintain/api/groomers/" + id).session(session(manager)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("gid", groomer.getGid(), "name", "Edited staff", "gender", "Nữ", "rank", 2))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.gid").value(id));
        var a = booking.create(customer, form(pet, bath));
        mvc.perform(post("/maintain/api/appointments/" + a.get("aid") + "/status").session(session(manager)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("status", "confirmed", "version", a.get("version").toString()))))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/maintain/api/appointments/" + a.get("aid") + "/assign").session(session(manager)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("groomerId", groomer.getGid().toString(), "version", a.get("version")))))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/maintain/api/appointments/" + a.get("aid") + "/status").session(session(manager)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("status", "confirmed", "version", a.get("version")))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("confirmed"));
    }
    @Test void sqlServiceFormPreservesWritablePackageFieldsAndIgnoresIdentityMetadata() throws Exception {
        LocalDate today = LocalDate.now(ApiViews.ZONE);
        Map<String, Object> input = new HashMap<>(Map.of("sid", bath.getSid(), "firebaseKey", "client-cannot-link",
                "serviceName", "Package", "basicPrice", 420000, "serviceTime", 150, "category", "Spa", "active", false,
                "discountPercent", 10, "packageItems", List.of(bath.getSid(), nails.getSid())));
        input.put("promotionStart", today.toString()); input.put("promotionEnd", today.plusDays(2).toString());
        String response = mvc.perform(post("/maintain/api/services").session(session(manager)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(input))).andExpect(status().isOk()).andExpect(jsonPath("$.data.packageItems.length()").value(2))
                .andExpect(jsonPath("$.data.active").value(false)).andExpect(jsonPath("$.data.discountPercent").value(10))
                .andExpect(jsonPath("$.data.firebaseKey").isEmpty()).andReturn().getResponse().getContentAsString();
        int id = json.readTree(response).path("data").path("sid").asInt(); assertNotEquals(bath.getSid(), id);
        input.put("sid", bath.getSid()); input.put("serviceName", "Edited package"); input.put("basicPrice", 430000);
        mvc.perform(put("/maintain/api/services/" + id).session(session(manager)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(input))).andExpect(status().isOk()).andExpect(jsonPath("$.data.sid").value(id))
                .andExpect(jsonPath("$.data.basicPrice").value(430000));
        assertEquals(180000, services.findById(bath.getSid()).orElseThrow().getBasicPrice());
    }
    @Test void timeWindowsFilterBeforePaginationAndNearestBookingUsesAscendingTime() throws Exception {
        Instant base = LocalDate.now(ApiViews.ZONE).plusDays(2).atTime(8, 0).atZone(ApiViews.ZONE).toInstant();
        List<Integer> expected = new ArrayList<>();
        for (int i = 0; i < 45; i++) expected.add(row("confirmed", base.plusSeconds(i * 1800L)).getAid());
        Integer cancelled = row("cancelled", base.minusSeconds(1800)).getAid();
        List<Integer> paged = new ArrayList<>();
        for (int page = 0; page < 3; page++)
            for (var a : booking.list(customer, false, null, null, page, 20, "upcoming")) paged.add((Integer) a.get("aid"));
        assertEquals(expected, paged);
        assertEquals(expected.get(0), booking.list(customer, false, null, null, 0, 1, "upcoming").get(0).get("aid"));
        assertEquals(cancelled, booking.list(customer, false, null, null, 0, 20, "history").get(0).get("aid"));
        assertTrue(booking.list(other, false, null, null, 0, 20, "upcoming").isEmpty());
        assertEquals(20, booking.list(customer, false, null, "bo", 1, 20, "upcoming").size());
        Instant day = LocalDate.now(ApiViews.ZONE).atStartOfDay(ApiViews.ZONE).toInstant();
        row("completed", day); row("completed", day.minusMillis(1)); row("completed", day.plusSeconds(86400));
        row("cancelled", day.plusSeconds(1));
        assertEquals(2, booking.list(manager, true, null, null, 0, 20, "today").size());
        assertEquals(1, booking.list(manager, true, null, null, 0, 20, "agenda").size());
        mvc.perform(get("/Appointment/api/appointments?view=upcoming&page=1&size=20").session(session(customer)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(20));
        assertThrows(ApiException.class, () -> booking.list(customer, false, null, null, 0, 20, "invalid"));
    }
    @Test void customerDateFilterUsesShopMidnightAndFiltersBeforePaging() throws Exception {
        LocalDate date = LocalDate.now(ApiViews.ZONE).plusDays(3);
        Instant start = date.atStartOfDay(ApiViews.ZONE).toInstant();
        Instant end = date.plusDays(1).atStartOfDay(ApiViews.ZONE).toInstant();
        for (int i = 1; i <= 12; i++) row("confirmed", start.minusSeconds(i));
        Appointment first = row("confirmed", start);
        Appointment last = row("confirmed", end.minusSeconds(1));
        row("confirmed", end);
        Appointment cancelled = row("cancelled", start);
        Appointment foreign = row("confirmed", start);
        foreign.setUser(other); foreign.setPet(otherPet); appointments.saveAndFlush(foreign);

        String url = "/Appointment/api/appointments";
        MockHttpSession session = session(customer);
        mvc.perform(get(url).param("date", date.toString()).param("view", "upcoming").session(session))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(2))
                .andExpect(jsonPath("$.data[0].aid").value(first.getAid()))
                .andExpect(jsonPath("$.data[1].aid").value(last.getAid()));
        mvc.perform(get(url).param("date", date.toString()).param("status", "confirmed").param("q", "tam")
                .param("view", "upcoming").param("page", "1").param("size", "1").session(session))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].aid").value(last.getAid()));
        for (String keyword : List.of("Bơ", "bo", "PP-" + cancelled.getAid())) {
            mvc.perform(get(url).param("date", date.toString()).param("view", "history")
                    .param("q", keyword).session(session))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(1))
                    .andExpect(jsonPath("$.data[0].aid").value(cancelled.getAid()));
        }
        for (String invalid : List.of("2026-02-30", "2026-02-29", "2026-04-31", "25/12/2026", "2026-2-5")) {
            mvc.perform(get(url).param("date", invalid).session(session)).andExpect(status().isBadRequest());
        }
        // Identical keywords are scoped by account, and a missing field contributes no word.
        mvc.perform(get(url).param("date", date.toString()).param("view", "upcoming").param("q", "bo")
                .session(session(other)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].aid").value(foreign.getAid()));
        mvc.perform(get(url).param("date", date.toString()).param("view", "upcoming").param("q", "null")
                .session(session))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(0));
        mvc.perform(get(url).param("date", date.toString()).param("view", "upcoming").param("q", "customer")
                .session(session))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(2));
        mvc.perform(get("/maintain/api/appointments").param("q", "customer").session(session(manager)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(org.hamcrest.Matchers.greaterThan(0)));

        // Multi-service search by secondary service name and >10-row pagination on the same date without duplicates.
        LocalDate busyDay = date.plusDays(1);
        BookingForm multi = form(pet, bath, nails);
        multi.setStartTime(busyDay.atTime(9, 0).atZone(ApiViews.ZONE).toOffsetDateTime());
        Map<String, Object> multiCreated = booking.create(customer, multi);
        mvc.perform(get(url).param("date", busyDay.toString()).param("view", "upcoming").param("q", "cat mong")
                .session(session))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].aid").value(multiCreated.get("aid")));
        Instant sameTime = busyDay.atTime(11, 0).atZone(ApiViews.ZONE).toInstant();
        for (int i = 0; i < 11; i++) row("confirmed", sameTime);
        List<Map<String, Object>> page0 = booking.list(customer, false, null, "tam", 0, 10, "upcoming", busyDay);
        List<Map<String, Object>> page1 = booking.list(customer, false, null, "tam", 1, 10, "upcoming", busyDay);
        assertEquals(10, page0.size());
        assertEquals(3, page1.size());
        Set<Object> uniqueIds = new HashSet<>();
        page0.forEach(item -> uniqueIds.add(item.get("aid")));
        page1.forEach(item -> uniqueIds.add(item.get("aid")));
        assertEquals(13, uniqueIds.size());
    }
    @Test void expiryProcessesBoundedBatchesAndDoesNotDuplicateNotificationsAcrossBackends() throws Exception {
        Instant past = Instant.now().minusSeconds(3600);
        for (int i = 0; i < 105; i++) row("pending", past);
        Appointment confirmed = row("confirmed", past);
        Appointment future = row("pending", Instant.now().plusSeconds(3600));
        var pool = Executors.newFixedThreadPool(2);
        try {
            var first = pool.submit(() -> expiry.expire());
            var second = pool.submit(() -> expiry.expire());
            first.get(20, TimeUnit.SECONDS); second.get(20, TimeUnit.SECONDS);
        } finally { pool.shutdownNow(); }
        expiry.expire();
        assertEquals(105, notifications.count());
        assertEquals("confirmed", appointments.findByAid(confirmed.getAid()).getStatus());
        assertEquals("pending", appointments.findByAid(future.getAid()).getStatus());
        var stats = entityManagerFactory.unwrap(org.hibernate.SessionFactory.class).getStatistics();
        stats.setStatisticsEnabled(true); stats.clear();
        try { expiry.expire(); assertEquals(1L, stats.getPrepareStatementCount()); }
        finally { stats.setStatisticsEnabled(false); }
    }
    @Test void scheduleProjectionExcludesTerminalRowsAndKeepsStaffAndPetConflicts() {
        Instant start = LocalDate.now(ApiViews.ZONE).plusDays(2).atTime(10,0).atZone(ApiViews.ZONE).toInstant();
        Appointment live = row("accepted", start);
        row("cancelled", start); row("rejected", start); row("completed", start);
        row("pending", Instant.now().minusSeconds(1800));
        var schedule = appointments.findSchedule(Timestamp.from(start.minusSeconds(1)), Timestamp.from(start.plusSeconds(7200)), Timestamp.from(Instant.now()));
        assertEquals(1, schedule.size());
        assertEquals(live.getAid(), schedule.get(0).aid());
        assertEquals(pet.getPid(), schedule.get(0).petId());
        BookingForm f = form(pet, bath);
        var combined = booking.availability(customer, f.getStartTime().toLocalDate(), f);
        assertEquals(booking.quote(customer, f), combined.get("quote"));
        assertEquals(booking.slots(customer, f.getStartTime().toLocalDate(), f), combined.get("slots"));
        assertThrows(ApiException.class, () -> booking.create(customer, f));
    }
    @Test void selectedStaffDoesNotWaitForUnrelatedRowLock() throws Exception {
        Groomer extra = new Groomer(); extra.setName("Other"); extra.setGender("Nữ"); extra.setRank(1);
        Integer otherId = groomers.saveAndFlush(extra).getGid();
        BookingForm draft = form(pet, bath);
        var pool = Executors.newSingleThreadExecutor();
        var holder = entityManagerFactory.createEntityManager();
        try {
            holder.getTransaction().begin();
            holder.find(Groomer.class, otherId, javax.persistence.LockModeType.PESSIMISTIC_WRITE);
            var created = pool.submit(() -> booking.create(customer, draft)).get(5, TimeUnit.SECONDS);
            assertEquals(groomer.getGid(), created.get("groomerId"));
        } finally {
            if (holder.getTransaction().isActive()) holder.getTransaction().rollback();
            holder.close();
            pool.shutdownNow();
            pool.awaitTermination(5, TimeUnit.SECONDS);
        }
    }

    @Test void selectingStaffDoesNotRefreshEveryOtherStaffRecord() {
        for (int i = 0; i < 20; i++) {
            Groomer extra = new Groomer(); extra.setName("Other " + i); extra.setGender("Nữ"); extra.setRank(1);
            groomers.saveAndFlush(extra);
        }
        BookingForm f = form(pet, bath);
        var stats = entityManagerFactory.unwrap(org.hibernate.SessionFactory.class).getStatistics();
        stats.setStatisticsEnabled(true); stats.clear();
        try {
            var created = booking.create(customer, f);
            assertEquals(groomer.getGid(), created.get("groomerId"));
            assertTrue(stats.getPrepareStatementCount() < 18, "Explicit staff selection should not refresh 20 unrelated rows");
        } finally { stats.setStatisticsEnabled(false); }
    }
    @Test void fullCsvDoesNotRunOneAssociationQueryPerAppointment() {
        Instant start = Instant.now().plusSeconds(86400);
        for (int i = 0; i < 45; i++) {
            Appointment a = row("confirmed", start.plusSeconds(3600L * i));
            Pet distinct = pet(customer, "QA " + i);
            a.setPet(distinct); a.setPetName(distinct.getName()); appointments.saveAndFlush(a);
        }
        var stats = entityManagerFactory.unwrap(org.hibernate.SessionFactory.class).getStatistics();
        stats.setStatisticsEnabled(true); stats.clear();
        try {
            String csv = reports.csv("all", null, null);
            assertEquals(46, csv.split("\r\n").length);
            assertTrue(stats.getPrepareStatementCount() <= 4, "CSV should fetch associations in joins/batches");
        } finally { stats.setStatisticsEnabled(false); }
    }
    @Test void paginationKeepsOwnerStatusSearchAndStableOrdering() throws Exception {
        Map<String,Object> first = booking.create(customer, form(pet, bath));
        BookingForm later = form(pet, nails); later.setStartTime(later.getStartTime().plusHours(2));
        Map<String,Object> second = booking.create(customer, later);
        assertEquals(second.get("aid"), booking.list(customer, false, null, null, 0, 1).get(0).get("aid"));
        assertEquals(first.get("aid"), booking.list(customer, false, null, "bo", 1, 1).get(0).get("aid"));
        assertTrue(booking.list(other, false, null, null, 0, 1).isEmpty());
        assertThrows(ApiException.class, () -> booking.list(customer, false, null, null, 0, 101));
        Appointment expired = appointments.findByAid((Integer)first.get("aid"));
        expired.setStartTime(Timestamp.from(Instant.now().minusSeconds(3600))); appointments.saveAndFlush(expired);
        assertEquals(first.get("aid"), booking.list(manager, true, "expired", null, 0, 1).get(0).get("aid"));
        assertEquals(1, appointments.countCurrent("pending", Timestamp.from(Instant.now())));
        mvc.perform(get("/maintain/api/appointments?page=0&size=1").session(session(manager)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(1));
    }
    @Test void sqlAggregatesMatchLegacyStatusesExpiredRevenueAndDayBoundaries() {
        Map<String,Object> created = booking.create(customer, form(pet, bath, nails));
        Appointment finished = appointments.findByAid((Integer)created.get("aid"));
        LocalDate day = LocalDate.now(ApiViews.ZONE);
        finished.setStartTime(Timestamp.from(day.atStartOfDay(ApiViews.ZONE).toInstant()));
        finished.setStatus("Finished"); appointments.saveAndFlush(finished);
        Map<String,Object> otherCreated = booking.create(other, form(otherPet, nails));
        Appointment expired = appointments.findByAid((Integer)otherCreated.get("aid"));
        expired.setStartTime(Timestamp.from(day.atTime(23,59).atZone(ApiViews.ZONE).toInstant().minusSeconds(86400)));
        expired.setStatus("Pending"); appointments.saveAndFlush(expired);
        Map<String,Object> all = reports.report("all", null, null);
        assertEquals(230000L, all.get("revenue"));
        assertEquals(1L, ((Map<?,?>)all.get("statusCounts")).get("expired"));
        assertEquals(1L, ((Map<?,?>)all.get("serviceCounts")).get("Tắm"));
        assertEquals(1L, ((Map<?,?>)all.get("serviceCounts")).get("Cắt móng"));
        Map<String,Object> today = reports.report("all", day, day, true);
        assertEquals(1L, today.get("totalAppointments")); assertEquals(230000L, today.get("revenue"));
        assertFalse(today.containsKey("appointments")); assertTrue(all.containsKey("appointments"));
        Map<String,Object> tomorrow = reports.report("all", day.plusDays(1), day.plusDays(1), true);
        assertEquals(0L, tomorrow.get("totalAppointments"));
        Map<String,Object> brief = reports.reportSummary("all", day, day);
        assertEquals(230000L, brief.get("revenue"));
        assertEquals(today.get("statusCounts"), brief.get("statusCounts"));
        assertEquals(today.get("serviceCounts"), brief.get("serviceCounts"));
        assertFalse(((Map<?,?>)brief.get("serviceCounts")).isEmpty());
        assertFalse(brief.containsKey("customerCount") || brief.containsKey("appointments"));
        Map<String,Object> empty = reports.reportSummary("all", day.plusDays(1), day.plusDays(1));
        assertTrue(((java.util.Collection<?>)empty.get("daily")).isEmpty());
        assertTrue(((Map<?,?>)empty.get("serviceCounts")).isEmpty());
    }
    @Test void dashboardMatchesReportAndGlobalTotalsEvenForEmptyPeriod() {
        for (String period : List.of("7", "all")) {
            Map<String,Object> expected = reports.dashboard(period, true);
            Map<String,Object> actual = reports.dashboardSummary(period);
            assertEquals(new java.util.ArrayList<>((java.util.Collection<?>)expected.remove("daily")), new java.util.ArrayList<>((java.util.Collection<?>)actual.remove("daily")));
            assertEquals(expected, actual);
            if ("7".equals(period)) booking.create(customer, form(pet, bath));
        }
    }
    @Test void homeCountsUnreadAcrossPagesForTheSignedInCustomerOnly() throws Exception {
        for (int i = 0; i < 22; i++) {
            Notification n = new Notification();
            n.setUserId(customer.getUid()); n.setCreatedAt(Instant.now()); n.setMessage("QA");
            notifications.saveAndFlush(n);
        }
        String home = "/Appointment/api/home";
        mvc.perform(get(home).session(session(customer))).andExpect(jsonPath("$.data.unreadCount").value(22));
        mvc.perform(get(home).session(session(other))).andExpect(jsonPath("$.data.unreadCount").value(0));
        String read = "/customer/api/notifications/" + notifications.findAll().get(0).getId() + "/read";
        for (int i = 0; i < 2; i++) mvc.perform(post(read).session(session(customer))).andExpect(status().isOk());
        mvc.perform(get(home).session(session(customer))).andExpect(jsonPath("$.data.unreadCount").value(21));
    }

    @Test void homeRequiresCustomerAndLimitsDataToOwnerAndPublicStaff() throws Exception {
        String path = "/Appointment/api/home";
        mvc.perform(get(path)).andExpect(status().isUnauthorized());
        mvc.perform(get(path).session(session(manager))).andExpect(status().isForbidden());
        booking.create(customer, form(pet, bath));
        mvc.perform(get(path).session(session(customer))).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.store.name").value("PawPal"))
                .andExpect(jsonPath("$.data.store.hours").isMap())
                .andExpect(jsonPath("$.data.team[0].phoneNumber").value(""))
                .andExpect(jsonPath("$.data.team[0].address").value(""))
                .andExpect(jsonPath("$.data.team[0].upcomingAppointmentCount").doesNotExist())
                .andExpect(jsonPath("$.data.appointments.length()").value(1));
        mvc.perform(get(path).session(session(other))).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.appointments").isEmpty());
    }
    @Test void homeReturnsOnlyOwnersNextActiveVisit() {
        booking.create(customer, form(pet, bath));
        assertTrue(booking.nextForCustomer(other).isEmpty());
        assertEquals(booking.list(customer, false, null, null, 0, 1, "upcoming"), booking.nextForCustomer(customer));
        assertFalse(catalog.groomers(false, null).get(0).containsKey("upcomingAppointmentCount"));
        Appointment row = appointments.findAll().get(0);
        row.setStatus("cancelled"); appointments.saveAndFlush(row);
        assertTrue(booking.nextForCustomer(customer).isEmpty());
    }
    @Test void upcomingStaffCountsUseOnlyFutureOpenAppointments() {
        booking.create(customer, form(pet, bath));
        assertEquals(1L, catalog.groomers(true, null).get(0).get("upcomingAppointmentCount"));
        Appointment row = appointments.findAll().get(0); row.setStatus("Cancelled"); appointments.saveAndFlush(row);
        assertEquals(0L, catalog.groomers(true, null).get(0).get("upcomingAppointmentCount"));
    }
    @Test void managerGroomerScheduleMatchesCountAcrossPagesForPausedStaff() throws Exception {
        Groomer paused = new Groomer();
        paused.setName(groomer.getName()); paused.setGender("Nữ");
        paused.setRank(1); paused.setAcceptingAppointments(false);
        paused = groomers.save(paused);
        Instant start = Instant.now().plusSeconds(172800);
        Appointment otherStaff = row("confirmed", start);

        List<Integer> expectedIds = new ArrayList<>();
        for (int i = 0; i < 12; i++) {
            String status = List.of("pending", "confirmed", "Accepted").get(i % 3);
            Appointment appointment = row(status, start.plusSeconds(i / 2 * 3600L));
            appointment.setGroomer(paused);
            if (i == 0) appointment.setFinishTime(null);
            expectedIds.add(appointments.saveAndFlush(appointment).getAid());
        }
        for (String status : List.of("cancelled", "rejected", "completed", "finished", "expired")) {
            Appointment excluded = row(status, start);
            excluded.setGroomer(paused);
            appointments.saveAndFlush(excluded);
        }
        Appointment past = row("confirmed", Instant.now().minusSeconds(3600));
        past.setGroomer(paused);
        appointments.saveAndFlush(past);

        String url = "/maintain/api/appointments";
        String staffId = paused.getGid().toString();
        MockHttpSession managerSession = session(manager);
        mvc.perform(get("/maintain/api/groomers").session(managerSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.gid == " + staffId + ")].upcomingAppointmentCount", contains(expectedIds.size())));
        mvc.perform(get(url).session(managerSession).param("view", "upcoming").param("groomerId", staffId)
                .param("page", "0").param("size", "10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[*].aid", is(expectedIds.subList(0, 10))))
                .andExpect(jsonPath("$.data[0].petName").value(pet.getName()))
                .andExpect(jsonPath("$.data[0].finishTime").isEmpty())
                .andExpect(jsonPath("$.data[2].status").value("confirmed"));
        mvc.perform(get(url).session(managerSession).param("view", "upcoming").param("groomerId", staffId)
                .param("page", "1").param("size", "10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[*].aid", is(expectedIds.subList(10, 12))));
        mvc.perform(get(url).session(managerSession).param("view", "upcoming").param("groomerId", groomer.getGid().toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data[*].aid", contains(otherStaff.getAid())));
        mvc.perform(get(url).session(session(customer)).param("view", "upcoming").param("groomerId", staffId))
                .andExpect(status().isForbidden());
        mvc.perform(get(url).param("view", "upcoming").param("groomerId", staffId))
                .andExpect(status().isUnauthorized());
    }
    @Test void multiServiceBookingAndSnapshotArePersistent() {
        Map<String,Object> created = booking.create(customer, form(pet, bath, nails));
        assertEquals(230000.0, created.get("totalPrice")); assertEquals(90, created.get("durationMinutes"));
        bath.setBasicPrice(999999); bath.setServiceName("Giá mới"); services.save(bath);
        Map<String,Object> loaded = booking.detail(customer, (Integer)created.get("aid"));
        assertEquals(230000.0, loaded.get("totalPrice"));
        assertEquals(1, booking.list(customer, false, null, "bo").size());
        @SuppressWarnings("unchecked") List<AppointmentItem> items = (List<AppointmentItem>)loaded.get("items");
        assertEquals("Tắm", items.get(0).getServiceName()); assertEquals(2, items.size()); assertEquals(1, notifications.count());
    }
    @Test void cannotReadBookCancelOrEditAnotherCustomersPetAndAppointment() throws Exception {
        BookingForm foreign = form(otherPet, bath);
        assertEquals(404, assertThrows(ApiException.class, () -> booking.create(customer, foreign)).getStatus());
        Map<String,Object> created = booking.create(other, foreign); Integer aid = (Integer)created.get("aid"); Long version = (Long)created.get("version");
        assertEquals(404, assertThrows(ApiException.class, () -> booking.cancel(customer, aid, version)).getStatus());
        mvc.perform(get("/Appointment/api/appointments/"+aid).session(session(customer))).andExpect(status().isNotFound());
        mvc.perform(get("/maintain/api/appointments").session(session(customer))).andExpect(status().isForbidden());
        mvc.perform(get("/maintain/api/appointments")).andExpect(status().isUnauthorized());
        assertThrows(ApiException.class, () -> catalog.deletePet(customer, otherPet.getPid()));
    }
    @Test void pausedStaffServicesVetAndPackageConflictsAreRejected() {
        BookingForm f = form(pet, bath);
        catalog.accepting(groomer.getGid(), false); assertThrows(ApiException.class, () -> booking.create(customer, f));
        catalog.accepting(groomer.getGid(), true); catalog.serviceActive(bath.getSid(), false); assertThrows(ApiException.class, () -> booking.create(customer, f));
        catalog.serviceActive(bath.getSid(), true);
        nails.setVeterinary(true); services.save(nails);
        f.setServiceIds(List.of(bath.getSid(), nails.getSid())); assertThrows(ApiException.class, () -> booking.quote(customer, f));
        nails.setVeterinary(false); nails.getPackageItems().add(bath.getSid()); services.save(nails);
        assertThrows(ApiException.class, () -> booking.quote(customer, f));
    }
    @Test void validatesFutureOpeningHoursAndQuoteChanges() {
        BookingForm f = form(pet, bath); f.setStartTime(f.getStartTime().withHour(7)); assertThrows(ApiException.class, () -> booking.create(customer, f));
        f.setStartTime(f.getStartTime().withHour(17).withMinute(30)); assertThrows(ApiException.class, () -> booking.create(customer, f));
        f.setStartTime(f.getStartTime().withHour(10).withMinute(15)); assertThrows(ApiException.class, () -> booking.create(customer, f));
        f.setStartTime(f.getStartTime().withMinute(0)); bath.setBasicPrice(200000); services.save(bath);
        assertEquals(409, assertThrows(ApiException.class, () -> booking.create(customer, f)).getStatus()); assertEquals(0, appointments.count());
    }
    @Test void promotionAppliedOnlyWithinItsWindow() {
        bath.setDiscountPercent(15); bath.setPromotionStart(LocalDate.now(ApiViews.ZONE)); bath.setPromotionEnd(LocalDate.now(ApiViews.ZONE).plusDays(6)); services.save(bath);
        BookingForm f = form(pet, bath); assertEquals(153000L, f.getExpectedTotal());
        assertEquals(27000L, booking.create(customer, f).get("discount"));
    }
    @Test void concurrentConfirmationFromTwoSessionsCommitsOnce() throws Exception {
        booking.create(customer, form(pet, bath));
        Appointment row = appointments.findAll().get(0);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CyclicBarrier gate = new CyclicBarrier(2);
        try {
            Callable<Integer> confirm = () -> {
                var login = session(manager);
                gate.await(5, TimeUnit.SECONDS);
                return mvc.perform(post("/maintain/api/appointments/" + row.getAid() + "/status").session(login)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"confirmed\",\"version\":" + row.getVersion() + "}"))
                        .andReturn().getResponse().getStatus();
            };
            var first = pool.submit(confirm);
            var second = pool.submit(confirm);
            assertEquals(Set.of(200,409), new HashSet<>(List.of(first.get(15, TimeUnit.SECONDS), second.get(15, TimeUnit.SECONDS))));
            assertEquals("confirmed", appointments.findAll().get(0).getStatus());
        } finally { pool.shutdownNow(); }
    }
    @Test void simultaneousRequestsForSameSlotHaveOnlyOneWinner() throws Exception {
        BookingForm a = form(pet, bath), b = form(otherPet, bath);
        ExecutorService pool = Executors.newFixedThreadPool(2); CountDownLatch start = new CountDownLatch(1);
        try {
            List<Future<Boolean>> results = new ArrayList<>();
            results.add(pool.submit(() -> attempt(customer, a, start))); results.add(pool.submit(() -> attempt(other, b, start)));
            start.countDown(); int successes = 0;
            for (Future<Boolean> result : results) if (result.get(20, TimeUnit.SECONDS)) successes++;
            assertEquals(1, successes); assertEquals(1, appointments.count());
        } finally { pool.shutdownNow(); }
    }
    private boolean attempt(User user, BookingForm f, CountDownLatch start) throws Exception { start.await(); try { booking.create(user, f); return true; } catch (ApiException e) { assertEquals(409, e.getStatus()); return false; } }
    @Test void cancelledAppointmentsReleaseSlotsAndPetCannotOverlapWithAnotherStaff() {
        BookingForm f = form(pet, bath); Map<String,Object> a = booking.create(customer, f);
        Groomer second = new Groomer(); second.setName("Khác"); second.setGender("Nam"); second.setRank(1); second.setAcceptingAppointments(true); second = groomers.save(second);
        f.setGroomerId(second.getGid()); assertThrows(ApiException.class, () -> booking.create(customer, f));
        booking.cancel(customer, (Integer)a.get("aid"), (Long)a.get("version")); assertDoesNotThrow(() -> booking.create(customer, f));
    }
    @Test void transitionAndVersionRulesAnd24HourCancellation() {
        Map<String,Object> a = booking.create(customer, form(pet, bath)); Integer id = (Integer)a.get("aid");
        assertThrows(ApiException.class, () -> booking.transition(manager, id, "completed", null, (Long)a.get("version")));
        Map<String,Object> confirmed = booking.transition(manager, id, "confirmed", null, (Long)a.get("version"));
        assertThrows(ApiException.class, () -> booking.cancel(customer, id, (Long)a.get("version")));
        assertThrows(ApiException.class, () -> booking.transition(manager, id, "completed", null, (Long)confirmed.get("version")));
        Appointment row = appointments.findByAid(id); row.setStartTime(Timestamp.from(Instant.now().plusSeconds(3600))); row.setFinishTime(Timestamp.from(Instant.now().plusSeconds(7200))); appointments.saveAndFlush(row);
        Long version = appointments.findByAid(id).getVersion();
        assertThrows(ApiException.class, () -> booking.cancel(customer, id, version));
    }
    @Test void legacyStatusesAndCsvUseSameRevenueAndSnapshotNames() {
        Map<String,Object> a = booking.create(customer, form(pet, bath)); Appointment row = appointments.findByAid((Integer)a.get("aid"));
        row.setStatus("Finished"); appointments.save(row);
        Map<String,Object> b = booking.create(other, form(otherPet, nails)); Appointment cancelled = appointments.findByAid((Integer)b.get("aid")); cancelled.setStatus("Cancelled"); appointments.save(cancelled);
        Map<String,Object> report = reports.report("all", null, null); assertEquals(180000L, report.get("revenue"));
        assertTrue(reports.csv("all", null, null).contains("completed")); assertTrue(reports.csv("all", null, null).contains("Tắm"));
        assertEquals("completed", booking.detail(customer, row.getAid()).get("status"));
    }

    @Test void reportAndCsvShareDateBoundsAndCountDistinctCompletedCustomers() throws Exception {
        LocalDate from = LocalDate.of(2026, 12, 10);
        LocalDate to = from.plusDays(2);
        Instant start = from.atStartOfDay(ApiViews.ZONE).toInstant();
        Instant end = to.plusDays(1).atStartOfDay(ApiViews.ZONE).toInstant();
        Pet thirdPet = pet(users.save(new User("third", "password", 0)), "Mun");
        Pet fourthPet = pet(users.save(new User("fourth", "password", 0)), "Đốm");

        Appointment atStart = row(pet, bath, "completed", start, 230000);
        AppointmentItem bathItem = new AppointmentItem();
        bathItem.setServiceName("Tắm");
        AppointmentItem nailsItem = new AppointmentItem();
        nailsItem.setServiceName("Cắt móng");
        atStart.setItems(new ArrayList<>(List.of(bathItem, nailsItem)));
        appointments.saveAndFlush(atStart);
        Appointment beforeEnd = row(pet(customer, "Đào"), bath, "Finished", end.minusSeconds(60), 180000);
        row(otherPet, nails, "completed", end.minusSeconds(7200), 70000);
        row(thirdPet, bath, "Accepted", end.minusSeconds(14400), 180000);
        row(fourthPet, nails, "cancelled", end.minusSeconds(21600), 70000);
        Appointment atEnd = row(thirdPet, bath, "completed", end, 180000);

        MockHttpSession managerSession = session(manager);
        String reportUrl = "/maintain/api/reports";
        String csvUrl = "/maintain/api/reports.csv";
        mvc.perform(get(reportUrl).session(managerSession).param("summary", "true")
                .param("from", from.toString()).param("to", to.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.appointments").doesNotExist())
                .andExpect(jsonPath("$.data.uniqueCustomerCount").value(2))
                .andExpect(jsonPath("$.data.totalAppointments").value(5))
                .andExpect(jsonPath("$.data.statusCounts.completed").value(3))
                .andExpect(jsonPath("$.data.statusCounts.confirmed").value(1))
                .andExpect(jsonPath("$.data.revenue").value(480000))
                .andExpect(jsonPath("$.data.daily[0].date").value(from.toString()))
                .andExpect(jsonPath("$.data.daily[0].revenue").value(230000))
                .andExpect(jsonPath("$.data.daily[1].date").value(to.toString()))
                .andExpect(jsonPath("$.data.daily[1].revenue").value(250000))
                .andExpect(jsonPath("$.data.serviceCounts['Tắm']").value(3))
                .andExpect(jsonPath("$.data.serviceCounts['Cắt móng']").value(2));
        mvc.perform(get(reportUrl).session(managerSession).param("from", to.toString()).param("to", to.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.uniqueCustomerCount").value(2))
                .andExpect(jsonPath("$.data.appointments.length()").value(4));

        String csv = mvc.perform(get(csvUrl).session(managerSession).param("from", from.toString())
                .param("to", to.toString())).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertEquals(6, csv.lines().count());
        assertTrue(csv.contains("\"PP-" + atStart.getAid() + "\",\"" + from + "\",\"00:00\""));
        assertTrue(csv.contains("\"PP-" + beforeEnd.getAid() + "\",\"" + to + "\",\"23:59\""));
        assertFalse(csv.contains("\"PP-" + atEnd.getAid() + "\""));

        String emptyDay = from.plusDays(1).toString();
        mvc.perform(get(reportUrl).session(managerSession).param("summary", "true")
                .param("from", emptyDay).param("to", emptyDay))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.uniqueCustomerCount").value(0))
                .andExpect(jsonPath("$.data.revenue").value(0))
                .andExpect(jsonPath("$.data.daily").isEmpty());
        String emptyCsv = mvc.perform(get(csvUrl).session(managerSession).param("from", emptyDay).param("to", emptyDay))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertEquals(1, emptyCsv.lines().count());
    }

    @Test void reportEndpointsRejectInvalidRangesAndNonManagers() throws Exception {
        MockHttpSession managerSession = session(manager);
        MockHttpSession groomerSession = session(users.save(new User("staff", "password", 2)));
        for (String url : List.of("/maintain/api/reports", "/maintain/api/reports.csv")) {
            mvc.perform(get(url).session(managerSession).param("from", "2026-02-30").param("to", "2026-03-03"))
                    .andExpect(status().isBadRequest());
            mvc.perform(get(url).session(managerSession).param("from", "2026-12-10"))
                    .andExpect(status().isBadRequest());
            mvc.perform(get(url).session(managerSession).param("from", "2026-12-12").param("to", "2026-12-10"))
                    .andExpect(status().isBadRequest());
            mvc.perform(get(url).session(managerSession).param("from", "").param("to", ""))
                    .andExpect(status().isBadRequest());
            mvc.perform(get(url).session(session(customer))).andExpect(status().isForbidden());
            mvc.perform(get(url).session(groomerSession)).andExpect(status().isForbidden());
        }
    }

    @Test void migrationHashesOnceAndDoesNotCreateFirebasePasswords() {
        other.setFirebaseUid("test-link"); other.setPassword("!FIREBASE_ONLY!"); users.saveAndFlush(other);
        migration.run(null);
        String encoded = users.findByUid(customer.getUid()).getPassword();
        assertTrue(new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder().matches("password", encoded));
        migration.run(null);
        assertEquals(encoded, users.findByUid(customer.getUid()).getPassword());
        assertEquals("!FIREBASE_ONLY!", users.findByUid(other.getUid()).getPassword());
    }
    @Test void passwordChangeRevokesEveryOldSession() throws Exception {
        MockHttpSession first = session(customer), second = session(customer);
        PasswordReset reset = new PasswordReset();
        reset.setUserId(customer.getUid()); reset.setExpiresAt(Instant.now().plusSeconds(300));
        reset.setCodeHash(new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder().encode("123456"));
        resets.saveAndFlush(reset);
        mvc.perform(post("/appointment-system/api/auth/reset-password").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("username", "customer", "code", "123456", "password", "newPassword"))))
                .andExpect(status().isOk());
        customer = users.findByUid(customer.getUid());
        for (MockHttpSession old : List.of(first, second)) {
            mvc.perform(get("/appointment-system/api/auth/me").session(old)).andExpect(status().isUnauthorized());
            assertTrue(old.isInvalid());
        }
        mvc.perform(get("/appointment-system/api/auth/me").session(session(customer))).andExpect(status().isOk());
    }
    @Test void sqlRoleChangesRequireNewLoginAndWebLoginRotatesSessionId() throws Exception {
        customer.setPassword(login.hash("password")); users.saveAndFlush(customer);
        MockHttpSession session = new MockHttpSession();
        String previous = session.getId();
        mvc.perform(post("/appointment-system/login").session(session).param("username", "customer")
                .param("password", "password")).andExpect(status().is3xxRedirection());
        assertNotEquals(previous, session.getId());
        mvc.perform(get("/customer/manager/customerList").session(session)).andExpect(status().isForbidden());
        customer.setType(1); users.saveAndFlush(customer);
        mvc.perform(get("/maintain/api/users").session(session)).andExpect(status().isUnauthorized());
    }
    @Test void rateLimitTracksAccountAcrossAddresses() throws Exception {
        var limiter = new com.cpt202.appointment_system.intercepter.AuthenticationInterceptor(
                new SessionService(users), "http://localhost:8081");
        org.springframework.test.util.ReflectionTestUtils.setField(limiter, "accountLimit", 1);
        var handler = new org.springframework.web.method.HandlerMethod(this, getClass().getDeclaredMethod(
                "rateLimitTracksAccountAcrossAddresses"));
        var req = new org.springframework.mock.web.MockHttpServletRequest("GET", "/customer/api/profile");
        var res = new org.springframework.mock.web.MockHttpServletResponse();
        req.setSession(session(customer));
        assertTrue(limiter.preHandle(req, res, handler));
        req.setRemoteAddr("192.0.2.99");
        ApiException blocked = assertThrows(ApiException.class, () -> limiter.preHandle(req, res, handler));
        assertEquals(429, blocked.getStatus());
        req.setSession(session(other));
        assertTrue(limiter.preHandle(req, res, handler));
    }
    @Test void authenticationLimitUsesPeerAddressAndReturnsRetryTime() throws Exception {
        for (int i = 0; i < 21; i++) {
            int index = i;
            var response = mvc.perform(get("/appointment-system/check-unique").param("value","available")
                    .with(req -> { req.setRemoteAddr("192.0.2.10"); return req; })
                    .header("X-Forwarded-For","192.0.2." + index));
            if (i == 20) response.andExpect(status().isTooManyRequests()).andExpect(header().exists("Retry-After"));
            else response.andExpect(status().isOk());
        }
    }
    @Test void apiLoginReturnsRealRoleAndNeverPassword() throws Exception {
        customer.setPassword(login.hash("password")); users.saveAndFlush(customer);
        mvc.perform(post("/appointment-system/api/auth/login").contentType(MediaType.APPLICATION_JSON).content("{\"username\":\"customer\",\"password\":\"password\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.data.role").value("customer")).andExpect(jsonPath("$.data.password").doesNotExist());
        assertTrue(users.findByUid(customer.getUid()).getPassword().startsWith("$2"));
        mvc.perform(post("/appointment-system/api/auth/login").contentType(MediaType.APPLICATION_JSON).content("{\"username\":\"customer\",\"password\":\"wrong\"}"))
            .andExpect(status().isUnauthorized());
    }
    @Test void confirmedCancellationIncludesExactly24Hours() {
        Instant now = Instant.parse("2026-12-15T03:00:00Z");
        Instant limit = now.plusSeconds(86400);
        assertTrue(AppointmentStatus.canSelfCancel("confirmed", limit, now));
        assertTrue(AppointmentStatus.canSelfCancel("confirmed", limit.plusMillis(1), now));
        assertFalse(AppointmentStatus.canSelfCancel("confirmed", limit.minusMillis(1), now));
    }
    @Test void editingSlotsExcludeOnlyTheOwnedEditableAppointment() {
        BookingForm f = form(pet, bath);
        Map<String,Object> a = booking.create(customer, f);
        LocalDate day = f.getStartTime().toLocalDate();
        f.setEditingAid((Integer)a.get("aid"));
        f.setVersion((Long)a.get("version"));
        assertTrue(booking.slots(customer, day, f).stream().anyMatch(s -> s.get("startTime").equals(f.getStartTime())));
        BookingForm foreign = form(otherPet, bath);
        foreign.setEditingAid(f.getEditingAid()); foreign.setVersion(f.getVersion());
        assertThrows(ApiException.class, () -> booking.slots(other, day, foreign));
        f.setVersion(f.getVersion() + 1);
        assertThrows(ApiException.class, () -> booking.slots(customer, day, f));
    }
    @Test void editsExactlyOnceAndNotificationsAreOwned() {
        BookingForm f = form(pet, bath); Map<String,Object> a = booking.create(customer, f); Integer id = (Integer)a.get("aid");
        f.setVersion((Long)a.get("version")); f.setStartTime(f.getStartTime().plusMinutes(30)); Map<String,Object> changed = booking.edit(customer, id, f);
        f.setVersion((Long)changed.get("version")); assertThrows(ApiException.class, () -> booking.edit(customer, id, f));
        Notification n = notifications.findAll().get(0); assertEquals(customer.getUid(), n.getUserId());
    }
    @Test void newCatalogServiceAndPetFieldsCanBeSaved() {
        ServiceType s = new ServiceType("Khám", 30, 100000); s.setVeterinary(true); s.setCategory("Sức khỏe");
        assertNotNull(catalog.saveService(null, s).getSid());
        Pet p = new Pet(); p.setName("Lu"); p.setType("Chó"); p.setSize("Nhỏ"); p.setAge(2); p.setBreed("Poodle"); p.setNotes("Sợ máy sấy");
        assertEquals("Poodle", catalog.savePet(customer, null, p).get("breed"));
    }
    @Test void slotPreviewKeepsIdleStaffAndConflictsWithPausedStaff() {
        BookingForm f = form(pet, bath);
        LocalDate date = f.getStartTime().toLocalDate();
        var created = booking.create(customer, f);
        Groomer booked = groomers.findById((Integer)created.get("groomerId")).orElseThrow();
        booked.setAcceptingAppointments(false);
        groomers.saveAndFlush(booked);
        Groomer idle = new Groomer();
        idle.setName("QA Idle"); idle.setGender("Nam"); idle.setRank(1); idle.setVeterinary(false); idle.setAcceptingAppointments(true);
        idle = groomers.saveAndFlush(idle);
        f.setGroomerId(idle.getGid());
        var times = booking.slots(customer, date, f);
        assertFalse(times.isEmpty());
        assertTrue(times.stream().noneMatch(slot -> slot.get("startTime").equals(f.getStartTime())));
        booking.cancel(customer, (Integer)created.get("aid"), (Long)created.get("version"));
        assertTrue(booking.slots(customer, date, f).stream().anyMatch(slot -> slot.get("startTime").equals(f.getStartTime())));
    }

    @Test void slotsRespectTotalDurationAndPetSchedule() {
        BookingForm f = form(pet, bath, nails);
        LocalDate date = f.getStartTime().toLocalDate();
        List<Map<String,Object>> slots = booking.slots(customer, date, f);
        assertEquals(18, slots.size()); // 08:00 through 16:30, inclusive.
        booking.create(customer, f);
        assertTrue(booking.slots(customer, date, f).stream().noneMatch(slot -> slot.get("startTime").equals(f.getStartTime())));
    }
    @Test void notificationReadIsOwnedAndPetDeletionPreservesBookedName() throws Exception {
        Map<String,Object> a = booking.create(customer, form(pet, bath));
        Notification n = notifications.findAll().get(0);
        mvc.perform(post("/customer/api/notifications/"+n.getId()+"/read").session(session(other))).andExpect(status().isNotFound());
        mvc.perform(post("/customer/api/notifications/"+n.getId()+"/read").session(session(customer))).andExpect(status().isOk());
        assertNotNull(notifications.findById(n.getId()).get().getReadAt());
        assertThrows(ApiException.class, () -> catalog.deletePet(customer, pet.getPid()));
        booking.cancel(customer, (Integer)a.get("aid"), (Long)a.get("version")); catalog.deletePet(customer, pet.getPid());
        assertEquals("Bơ", booking.detail(customer, (Integer)a.get("aid")).get("petName")); assertTrue(catalog.pets(customer).isEmpty());
    }
    @Test void managerCanUpdateGroomerByPathWithoutCreatingDuplicateAndAddressDoesNotRepeat() throws Exception {
        Groomer edited = new Groomer(); edited.setName("Tên mới"); edited.setGender("Nữ"); edited.setAddress("Hà Nội"); edited.setDescription("Ghi chú"); edited.setRank(1);
        mvc.perform(put("/maintain/api/groomers/"+groomer.getGid()).session(session(manager)).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(edited)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.data.gid").value(groomer.getGid()));
        assertEquals(1, groomers.count());
        mvc.perform(get("/maintain/api/groomers").session(session(manager))).andExpect(jsonPath("$[0].address").value("Hà Nội")).andExpect(jsonPath("$[0].description").value("Ghi chú"));
        mvc.perform(post("/maintain/api/groomers/999999/accepting").param("accepting","false").session(session(manager))).andExpect(status().isNotFound());
    }
    @Test void uploadsAcceptDecodedImageAndRejectNonImage() throws Exception {
        org.springframework.mock.web.MockMultipartFile invalid = new org.springframework.mock.web.MockMultipartFile("file","fake.png","image/png","invalid".getBytes());
        mvc.perform(multipart("/customer/api/uploads").file(invalid).session(session(manager))).andExpect(status().isBadRequest());
        java.io.ByteArrayOutputStream bytes = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(new java.awt.image.BufferedImage(1,1,java.awt.image.BufferedImage.TYPE_INT_RGB), "png", bytes);
        org.springframework.mock.web.MockMultipartFile valid = new org.springframework.mock.web.MockMultipartFile("file","image.png","image/png",bytes.toByteArray());
        mvc.perform(multipart("/customer/api/uploads").file(valid).session(session(manager))).andExpect(status().isOk()).andExpect(jsonPath("$.data.imageURL").value(org.hamcrest.Matchers.startsWith("/uploads/")));
    }
    @Test void csvEscapesCommaQuotesNewlineAndFormulaPrefix() {
        bath.setServiceName("=Tắm, \"spa\"\nchó"); services.save(bath); booking.create(customer, form(pet,bath));
        String csv = reports.csv("all",null,null);
        assertTrue(csv.contains("\"'=Tắm, \"\"spa\"\"\nchó\""));
    }

    @Test void legacyMigrationCapturesHistoryOnceWithoutRepricing() {
        Appointment old = new Appointment(Timestamp.from(Instant.now().plusSeconds(86400)), bath, groomer, customer, pet);
        old.setCreateTime(Timestamp.from(Instant.now())); old.setFinishTime(Timestamp.from(old.getStartTime().toInstant().plusSeconds(3600))); old.setStatus("Accepted"); old.setTotalprice(777.0);
        appointments.saveAndFlush(old); migration.run(null);
        bath.setServiceName("Tên mới"); bath.setBasicPrice(999999); services.save(bath); migration.run(null);
        Map<String,Object> result = booking.detail(customer, old.getAid());
        assertEquals(777.0,result.get("totalPrice")); assertEquals("confirmed",result.get("status"));
        @SuppressWarnings("unchecked") List<AppointmentItem> items = (List<AppointmentItem>)result.get("items");
        assertEquals("Tắm",items.get(0).getServiceName()); assertEquals(777L,items.get(0).getPrice());
    }
    @Test void rejectsFractionalPetAgeBeforePersistence() throws Exception {
        String body = "{\"name\":\"Lu\",\"species\":\"Chó\",\"size\":\"Vừa\",\"age\":1.9}";
        mvc.perform(post("/customer/api/pets").session(session(customer)).contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("400"));
        mvc.perform(put("/customer/api/pets/" + pet.getPid()).session(session(customer)).contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isBadRequest());
        assertEquals(2, pets.count());
        assertEquals(3, pets.findById(pet.getPid()).orElseThrow().getAge());
    }
    @Test void rejectsFractionalServicePriceBeforePersistence() throws Exception {
        String body = "{\"serviceName\":\"Tắm\",\"basicPrice\":123.9,\"serviceTime\":60}";
        mvc.perform(post("/maintain/api/services").session(session(manager)).contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("400"));
        mvc.perform(put("/maintain/api/services/" + bath.getSid()).session(session(manager)).contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isBadRequest());
        assertEquals(2, services.count());
        assertEquals(180000, services.findById(bath.getSid()).orElseThrow().getBasicPrice());
    }
    @Test void rejectsFractionalServiceDurationBeforePersistence() throws Exception {
        String body = "{\"serviceName\":\"Tắm\",\"basicPrice\":180000,\"serviceTime\":30.9}";
        mvc.perform(post("/maintain/api/services").session(session(manager)).contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("400"));
        mvc.perform(put("/maintain/api/services/" + bath.getSid()).session(session(manager)).contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isBadRequest());
        assertEquals(2, services.count());
        assertEquals(60, services.findById(bath.getSid()).orElseThrow().getServiceTime());
    }
    @Test void rejectsEmptyGroomerGenderOnCreateAndEdit() throws Exception {
        for (String gender : Arrays.asList(null, "", " \t ")) {
            Groomer invalid = new Groomer(); invalid.setName("Nhân viên"); invalid.setGender(gender); invalid.setRank(1);
            String body = json.writeValueAsString(invalid);
            mvc.perform(post("/maintain/api/groomers").session(session(manager)).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("400"));
            mvc.perform(put("/maintain/api/groomers/" + groomer.getGid()).session(session(manager)).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest());
        }
        assertEquals(1, groomers.count());
        assertEquals("Nữ", groomers.findById(groomer.getGid()).orElseThrow().getGender());
    }

    @Test void dashboardWithFirebaseDisabledCountsOnlyActiveStandalonePets() throws Exception {
        Pet legacy = pet(customer, "Bé cũ"); legacy.setDeleted(null); pets.save(legacy);
        Pet deleted = pet(customer, "Đã xóa"); deleted.setDeleted(true); pets.save(deleted);
        Pet placeholder = pet(customer, "Thiếu loài"); placeholder.setType(""); pets.save(placeholder);
        Pet linked = pet(customer, "Bản liên kết"); linked.setFirebaseKey("alice/-pet"); pets.save(linked);
        mvc.perform(get("/maintain/api/dashboard").param("period", "all").session(session(manager)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.data.petCount").value(3));
    }
    @Test void honeyDailyChartExcludesCancelledRejectedAndExpired() throws Exception {
        int hour = 8;
        for (String status : List.of("pending", "cancelled", "rejected", "expired")) {
            BookingForm f = form(pet, bath); f.setStartTime(f.getStartTime().withHour(hour++));
            Map<String,Object> created = booking.create(customer, f);
            Appointment row = appointments.findByAid((Integer)created.get("aid")); row.setStatus(status); appointments.save(row);
        }
        mvc.perform(get("/maintain/api/reports").param("period", "all").session(session(manager)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalAppointments").value(4))
            .andExpect(jsonPath("$.data.daily[0].appointments").value(1));
    }
    @Test void honeyQuoteDetectsDiscountChangesEvenWhenNetTotalIsUnchanged() throws Exception {
        BookingForm f = form(pet, bath);
        Map<String,Object> body = new LinkedHashMap<>();
        body.put("petId", f.getPetId()); body.put("serviceIds", f.getServiceIds()); body.put("groomerId", f.getGroomerId());
        body.put("startTime", f.getStartTime()); body.put("expectedTotal", f.getExpectedTotal());
        body.put("expectedDuration", f.getExpectedDuration()); body.put("expectedDiscount", 0);
        bath.setBasicPrice(200000); bath.setDiscountPercent(10);
        bath.setPromotionStart(LocalDate.now(ApiViews.ZONE)); bath.setPromotionEnd(LocalDate.now(ApiViews.ZONE).plusDays(2)); services.save(bath);
        assertEquals(f.getExpectedTotal(), booking.quote(customer, f).get("totalPrice"));
        mvc.perform(post("/Appointment/api/appointments").session(session(customer)).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)))
            .andExpect(status().isConflict());
        assertEquals(0, appointments.count());
    }
    @Test void honeyAllowsPendingCancellationWithin24Hours() throws Exception {
        Map<String,Object> created = booking.create(customer, form(pet, bath));
        Appointment row = appointments.findByAid((Integer)created.get("aid"));
        row.setStartTime(Timestamp.from(Instant.now().plusSeconds(3600))); row.setFinishTime(Timestamp.from(Instant.now().plusSeconds(7200))); appointments.save(row);
        Appointment current = appointments.findByAid(row.getAid());
        mvc.perform(post("/Appointment/api/appointments/" + row.getAid() + "/cancel").param("version", String.valueOf(current.getVersion())).session(session(customer)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("cancelled"));
    }
    @Test void honeyConfirmationRequiresActiveStaffButKeepsExistingBookingVisible() throws Exception {
        Map<String,Object> created = booking.create(customer, form(pet, bath));
        catalog.accepting(groomer.getGid(), false);
        mvc.perform(post("/maintain/api/appointments/" + created.get("aid") + "/status").session(session(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"confirmed\",\"version\":" + created.get("version") + "}"))
            .andExpect(status().isConflict());
        mvc.perform(get("/maintain/api/appointments/" + created.get("aid")).session(session(manager)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.data.groomerId").value(groomer.getGid()))
            .andExpect(jsonPath("$.data.status").value("pending"));
    }
    @Test void honeyAllowsOptionalPetBreed() throws Exception {
        mvc.perform(post("/customer/api/pets").session(session(customer)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Lu\",\"species\":\"Chó\",\"size\":\"Vừa\",\"age\":2}"))
            .andExpect(status().isOk());
    }
    @Test void staffFormAllowsBlankOptionalPhoneAndFormattedContact() throws Exception {
        for (String phone : List.of("", "+84 (90) 123-4567")) {
            Map<String,Object> body = new LinkedHashMap<>();
            body.put("name", "QA nhân viên"); body.put("gender", "Nữ"); body.put("rank", 1);
            body.put("phoneNumber", phone); body.put("title", ""); body.put("description", ""); body.put("imageURL", "");
            mvc.perform(post("/maintain/api/groomers").session(session(manager)).contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(body)))
                .andExpect(status().isOk());
        }
        mvc.perform(post("/maintain/api/groomers").session(session(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"QA invalid\",\"gender\":\"Nữ\",\"rank\":1,\"phoneNumber\":\"abc1234\"}"))
            .andExpect(status().isBadRequest());
    }
    @Test void customerSearchSupportsDisplayNameEmailAndContactForFirebaseLinkedAccounts() throws Exception {
        customer.setName("Khách Ánh Dương"); customer.setEmail("anh.duong@pawpal.test"); customer.setPhoneNumber("0901234567");
        customer.setFirebaseUid("firebase-customer-uid"); users.save(customer);
        for (String query : List.of("anh duong", "anh.duong@pawpal.test", "0901234567")) {
            mvc.perform(get("/maintain/api/users").param("q", query).session(session(manager)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].uid").value(customer.getUid()));
        }
    }

    @Test void pendingExpiryIsPersistedAndNotifiedOnce() {
        Map<String,Object> a = booking.create(customer,form(pet,bath));
        Appointment row = appointments.findByAid((Integer)a.get("aid")); row.setStartTime(Timestamp.from(Instant.now().minusSeconds(3600))); row.setFinishTime(Timestamp.from(Instant.now())); appointments.save(row);
        expiry.expire(); expiry.expire();
        assertEquals("expired",appointments.findByAid(row.getAid()).getStatus());
        assertEquals(2,notifications.count());
    }

    @Test void publicGroomersSearchFilterAndPrivacy() throws Exception {
        groomer.setName("Nguyễn Minh Anh");
        groomer.setTitle("Chuyên viên tạo kiểu");
        groomer.setSpecialties("Cắt tỉa, Tắm spa");
        groomer.setDescription("Địa chỉ: 99 Lê Lợi\nYêu thích chăm sóc Poodle và mèo nhút nhát");
        groomer.setAddress(null);
        groomer.setPhoneNumber("0909888777");
        groomer.setRank(5);
        groomer.setExperienceYears(6);
        groomer.setVeterinary(false);
        groomer.setAcceptingAppointments(true);
        groomers.save(groomer);

        Groomer vet = new Groomer();
        vet.setName("BS. Trần Đức");
        vet.setGender("Nam");
        vet.setRank(4);
        vet.setTitle(" Bác sĩ thú y ");
        vet.setExperienceYears(8);
        vet.setSpecialties("Khám tổng quát, Tiêm phòng");
        vet.setDescription("No Description");
        vet.setAddress("88 Hai Bà Trưng");
        vet.setPhoneNumber("0901112222");
        vet.setVeterinary(false);
        vet.setAcceptingAppointments(true);
        vet = groomers.save(vet);

        Groomer sparse = new Groomer();
        sparse.setName("Lê Hạnh");
        sparse.setGender("Nữ");
        sparse.setRank(0);
        sparse.setTitle(null);
        sparse.setSpecialties(null);
        sparse.setDescription(null);
        sparse.setAcceptingAppointments(true);
        sparse = groomers.save(sparse);

        Groomer paused = new Groomer();
        paused.setName("Nguyễn Tạm Ngưng");
        paused.setGender("Nam");
        paused.setRank(3);
        paused.setTitle("Chuyên viên");
        paused.setSpecialties("Cắt tỉa");
        paused.setDescription("Đang nghỉ phép");
        paused.setAcceptingAppointments(false);
        groomers.save(paused);

        mvc.perform(get("/appointment-system/api/groomers"))
                .andExpect(status().isUnauthorized());

        mvc.perform(get("/appointment-system/api/groomers").session(session(customer)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(3))
                .andExpect(jsonPath("$.data[0].gid").value(groomer.getGid()))
                .andExpect(jsonPath("$.data[0].phoneNumber").value(""))
                .andExpect(jsonPath("$.data[0].address").value(""))
                .andExpect(jsonPath("$.data[0].description").value("Yêu thích chăm sóc Poodle và mèo nhút nhát"))
                .andExpect(jsonPath("$.data[0].upcomingAppointmentCount").doesNotExist())
                .andExpect(jsonPath("$.data[1].gid").value(vet.getGid()))
                .andExpect(jsonPath("$.data[1].description").value(""))
                .andExpect(jsonPath("$.data[1].veterinary").value(true))
                .andExpect(jsonPath("$.data[2].gid").value(sparse.getGid()));

        for (String term : List.of("nguyen", "Nguyễn", "cat tia", "poodle")) {
            mvc.perform(get("/appointment-system/api/groomers").param("q", term).session(session(customer)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.length()").value(1))
                    .andExpect(jsonPath("$.data[0].gid").value(groomer.getGid()));
        }

        mvc.perform(get("/appointment-system/api/groomers").param("q", "thu y").session(session(customer)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].gid").value(vet.getGid()));

        for (String privateOrNoise : List.of("Le Loi", "Hai Ba Trung", "0909888777", "null", "No Description")) {
            mvc.perform(get("/appointment-system/api/groomers").param("q", privateOrNoise).session(session(customer)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.length()").value(0));
        }

        mvc.perform(get("/appointment-system/api/groomers").param("veterinary", "true").session(session(customer)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].gid").value(vet.getGid()));

        mvc.perform(get("/appointment-system/api/groomers").param("veterinary", "false").session(session(customer)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(2))
                .andExpect(jsonPath("$.data[0].gid").value(groomer.getGid()))
                .andExpect(jsonPath("$.data[1].gid").value(sparse.getGid()));

        mvc.perform(get("/appointment-system/api/groomers/" + vet.getGid()).session(session(customer)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.veterinary").value(true));

        mvc.perform(get("/appointment-system/api/groomers").param("q", "nguyen").param("veterinary", "true").session(session(customer)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(0));

        mvc.perform(get("/appointment-system/api/groomers").param("q", "a".repeat(101)).session(session(customer)))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/appointment-system/api/groomers").param("veterinary", "maybe").session(session(customer)))
                .andExpect(status().isBadRequest());
    }

    @Test void publicGroomerDetailHandlesActivePausedMissingAndInvalidIds() throws Exception {
        groomer.setDescription("Địa chỉ: 10 Trần Hưng Đạo\nChuyên chăm sóc chó lông dài");
        groomer.setPhoneNumber("0905556666");
        groomer.setAcceptingAppointments(true);
        groomers.save(groomer);

        Groomer paused = new Groomer();
        paused.setName("Nhân viên tạm ngưng");
        paused.setGender("Nữ");
        paused.setRank(2);
        paused.setAcceptingAppointments(false);
        paused = groomers.save(paused);

        mvc.perform(get("/appointment-system/api/groomers/" + groomer.getGid()))
                .andExpect(status().isUnauthorized());

        mvc.perform(get("/appointment-system/api/groomers/" + groomer.getGid()).session(session(customer)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.gid").value(groomer.getGid()))
                .andExpect(jsonPath("$.data.name").value(groomer.getName()))
                .andExpect(jsonPath("$.data.phoneNumber").value(""))
                .andExpect(jsonPath("$.data.address").value(""))
                .andExpect(jsonPath("$.data.description").value("Chuyên chăm sóc chó lông dài"))
                .andExpect(jsonPath("$.data.upcomingAppointmentCount").doesNotExist());

        mvc.perform(get("/appointment-system/api/groomers/" + paused.getGid()).session(session(customer)))
                .andExpect(status().isNotFound());
        mvc.perform(get("/appointment-system/api/groomers/999999").session(session(customer)))
                .andExpect(status().isNotFound());
        for (String invalid : List.of("0", "-5", "abc")) {
            mvc.perform(get("/appointment-system/api/groomers/" + invalid).session(session(customer)))
                    .andExpect(status().isBadRequest());
        }
    }

}
