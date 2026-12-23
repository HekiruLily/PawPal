package com.cpt202.appointment_system.Integration_Test;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.web.servlet.*;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.http.MediaType;
import com.fasterxml.jackson.databind.*;
import com.cpt202.appointment_system.Common.*;
import com.cpt202.appointment_system.Models.*;
import com.cpt202.appointment_system.Repositories.*;
import com.cpt202.appointment_system.Services.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Real MVC/JPA/booking transactions; only the external Firebase gateway is mocked. */
@SpringBootTest
@AutoConfigureMockMvc
class FirebaseBridgeIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired UserRepo users;
    @Autowired PetRepo pets;
    @Autowired ServiceTypeRepo services;
    @Autowired AppointmentRepo appointments;
    @Autowired GroomerRepo groomers;
    @Autowired NotificationRepo notifications;
    @Autowired PasswordResetRepo resets;
    @Autowired LoginService login;
    @Autowired javax.persistence.EntityManagerFactory entityManagerFactory;
    @Autowired FirebaseBookingService guards;
    @MockBean FirebaseService firebase;
    @org.springframework.boot.test.mock.mockito.SpyBean FirebaseBridgeService bridge;
    int price;
    boolean active, manager;
    @BeforeEach void setup() throws Exception {
        notifications.deleteAll(); resets.deleteAll(); appointments.deleteAll(); pets.deleteAll(); services.deleteAll(); groomers.deleteAll(); users.deleteAll();
        price = 180000; active = true; manager = false;
        when(firebase.verify("valid")).thenReturn(new FirebaseService.Identity("alice", "alice@pawpal.test"));
        when(firebase.verify("invalid")).thenThrow(new ApiException(401, "Invalid token"));
        when(firebase.authenticate(anyString(), any())).thenAnswer(call -> {
            FirebaseService.Identity identity = firebase.verify(call.getArgument(0));
            java.util.function.Consumer<String> lookup = call.getArgument(1);
            lookup.accept(identity.uid());
            return new FirebaseService.AuthenticatedAccount(identity,
                    firebase.readMany(List.of("roles/" + identity.uid(), "users/" + identity.uid())));
        });
        when(firebase.read(anyString())).thenAnswer(call -> {
            String path = call.getArgument(0);
            if (path.equals("roles/alice")) return json.valueToTree(manager ? "manager" : null);
            if (path.equals("users/alice")) return json.readTree("{\"name\":\"Alice\",\"phoneNumber\":\"0901234567\"}");
            if (path.equals("pets/alice/-pet")) return json.readTree("{\"ownerId\":\"alice\",\"name\":\"Bơ\",\"species\":\"Chó\",\"size\":\"Vừa\",\"age\":4}");
            if (path.equals("services/-service")) return json.valueToTree(Map.of("name", "Tắm", "category", "Tắm", "price", price, "duration", 60, "active", active));
            return json.nullNode();
        });
        when(firebase.readMany(anyCollection(), any(Runnable.class))).thenAnswer(call -> {
            Runnable load = call.getArgument(1);
            load.run();
            return firebase.readMany(call.getArgument(0));
        });
        when(firebase.readMany(anyCollection())).thenAnswer(call -> {
            Map<String, JsonNode> result = new LinkedHashMap<>();
            for (String path : (Collection<String>) call.getArgument(0)) result.put(path, firebase.read(path));
            return result;
        });
        Groomer g = new Groomer(); g.setName("QA Groomer"); g.setGender("Nữ"); g.setRank(1); g.setAcceptingAppointments(true); groomers.save(g);
    }
    private String body() throws Exception {
        return json.writeValueAsString(Map.of("firebasePetId", "-pet", "firebaseServiceIds", List.of("-service"),
                "expectedTotal", 180000, "expectedDuration", 60, "expectedDiscount", 0,
                "startTime", LocalDate.now(ApiViews.ZONE).plusDays(3).atTime(10, 0).atZone(ApiViews.ZONE).toOffsetDateTime().toString()));
    }
    private JsonNode send(String path) throws Exception {
        return json.readTree(mvc.perform(post(path).header("Authorization", "Bearer valid").contentType(MediaType.APPLICATION_JSON).content(body()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).path("data");
    }
    @Test void editOverlappingOwnWindowAdvancesVersionOnceAndRejectsStaleRetry() throws Exception {
        String path = "/Appointment/api/appointments";
        JsonNode created = send(path);
        String previous = appointments.findAll().get(0).getFirebaseLockKey();
        String target = path + "/" + created.path("aid").asInt();
        var draft = (com.fasterxml.jackson.databind.node.ObjectNode) json.readTree(body());
        long version = created.get("version").asLong();
        draft.put("version", version).put("groomerId", created.get("groomerId").asInt());
        draft.put("startTime", java.time.OffsetDateTime.parse(draft.get("startTime").asText()).plusMinutes(30).toString());
        mvc.perform(put(target).header("Authorization", "Bearer valid").contentType(MediaType.APPLICATION_JSON).content(draft.toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value((int) version + 1))
                .andExpect(jsonPath("$.data.totalPrice").value(180000));
        verify(firebase, org.mockito.Mockito.timeout(2000)).remove(previous);
        String current = appointments.findAll().get(0).getFirebaseLockKey();
        assertNotEquals(previous, current);
        verify(firebase, never()).remove(current);
        mvc.perform(put(target).header("Authorization", "Bearer valid").contentType(MediaType.APPLICATION_JSON).content(draft.toString()))
                .andExpect(status().isConflict());
    }
    @Test void unchangedAccountAvoidsWriteTransactionButRoleAndProfileChangesStayFresh() throws Exception {
        bridge.authenticate("valid");
        var stats = entityManagerFactory.unwrap(org.hibernate.SessionFactory.class).getStatistics();
        stats.setStatisticsEnabled(true); stats.clear();
        try {
            assertEquals(0, bridge.authenticate("valid").getType());
            assertEquals(0, stats.getTransactionCount(), "Unchanged account should only issue an autocommit read");
            assertEquals(1, stats.getPrepareStatementCount());
            manager = true;
            assertEquals(1, bridge.authenticate("valid").getType());
            manager = false;
            assertEquals(0, bridge.authenticate("valid").getType());
            when(firebase.read("users/alice")).thenReturn(json.readTree("{\"name\":\"Updated\",\"phoneNumber\":\"0987654321\"}"));
            User updated = bridge.authenticate("valid");
            assertEquals("Updated", updated.getName());
            assertEquals("0987654321", users.findById(updated.getUid()).orElseThrow().getPhoneNumber());
        } finally { stats.setStatisticsEnabled(false); }
    }
    @Test void previewUsesOneDayQueryAfterAuthenticationAndNeverCachesPrices() throws Exception {
        bridge.authenticate("valid");
        String url = "/Appointment/api/availability?date=" + LocalDate.now(ApiViews.ZONE).plusDays(3);
        var stats = entityManagerFactory.unwrap(org.hibernate.SessionFactory.class).getStatistics();
        stats.setStatisticsEnabled(true);
        stats.clear();
        try {
            JsonNode data = send(url);
            assertTrue(data.path("slots").size() > 0);
            assertEquals(2L, stats.getPrepareStatementCount(), "one account lookup plus one schedule query");
            price = 210000;
            assertEquals(price, send(url).path("quote").path("totalPrice").asInt());
        } finally { stats.setStatisticsEnabled(false); }
    }
    @Test void editingPreviewIncludesOwnSlotOnlyForCurrentVersion() throws Exception {
        JsonNode created = send("/Appointment/api/appointments");
        var form = (com.fasterxml.jackson.databind.node.ObjectNode) json.readTree(body());
        form.put("editingAid", created.get("aid").asInt()).put("version", created.get("version").asLong());
        String url = "/Appointment/api/availability?date=" + LocalDate.now(ApiViews.ZONE).plusDays(3);
        JsonNode data = json.readTree(mvc.perform(post(url).header("Authorization", "Bearer valid")
                .contentType(MediaType.APPLICATION_JSON).content(form.toString()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("data");
        assertTrue(data.get("slots").findValuesAsText("startTime").contains(created.get("startTime").asText()));
        form.put("version", created.get("version").asLong() + 1);
        mvc.perform(post(url).header("Authorization", "Bearer valid").contentType(MediaType.APPLICATION_JSON)
                .content(form.toString())).andExpect(status().isConflict());
    }
    @Test void firebaseSlotsUseBusyPetKeyWithoutLoadingPetAndCatalog() throws Exception {
        JsonNode created = send("/Appointment/api/appointments");
        String date = LocalDate.now(ApiViews.ZONE).plusDays(3).toString();
        JsonNode data = json.readTree(mvc.perform(post("/Appointment/api/availability?date=" + date)
                .header("Authorization", "Bearer valid").contentType(MediaType.APPLICATION_JSON).content(body()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).path("data");
        assertFalse(data.path("slots").findValuesAsText("startTime").contains(created.path("startTime").asText()));
        assertEquals(1, pets.count()); assertEquals(1, appointments.count());
    }
    @Test void tokenCreatesUidLinkAndSqlBookingWithStableSnapshotsAndCancellation() throws Exception {
        JsonNode quote = send("/Appointment/api/quote"); assertEquals(180000, quote.path("totalPrice").asInt());
        JsonNode created = send("/Appointment/api/appointments");
        assertEquals("-pet", created.path("firebasePetId").asText());
        assertEquals("-service", created.path("items").get(0).path("firebaseServiceId").asText());
        assertEquals(1, users.count()); assertEquals(1, pets.count()); assertEquals(1, services.count());
        assertNotNull(appointments.findAll().get(0).getFirebaseLockKey());
        price = 230000; send("/Appointment/api/quote");
        mvc.perform(get("/Appointment/api/appointments").header("Authorization", "Bearer valid"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data[0].totalPrice").value(180000));
        mvc.perform(post("/Appointment/api/appointments/" + created.path("aid").asInt() + "/cancel?version=" + created.path("version").asInt())
                .header("Authorization", "Bearer valid")).andExpect(status().isOk());
        assertEquals("cancelled", appointments.findAll().get(0).getStatus());
        verify(firebase).remove(appointments.findAll().get(0).getFirebaseLockKey());
        assertEquals(2, login.loginUser("alice@pawpal.test", "!FIREBASE_ONLY!"));
    }
    @Test void firebaseReadsRunOutsideSqlTransactionsAndSlotsDoNotWriteCatalog() throws Exception {
        when(firebase.readMany(anyCollection())).thenAnswer(call -> {
            assertFalse(org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive(), "Firebase reads must not hold SQL transactions/locks");
            Map<String, JsonNode> result = new LinkedHashMap<>();
            for (String path : (Collection<String>) call.getArgument(0)) result.put(path, firebase.read(path));
            return result;
        });
        String date = LocalDate.now(ApiViews.ZONE).plusDays(3).toString();
        send("/Appointment/api/quote");
        mvc.perform(post("/Appointment/api/availability?date=" + date).header("Authorization", "Bearer valid")
                .contentType(MediaType.APPLICATION_JSON).content(body()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.quote.totalPrice").value(180000))
                .andExpect(jsonPath("$.data.slots[0].startTime").exists());
        mvc.perform(post("/Appointment/api/slots?date=" + date).header("Authorization", "Bearer valid")
                .contentType(MediaType.APPLICATION_JSON).content(body())).andExpect(status().isOk());
        assertEquals(0, pets.count()); assertEquals(0, services.count());
        send("/Appointment/api/appointments");
        assertEquals(1, appointments.count());
    }
    @Test void firebaseFailureDuringPreparationReleasesGuardWithoutSqlWrites() throws Exception {
        // Auth still succeeds; selection snapshot cannot be read.
        when(firebase.read("services/-service")).thenThrow(new ApiException(503, "Unavailable"));
        mvc.perform(post("/Appointment/api/appointments").header("Authorization", "Bearer valid")
                .contentType(MediaType.APPLICATION_JSON).content(body())).andExpect(status().isServiceUnavailable());
        assertEquals(0, appointments.count()); assertEquals(0, pets.count()); assertEquals(0, services.count());
        verify(firebase).remove(startsWith("petBookings/alice/-pet/spring_"));
    }
    @Test void duplicateWhileReservingIsRejectedAndFailureAllowsRetry() throws Exception {
        checkConcurrentReservation(false);
    }
    @Test void sameStaffAndTimeRejectsAnotherPetBeforeSecondFirebaseWrite() throws Exception {
        checkConcurrentReservation(true);
    }
    private void checkConcurrentReservation(boolean explicitStaff) throws Exception {
        var entered = new java.util.concurrent.CountDownLatch(1);
        var release = new java.util.concurrent.CountDownLatch(1);
        var executor = java.util.concurrent.Executors.newSingleThreadExecutor();
        String path = "/Appointment/api/appointments";
        var request = (com.fasterxml.jackson.databind.node.ObjectNode)json.readTree(body());
        if (explicitStaff) request.put("groomerId", groomers.findAll().get(0).getGid());
        String payload = request.toString();
        String competing = explicitStaff ? request.put("firebasePetId", "other-pet").toString() : payload;
        doAnswer(call -> {
            entered.countDown();
            assertTrue(release.await(10, java.util.concurrent.TimeUnit.SECONDS));
            throw new ApiException(503, "Unavailable");
        }).doNothing().when(firebase).write(startsWith("petBookings/"), any());
        try {
            var first = executor.submit(() -> mvc.perform(post(path).header("Authorization", "Bearer valid")
                    .contentType(MediaType.APPLICATION_JSON).content(payload)).andReturn().getResponse().getStatus());
            assertTrue(entered.await(5, java.util.concurrent.TimeUnit.SECONDS));
            mvc.perform(post(path).header("Authorization", "Bearer valid").contentType(MediaType.APPLICATION_JSON)
                    .content(competing)).andExpect(status().isConflict());
            verify(firebase, times(1)).write(startsWith("petBookings/"), any());
            release.countDown();
            assertEquals(503, first.get(5, java.util.concurrent.TimeUnit.SECONDS));
            mvc.perform(post(path).header("Authorization", "Bearer valid")
                    .contentType(MediaType.APPLICATION_JSON).content(payload)).andExpect(status().isOk());
            assertEquals(1, appointments.count());
        } finally {
            release.countDown();
            executor.shutdownNow();
        }
    }
    @Test void cancelledWindowCanReuseLinkButCannotDoubleBook() throws Exception {
        String path = "/Appointment/api/appointments";
        JsonNode first = send(path);
        mvc.perform(post(path + "/" + first.path("aid").asInt() + "/cancel?version=" + first.path("version").asInt())
                .header("Authorization", "Bearer valid")).andExpect(status().isOk());
        clearInvocations(bridge);
        send(path);
        verify(bridge).selection(any(), any(), any(), any(), any(ServiceType.class));
        mvc.perform(post(path).header("Authorization", "Bearer valid")
                .contentType(MediaType.APPLICATION_JSON).content(body())).andExpect(status().isConflict());
        assertEquals(2, appointments.count());
        assertEquals(1, services.count());
    }
    @Test void conflictingFirebaseBookingDoesNotResyncCatalogUnderScheduleLock() throws Exception {
        send("/Appointment/api/appointments");
        clearInvocations(bridge);
        mvc.perform(post("/Appointment/api/appointments").header("Authorization", "Bearer valid")
                .contentType(MediaType.APPLICATION_JSON).content(body())).andExpect(status().isConflict());
        verify(bridge, never()).selection(any(User.class), any(BookingForm.class), any(FirebaseBridgeService.Selection.class), any(Pet.class), nullable(ServiceType.class));
        assertEquals(1, appointments.count()); assertEquals(1, pets.count()); assertEquals(1, services.count());
    }
    @Test void quoteDoesNotWriteSqlCatalogAndUsesFreshFirebasePrices() throws Exception {
        assertEquals(180000, send("/Appointment/api/quote").path("totalPrice").asInt());
        assertEquals(0, pets.count()); assertEquals(0, services.count()); assertEquals(0, appointments.count());
        price = 230000;
        assertEquals(230000, send("/Appointment/api/quote").path("totalPrice").asInt());
        assertEquals(0, pets.count()); assertEquals(0, services.count());
    }
    @Test void appointmentTimestampChangesOnCancellation() throws Exception {
        JsonNode created = send("/Appointment/api/appointments");
        Instant initial = Instant.parse(created.path("updatedAt").asText());
        assertEquals(0, initial.getNano() % 1000000);
        Thread.sleep(5);
        JsonNode cancelled = json.readTree(mvc.perform(post("/Appointment/api/appointments/" + created.path("aid").asInt()
                + "/cancel?version=" + created.path("version").asInt()).header("Authorization", "Bearer valid"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).path("data");
        assertTrue(Instant.parse(cancelled.path("updatedAt").asText()).isAfter(initial));
        assertEquals("cancelled", cancelled.path("status").asText());
    }
    @Test void firebasePackageRejectsDuplicateMemberAndClearsRemovedMembership() throws Exception {
        when(firebase.read("services/-package")).thenReturn(json.readTree("{\"name\":\"Package\",\"category\":\"Spa\",\"price\":420000,\"duration\":150,\"active\":true,\"packageItems\":{\"-service\":true}}"));
        String combined = body().replace("[\"-service\"]", "[\"-package\",\"-service\"]");
        mvc.perform(post("/Appointment/api/quote").header("Authorization", "Bearer valid")
                .contentType(MediaType.APPLICATION_JSON).content(combined)).andExpect(status().isBadRequest());
        String single = body().replace("-service", "-package");
        mvc.perform(post("/Appointment/api/quote").header("Authorization", "Bearer valid")
                .contentType(MediaType.APPLICATION_JSON).content(single)).andExpect(status().isOk());

        when(firebase.read("services/-package")).thenReturn(json.readTree("{\"name\":\"Package\",\"category\":\"Spa\",\"price\":420000,\"duration\":150,\"active\":true}"));
        mvc.perform(post("/Appointment/api/quote").header("Authorization", "Bearer valid")
                .contentType(MediaType.APPLICATION_JSON).content(combined)).andExpect(status().isOk());
    }
    @Test void firebasePackageRejectsSelfAndNestedPackages() throws Exception {
        when(firebase.read("services/-package")).thenReturn(json.readTree("{\"name\":\"Package\",\"category\":\"Spa\",\"price\":420000,\"duration\":150,\"active\":true,\"packageItems\":{\"-package\":true}}"));
        String single = body().replace("-service", "-package");
        mvc.perform(post("/Appointment/api/quote").header("Authorization", "Bearer valid")
                .contentType(MediaType.APPLICATION_JSON).content(single)).andExpect(status().isBadRequest());
        when(firebase.read("services/-package")).thenReturn(json.readTree("{\"name\":\"Package\",\"category\":\"Spa\",\"price\":420000,\"duration\":150,\"active\":true,\"packageItems\":{\"-service\":true}}"));
        when(firebase.read("services/-service")).thenReturn(json.readTree("{\"name\":\"Nested\",\"category\":\"Spa\",\"price\":180000,\"duration\":60,\"active\":true,\"packageItems\":{\"-package\":true}}"));
        mvc.perform(post("/Appointment/api/quote").header("Authorization", "Bearer valid")
                .contentType(MediaType.APPLICATION_JSON).content(single)).andExpect(status().isBadRequest());
    }
    @Test void parallelFirstLoginLinksOnlyOneSqlAccount() throws Exception {
        var pool = java.util.concurrent.Executors.newFixedThreadPool(3);
        var start = new java.util.concurrent.CyclicBarrier(3);
        try {
            java.util.concurrent.Callable<Integer> request = () -> {
                start.await(5, java.util.concurrent.TimeUnit.SECONDS);
                return bridge.authenticate("valid").getUid();
            };
            var first = pool.submit(request);
            var second = pool.submit(request);
            var third = pool.submit(request);
            assertEquals(first.get(), second.get());
            assertEquals(first.get(), third.get());
            assertEquals(1L, users.count());
        } finally { pool.shutdownNow(); }
    }
    @Test void managerRoleIsReadFromTrustedFirebaseEveryRequestAndBadTokenCannotBorrowCookie() throws Exception {
        manager = true;
        mvc.perform(get("/maintain/api/groomers").header("Authorization", "Bearer valid")).andExpect(status().isOk());
        manager = false;
        mvc.perform(get("/maintain/api/groomers").header("Authorization", "Bearer valid")).andExpect(status().isForbidden());
        User admin = users.save(new User("sql-admin", "secret-password", 1));
        MockHttpSession cookie = new MockHttpSession(); SessionService.bind(cookie, admin);
        var page = mvc.perform(get("/appointment-system/profile").session(cookie)
                .header("Authorization", "Bearer valid")).andExpect(status().isOk()).andReturn();
        assertEquals(users.findByFirebaseUid("alice").orElseThrow().getUsername(),
                page.getModelAndView().getModel().get("username"));
        mvc.perform(get("/maintain/api/groomers").session(cookie).header("Authorization", "Bearer invalid")).andExpect(status().isUnauthorized());
        mvc.perform(get("/maintain/api/groomers").session(cookie).header("Authorization", "Bearer valid")).andExpect(status().isForbidden());
    }
    @Test void rejectsUnownedPetNumericBypassStaleQuoteAndPausedServices() throws Exception {
        mvc.perform(post("/Appointment/api/quote").header("Authorization", "Bearer valid").contentType(MediaType.APPLICATION_JSON)
                .content("{\"petId\":1,\"serviceIds\":[1]}" )).andExpect(status().isBadRequest());
        mvc.perform(post("/Appointment/api/quote").header("Authorization", "Bearer valid").contentType(MediaType.APPLICATION_JSON)
                .content(body().replace("-pet", "foreign-pet"))).andExpect(status().isNotFound());
        send("/Appointment/api/quote"); price = 190000;
        mvc.perform(post("/Appointment/api/appointments").header("Authorization", "Bearer valid").contentType(MediaType.APPLICATION_JSON).content(body()))
                .andExpect(status().isConflict());
        verify(firebase).remove(startsWith("petBookings/alice/-pet/spring_")); assertEquals(0, appointments.count());
        active = false;
        mvc.perform(post("/Appointment/api/quote").header("Authorization", "Bearer valid").contentType(MediaType.APPLICATION_JSON).content(body()))
                .andExpect(status().isBadRequest());
    }
    @Test void missingAdminWriteFailsClosedAndNeverCreatesSqlBooking() throws Exception {
        doThrow(new ApiException(503, "Firebase unavailable")).when(firebase).write(anyString(), any());
        mvc.perform(post("/Appointment/api/appointments").header("Authorization", "Bearer valid").contentType(MediaType.APPLICATION_JSON).content(body()))
                .andExpect(status().isServiceUnavailable());
        assertEquals(0, appointments.count()); verify(firebase).remove(startsWith("petBookings/alice/-pet/spring_"));
    }
    @Test void emailCollisionCannotAutomaticallyTakeOverLegacyAccount() throws Exception {
        User legacy = new User("existing", "old-password", 1); legacy.setEmail("alice@pawpal.test"); users.save(legacy);
        mvc.perform(get("/appointment-system/api/auth/me").header("Authorization", "Bearer valid")).andExpect(status().isConflict());
        assertNull(users.findByUsername("existing").getFirebaseUid());
    }
    @Test void registrationCannotClaimFirebaseUidAndLinkedUsersCannotUseLegacyCookies() throws Exception {
        mvc.perform(post("/appointment-system/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"attacker\",\"password\":\"password123\",\"email\":\"attacker@pawpal.test\",\"firebaseUid\":\"alice\"}"))
                .andExpect(status().isOk());
        assertNull(users.findByUsername("attacker").getFirebaseUid());
        mvc.perform(get("/appointment-system/api/auth/me").header("Authorization", "Bearer valid")).andExpect(status().isOk());
        User linked = users.findByFirebaseUid("alice").orElseThrow();
        MockHttpSession cookie = new MockHttpSession(); cookie.setAttribute("user", linked.getUsername());
        mvc.perform(get("/appointment-system/api/auth/me").session(cookie)).andExpect(status().isUnauthorized());
    }
    @Test void onlineProfileRequiresVerifiedTlsAndDedicatedScope() {
        var env = new org.springframework.mock.env.MockEnvironment()
                .withProperty("spring.datasource.url", "jdbc:mysql://example.test/demo?forceConnectionTimeZoneToSession=true")
                .withProperty("spring.jpa.hibernate.ddl-auto", "validate")
                .withProperty("pawpal.firebase.booking-scope", "team");
        var check = com.cpt202.appointment_system.AppointmentSystemApplication.onlineDatabaseCheck(env);
        assertThrows(IllegalStateException.class, () -> check.postProcessBeanFactory(null));
        env.setProperty("spring.datasource.url", env.getProperty("spring.datasource.url") + "&sslMode=VERIFY_IDENTITY");
        check.postProcessBeanFactory(null);
        env.setProperty("pawpal.firebase.booking-scope", "legacy");
        assertThrows(IllegalStateException.class, () -> check.postProcessBeanFactory(null));
    }
    @Test void rolledBackLockConflictReleasesOnlyItsOwnReservation() {
        User user = new User(); user.setFirebaseUid("alice");
        BookingForm form = new BookingForm(); form.setFirebasePetId("-pet");
        assertThrows(org.springframework.dao.CannotAcquireLockException.class, () ->
            guards.reserved(user, form, path -> {
                throw new org.springframework.dao.CannotAcquireLockException("lock wait timeout");
            }));
        verify(firebase).remove(startsWith("petBookings/alice/-pet/spring_"));
    }
    @Test void uncertainCommitKeepsReservationUntilReconciled() {
        User user = new User(); user.setFirebaseUid("alice");
        BookingForm form = new BookingForm(); form.setFirebasePetId("-pet");
        assertThrows(org.springframework.transaction.TransactionSystemException.class, () ->
            guards.reserved(user, form, path -> {
                throw new org.springframework.transaction.TransactionSystemException("commit outcome unknown");
            }));
        verify(firebase).write(startsWith("petBookings/alice/-pet/spring_"), any());
        verify(firebase, never()).remove(anyString());
    }
    @Test void onlyLeaseWinnerReadsBookingTreeAndFailuresKeepGuards() {
        org.springframework.test.util.ReflectionTestUtils.setField(guards, "enabled", true);
        try {
            when(firebase.claimReconciliation(anyString(), anyLong())).thenReturn(false, true)
                    .thenThrow(new ApiException(503, "unavailable"));
            when(firebase.read("petBookings")).thenReturn(json.createObjectNode());
            guards.scheduledReconciliation();
            verify(firebase, never()).read("petBookings");
            guards.scheduledReconciliation();
            guards.scheduledReconciliation();
            verify(firebase, times(1)).read("petBookings");
            verify(firebase, never()).remove(anyString());
        } finally { org.springframework.test.util.ReflectionTestUtils.setField(guards, "enabled", false); }
    }

    @Test void reconciliationRemovesOnlyOldAbandonedGuardsAndRetainsOpenOrFreshReservations() throws Exception {
        send("/Appointment/api/appointments");
        String path = appointments.findAll().get(0).getFirebaseLockKey();
        String lock = path.substring(path.lastIndexOf('/') + 1);
        long old = Instant.now().minusSeconds(900).toEpochMilli();
        when(firebase.read("petBookings")).thenReturn(json.valueToTree(Map.of("alice", Map.of("-pet", Map.of(
                lock, Map.of("createdAt", old), "spring_orphan", Map.of("createdAt", old),
                "spring_new", Map.of("createdAt", Instant.now().toEpochMilli()), "external_index", true)))));
        org.springframework.test.util.ReflectionTestUtils.setField(guards, "enabled", true);
        try { guards.reconcile(); }
        finally { org.springframework.test.util.ReflectionTestUtils.setField(guards, "enabled", false); }
        verify(firebase).remove("petBookings/alice/-pet/spring_orphan");
        verify(firebase, never()).remove(path);
        verify(firebase, never()).remove("petBookings/alice/-pet/spring_new");
        verify(firebase, never()).remove("petBookings/alice/-pet/external_index");
    }
    @Test void reconciliationNeverHoldsSqlTransactionDuringFirebaseIo() throws Exception {
        long old = Instant.now().minusSeconds(900).toEpochMilli();
        when(firebase.read("petBookings")).thenAnswer(call -> {
            assertFalse(org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive());
            return json.valueToTree(Map.of("alice", Map.of("-pet", Map.of("spring_orphan", Map.of("createdAt", old)))));
        });
        doAnswer(call -> {
            assertFalse(org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive());
            return null;
        }).when(firebase).remove("petBookings/alice/-pet/spring_orphan");
        org.springframework.test.util.ReflectionTestUtils.setField(guards, "enabled", true);
        try { guards.reconcile(); }
        finally { org.springframework.test.util.ReflectionTestUtils.setField(guards, "enabled", false); }
        verify(firebase).remove("petBookings/alice/-pet/spring_orphan");
    }
    @Test void scopedBackendNeverCleansReservationsFromAnotherDatabase() throws Exception {
        org.springframework.test.util.ReflectionTestUtils.setField(guards, "bookingScope", "machine-a");
        org.springframework.test.util.ReflectionTestUtils.setField(guards, "enabled", true);
        try {
            send("/Appointment/api/appointments");
            String live = appointments.findAll().get(0).getFirebaseLockKey();
            assertTrue(live.contains("/spring_machine-a_"));
            long old = Instant.now().minusSeconds(900).toEpochMilli();
            when(firebase.read("petBookings")).thenReturn(json.valueToTree(Map.of("alice", Map.of("-pet", Map.of(
                    "spring_machine-a_orphan", Map.of("createdAt", old),
                    "spring_machine-b_active", Map.of("createdAt", old),
                    "spring_legacy", Map.of("createdAt", old))))));
            guards.reconcile();
            verify(firebase).remove("petBookings/alice/-pet/spring_machine-a_orphan");
            verify(firebase, never()).remove("petBookings/alice/-pet/spring_machine-b_active");
            verify(firebase, never()).remove("petBookings/alice/-pet/spring_legacy");
            verify(firebase, never()).remove(live);
        } finally {
            org.springframework.test.util.ReflectionTestUtils.setField(guards, "bookingScope", "legacy");
            org.springframework.test.util.ReflectionTestUtils.setField(guards, "enabled", false);
        }
    }
    @Test void legacyBackendAlsoLeavesNewScopedReservationsUntouched() throws Exception {
        long old = Instant.now().minusSeconds(900).toEpochMilli();
        when(firebase.read("petBookings")).thenReturn(json.valueToTree(Map.of("alice", Map.of("-pet", Map.of(
                "spring_machine-b_active", Map.of("createdAt", old), "spring_abandoned", Map.of("createdAt", old))))));
        org.springframework.test.util.ReflectionTestUtils.setField(guards, "enabled", true);
        try { guards.reconcile(); }
        finally { org.springframework.test.util.ReflectionTestUtils.setField(guards, "enabled", false); }
        verify(firebase).remove("petBookings/alice/-pet/spring_abandoned");
        verify(firebase, never()).remove("petBookings/alice/-pet/spring_machine-b_active");
    }
}
