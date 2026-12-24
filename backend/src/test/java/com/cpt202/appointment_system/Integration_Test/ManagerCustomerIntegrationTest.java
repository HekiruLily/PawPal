package com.cpt202.appointment_system.Integration_Test;

import com.cpt202.appointment_system.Common.ApiException;
import com.cpt202.appointment_system.Common.ApiViews;
import com.cpt202.appointment_system.Models.*;
import com.cpt202.appointment_system.Repositories.*;
import com.cpt202.appointment_system.Services.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class ManagerCustomerIntegrationTest {
    private static final String USERS = "/maintain/api/users";
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired UserRepo users;
    @Autowired PetRepo pets;
    @Autowired AppointmentRepo appointments;
    @Autowired GroomerRepo groomers;
    @Autowired ServiceTypeRepo services;
    @Autowired NotificationRepo notifications;
    @Autowired PasswordResetRepo resets;
    @Autowired BookingService booking;
    @Autowired ManagerCustomerService customers;
    @Autowired LoginService login;
    @MockBean FirebaseService firebase;
    User manager;
    User customer;
    User other;

    @BeforeEach void setup() {
        notifications.deleteAll();
        resets.deleteAll();
        appointments.deleteAll();
        pets.deleteAll();
        services.deleteAll();
        groomers.deleteAll();
        users.deleteAll();
        manager = users.save(new User("manager", "unused", 1));
        customer = users.save(new User("customer", "unused", 0));
        other = users.save(new User("other", "unused", 0));
    }

    @Test void requiresManagerAndRejectsNonCustomerTargetsAndUnknownFields() throws Exception {
        String path = USERS + "/" + customer.getUid();
        for (String url : List.of(USERS, path, path + "/pets", path + "/appointments")) {
            mvc.perform(get(url)).andExpect(status().isUnauthorized());
            mvc.perform(get(url).session(session(customer))).andExpect(status().isForbidden());
        }
        mvc.perform(post(USERS).session(session(customer)).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isForbidden());
        mvc.perform(put(path).session(session(customer)).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isForbidden());
        mvc.perform(delete(path).session(session(customer))).andExpect(status().isForbidden());
        mvc.perform(get(USERS + "/" + manager.getUid()).session(session(manager))).andExpect(status().isNotFound());
        mvc.perform(delete(USERS + "/" + manager.getUid()).session(session(manager))).andExpect(status().isNotFound());
        mvc.perform(get("/customer/manager/customerList/view").param("uid", manager.getUid().toString())
                .session(session(manager))).andExpect(status().isNotFound());
        for (String field : List.of("role", "type", "password", "firebaseUid", "archivedAt")) {
            mvc.perform(post(USERS).session(session(manager)).contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(Map.of(field, "x")))).andExpect(status().isBadRequest());
        }
    }

    @Test void createsOnceSearchesAndVersionsAtCounterProfiles() throws Exception {
        Map<String, String> form = Map.of("requestId", "create-customer-abc", "name", "Đặng Thị Hòa",
                "email", "counter@example.test", "phoneNumber", "090 123 4567", "address", "Quận 1");
        JsonNode created = data(create(form).andExpect(status().isOk()).andExpect(jsonPath("$.data.kind").value("contact")));
        int uid = created.path("uid").asInt();
        create(form).andExpect(jsonPath("$.data.uid").value(uid));
        create(Map.of("requestId", "create-customer-abc", "name", "Khác", "phoneNumber", "0909999999"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("CUSTOMER_REQUEST_REUSED"));
        create(Map.of("requestId", "another-customer-01", "name", "Khác", "email", "counter@example.test"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.data.uid").value(uid));
        for (String query : List.of("dang thi hoa", "counter@example.test", "0901234567")) {
            mvc.perform(get(USERS).param("q", query).session(session(manager)))
                    .andExpect(jsonPath("$.data[0].uid").value(uid)).andExpect(jsonPath("$.data.length()").value(1));
        }
        User stored = users.findById(uid).orElseThrow();
        assertNull(stored.getEmail());
        assertNull(login.findAccount(stored.getUsername()));
        assertEquals(2, login.authenticate(stored.getUsername(), "unused").code());
        User registration = new User("counter-registered", "suitable-password", 0);
        registration.setEmail("counter@example.test");
        assertEquals(3, login.registerUser(registration));

        String version = created.path("version").asText();
        Map<String, String> update = Map.of("name", "Hòa", "phoneNumber", "0904567890", "address", "Quận 3",
                "email", "new-contact@example.test", "version", version);
        change(uid, update).andExpect(status().isOk()).andExpect(jsonPath("$.data.name").value("Hòa"));
        change(uid, update).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("CUSTOMER_VERSION_CONFLICT"));
        create(form).andExpect(jsonPath("$.data.uid").value(uid));
        mvc.perform(delete(USERS + "/" + uid).session(session(manager))).andExpect(status().isOk());
        mvc.perform(delete(USERS + "/" + uid).session(session(manager))).andExpect(status().isOk());
        mvc.perform(get(USERS).param("q", "new-contact@example.test").session(session(manager)))
                .andExpect(jsonPath("$.data.length()").value(0));
        mvc.perform(get(USERS).param("archived", "true").session(session(manager)))
                .andExpect(jsonPath("$.data[0].uid").value(uid));
    }

    @Test void managerQueueOrdersBeforePagingAndCountsFilteredResults() throws Exception {
        Pet own = pet(customer, "Bơ", null, false);
        ServiceType service = services.save(new ServiceType("Tắm", 60, 180000));
        Groomer staff = groomer();
        Instant now = Instant.now();
        Appointment cancelled = visit(own, staff, service, now.plusSeconds(90000), "cancelled");
        Appointment confirmed = visit(own, staff, service, now.plusSeconds(3600), "accepted");
        Appointment later = visit(own, staff, service, now.plusSeconds(10000), "pending");
        Appointment first = visit(own, staff, service, now.plusSeconds(7200), "pending");
        Appointment expired = visit(own, staff, service, now.minusSeconds(5), "pending");
        Appointment done = visit(own, staff, service, now.minusSeconds(6000), "finished");
        Appointment rejected = visit(own, staff, service, now.minusSeconds(1000), "rejected");
        String url = "/maintain/api/appointments";
        var order = List.of(first, later, confirmed, done, rejected, cancelled, expired);
        for (int i = 0; i < order.size(); i++) {
            mvc.perform(get(url).param("includeTotal", "true").param("page", String.valueOf(i)).param("size", "1")
                    .session(session(manager))).andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(7))
                    .andExpect(jsonPath("$.data.items[0].aid").value(order.get(i).getAid()));
        }
        mvc.perform(get(url).param("includeTotal", "true").param("q", "tam").param("status", "pending")
                .param("size", "1").param("page", "1").session(session(manager)))
                .andExpect(jsonPath("$.data.total").value(2)).andExpect(jsonPath("$.data.items[0].aid").value(later.getAid()));
        mvc.perform(get(url).param("includeTotal", "true").session(session(customer))).andExpect(status().isForbidden());
    }

    @Test void historyPagesAndPetsStayInsideCustomerAndArchiveKeepsHistory() throws Exception {
        Pet own = pet(customer, "Bơ", null, false);
        pet(customer, "Đã xóa", null, true);
        Pet foreign = pet(other, "Miu", null, false);
        ServiceType service = services.save(new ServiceType("Tắm", 60, 180000));
        Groomer groomer = groomer();
        Instant old = Instant.now().minusSeconds(7200);
        Appointment first = visit(own, groomer, service, old, "finished");
        Appointment second = visit(own, groomer, service, old, "cancelled");
        visit(foreign, groomer, service, old.plusSeconds(180), "finished");
        Appointment upcoming = visit(own, groomer, service, Instant.now().plusSeconds(86400), "accepted");
        String path = USERS + "/" + customer.getUid();
        mvc.perform(get(path + "/pets").session(session(manager)))
                .andExpect(jsonPath("$.data.length()").value(1)).andExpect(jsonPath("$.data[0].petKey").value("sql:" + own.getPid()));
        mvc.perform(delete(path).session(session(manager))).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CUSTOMER_OPEN_APPOINTMENTS"));
        upcoming.setStatus("cancelled");
        appointments.saveAndFlush(upcoming);
        mvc.perform(delete(path).session(session(manager))).andExpect(status().isOk());
        assertEquals(manager.getUid(), users.findById(customer.getUid()).orElseThrow().getArchivedBy());
        mvc.perform(get(path + "/appointments").param("size", "2").session(session(manager)))
                .andExpect(jsonPath("$.data.items[0].aid").value(upcoming.getAid()))
                .andExpect(jsonPath("$.data.items[1].aid").value(second.getAid()))
                .andExpect(jsonPath("$.data.hasNext").value(true));
        mvc.perform(get(path + "/appointments").param("size", "2").param("page", "1").session(session(manager)))
                .andExpect(jsonPath("$.data.items[0].aid").value(first.getAid()))
                .andExpect(jsonPath("$.data.items[0].reference").value("PP-" + first.getAid()))
                .andExpect(jsonPath("$.data.items.length()").value(1))
                .andExpect(jsonPath("$.data.hasNext").value(false));
        mvc.perform(get(path + "/appointments").param("size", "51").session(session(manager))).andExpect(status().isBadRequest());
        mvc.perform(get("/maintain/api/users/" + manager.getUid() + "/appointments").session(session(manager)))
                .andExpect(status().isNotFound());
        mvc.perform(get(path + "/appointments").session(session(customer))).andExpect(status().isForbidden());
        mvc.perform(get("/Appointment/api/appointments").session(session(customer)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(3));
        ApiException error = assertThrows(ApiException.class, () -> booking.create(customer, form(own, groomer, service)));
        assertEquals("CUSTOMER_ARCHIVED", error.getCode());
        assertEquals(4, appointments.count());
    }

    @Test void firebasePetsUseOwnerPathAndProfileVersionAndPendingProjectionAreRespected() throws Exception {
        customer.setFirebaseUid("mobile-customer");
        customer.setEmail("mobile@example.test");
        users.saveAndFlush(customer);
        pet(customer, "Bản liên kết", "mobile-customer/app-pet", false);
        pet(customer, "Pet SQL", null, false);
        when(firebase.read("pets/mobile-customer")).thenReturn(json.readTree("""
                {"app-pet":{"ownerId":"mobile-customer","name":"Bé app","species":"Mèo"},
                "foreign":{"ownerId":"other","name":"Sai chủ","species":"Chó"}}
                """));
        String path = USERS + "/" + customer.getUid();
        mvc.perform(get(path + "/pets").session(session(manager))).andExpect(jsonPath("$.data.length()").value(2))
                .andExpect(jsonPath("$.data[0].petKey").value("firebase:mobile-customer:app-pet"));

        String firebasePath = "users/mobile-customer";
        String etag = "\"profile-1\"";
        JsonNode initial = json.readTree("{\"name\":\"Mobile\",\"email\":\"mobile@example.test\"}");
        JsonNode saved = json.readTree("{\"name\":\"Đã sửa\",\"email\":\"mobile@example.test\",\"phoneNumber\":\"0987654321\"}");
        AtomicReference<FirebaseService.VersionedValue> profile = new AtomicReference<>(new FirebaseService.VersionedValue(initial, etag));
        AtomicReference<Boolean> failRead = new AtomicReference<>(false);
        when(firebase.readVersioned(firebasePath)).thenAnswer(call -> {
            if (failRead.get()) throw new ApiException(503, "Firebase timeout");
            return profile.get();
        });
        when(firebase.writeIfCurrent(eq(firebasePath), any(), eq(etag))).thenAnswer(call -> {
            JsonNode update = call.getArgument(1);
            assertEquals("mobile@example.test", update.path("email").asText());
            profile.set(new FirebaseService.VersionedValue(saved, "\"profile-2\""));
            failRead.set(true);
            return true;
        });
        mvc.perform(get(path).session(session(manager))).andExpect(jsonPath("$.data.version").value(etag))
                .andExpect(jsonPath("$.data.username").doesNotExist());
        change(customer.getUid(), Map.of("name", "Đã sửa", "phoneNumber", "0987654321", "version", etag))
                .andExpect(status().isServiceUnavailable());
        assertEquals(Boolean.TRUE, users.findById(customer.getUid()).orElseThrow().getCustomerProjectionPending());
        failRead.set(false);
        customers.retryCustomerProjections();
        mvc.perform(get(USERS).param("q", "da sua").session(session(manager)))
                .andExpect(jsonPath("$.data[0].uid").value(customer.getUid()));
        change(customer.getUid(), Map.of("name", "Cũ", "version", etag))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("CUSTOMER_VERSION_CONFLICT"));
        verify(firebase, times(1)).writeIfCurrent(eq(firebasePath), any(), eq(etag));
    }

    @Test void archiveAndCreateAreSerializedForTheSameCustomer() throws Exception {
        Pet pet = pet(customer, "Bơ", null, false);
        Groomer groomer = groomer();
        ServiceType service = services.save(new ServiceType("Tắm", 60, 180000));
        var pool = Executors.newFixedThreadPool(2);
        var start = new CountDownLatch(1);
        try {
            var archive = pool.submit(() -> {
                start.await();
                try { customers.archive(customer.getUid(), manager); return "archived"; }
                catch (ApiException e) { return e.getCode(); }
            });
            var create = pool.submit(() -> {
                start.await();
                try { booking.create(customer, form(pet, groomer, service)); return "created"; }
                catch (ApiException e) { return e.getCode(); }
            });
            start.countDown();
            String a = archive.get(15, TimeUnit.SECONDS);
            String c = create.get(15, TimeUnit.SECONDS);
            if (a.equals("archived")) {
                assertEquals("CUSTOMER_ARCHIVED", c);
                assertEquals(0, appointments.count());
            } else {
                assertEquals("CUSTOMER_OPEN_APPOINTMENTS", a);
                assertEquals("created", c);
                assertEquals(1, appointments.count());
            }
        } finally {
            pool.shutdownNow();
        }
    }

    private ResultActions create(Map<String, String> body) throws Exception {
        return mvc.perform(post(USERS).session(session(manager)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(body)));
    }

    private ResultActions change(int uid, Map<String, String> body) throws Exception {
        return mvc.perform(put(USERS + "/" + uid).session(session(manager)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(body)));
    }

    private JsonNode data(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsString()).path("data");
    }

    private static MockHttpSession session(User u) {
        var session = new MockHttpSession();
        SessionService.bind(session, u);
        return session;
    }

    private Pet pet(User owner, String name, String firebaseKey, boolean deleted) {
        Pet pet = new Pet();
        pet.setUser(owner);
        pet.setName(name);
        pet.setType("Chó");
        pet.setSize("Vừa");
        pet.setAge(3);
        pet.setFirebaseKey(firebaseKey);
        pet.setDeleted(deleted);
        return pets.saveAndFlush(pet);
    }

    private Groomer groomer() {
        Groomer groomer = new Groomer();
        groomer.setName("Nhân viên");
        groomer.setGender("Nữ");
        groomer.setRank(1);
        groomer.setAcceptingAppointments(true);
        return groomers.saveAndFlush(groomer);
    }

    private Appointment visit(Pet pet, Groomer groomer, ServiceType service, Instant start, String status) {
        Appointment item = new Appointment();
        item.setUser(pet.getUser());
        item.setPet(pet);
        item.setGroomer(groomer);
        item.setServiceType(service);
        item.setStatus(status);
        item.setStartTime(Timestamp.from(start));
        item.setFinishTime(Timestamp.from(start.plusSeconds(3600)));
        item.setCreateTime(Timestamp.from(Instant.now()));
        item.setTotalprice(180000.0);
        return appointments.saveAndFlush(item);
    }

    private BookingForm form(Pet pet, Groomer groomer, ServiceType service) {
        BookingForm form = new BookingForm();
        form.setPetId(pet.getPid());
        form.setGroomerId(groomer.getGid());
        form.setServiceIds(List.of(service.getSid()));
        form.setStartTime(LocalDate.now(ApiViews.ZONE).plusDays(2).atTime(10, 0).atZone(ApiViews.ZONE).toOffsetDateTime());
        form.setExpectedTotal(180000L);
        form.setExpectedDuration(60);
        return form;
    }
}
