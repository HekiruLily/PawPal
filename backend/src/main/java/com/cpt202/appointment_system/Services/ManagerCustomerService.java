package com.cpt202.appointment_system.Services;

import com.cpt202.appointment_system.Common.ApiException;
import com.cpt202.appointment_system.Models.ManagerCustomerForm;
import com.cpt202.appointment_system.Models.User;
import com.cpt202.appointment_system.Repositories.AppointmentRepo;
import com.cpt202.appointment_system.Repositories.UserRepo;
import com.cpt202.appointment_system.Utils.TextUtil;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import javax.persistence.EntityManager;
import javax.persistence.LockModeType;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import static com.cpt202.appointment_system.Common.ApiException.require;

@Service
public class ManagerCustomerService {
    private static final Logger log = LoggerFactory.getLogger(ManagerCustomerService.class);
    private final UserRepo users;
    private final AppointmentRepo appointments;
    private final ManagerPetService pets;
    private final BookingService booking;
    private final FirebaseService firebase;
    private final EntityManager entities;
    private final ObjectMapper json;
    private final TransactionTemplate writes;

    public ManagerCustomerService(UserRepo users, AppointmentRepo appointments, ManagerPetService pets,
                                  BookingService booking, FirebaseService firebase, EntityManager entities,
                                  ObjectMapper json, PlatformTransactionManager transactionManager) {
        this.users = users;
        this.appointments = appointments;
        this.pets = pets;
        this.booking = booking;
        this.firebase = firebase;
        this.entities = entities;
        this.json = json;
        this.writes = new TransactionTemplate(transactionManager);
        this.writes.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    }

    public record Summary(int uid, String username, String firebaseUid, String name, String email,
                          String phoneNumber, String address, String imageURL, String role, Instant archivedAt) {}
    public record Detail(int uid, String username, String name, String email, String phoneNumber, String address,
                         String imageURL, Instant registrationTime, String kind, Instant archivedAt, String version) {}

    public List<Summary> list(String query, boolean archived) {
        require(query == null || query.length() <= 100, "Từ khóa tối đa 100 ký tự.");
        List<User> customers = archived ? users.findByTypeAndArchivedAtIsNotNull(0) : users.findByTypeAndArchivedAtIsNull(0);
        return customers.stream().filter(user -> matches(user, query))
                .sorted(Comparator.comparing((User user) -> TextUtil.search(displayName(user))).thenComparing(User::getUid))
                .map(user -> new Summary(user.getUid(), publicUsername(user), user.getFirebaseUid(), displayName(user),
                        email(user), user.getPhoneNumber(), user.getAddress(), user.getImageURL(), "customer", user.getArchivedAt()))
                .toList();
    }

    static boolean matches(User user, String query) {
        String q = TextUtil.search(query);
        String contact = String.join(" ", displayName(user), Objects.toString(publicUsername(user), ""),
                Objects.toString(email(user), ""), Objects.toString(user.getPhoneNumber(), ""));
        if (TextUtil.search(contact).contains(q)) return true;
        String digits = q.replaceAll("[^0-9]", "");
        return !digits.isEmpty() && q.matches("[+0-9() .-]+")
                && Objects.toString(user.getPhoneNumber(), "").replaceAll("[^0-9]", "").contains(digits);
    }

    public Detail detail(int uid) {
        User user = customer(uid);
        return user.getFirebaseUid() == null ? sqlDetail(user)
                : firebaseDetail(user, firebase.readVersioned(profilePath(user)));
    }

    public List<ManagerPetService.Summary> pets(int uid) {
        return pets.forCustomer(customer(uid));
    }

    public BookingService.CustomerHistory history(int uid, int page, int size) {
        if (!users.existsByUidAndType(uid, 0)) throw notFound();
        return booking.customerHistory(uid, page, size);
    }

    public Detail create(User manager, ManagerCustomerForm form) {
        String key = manager.getUid() + ":" + form.requestId();
        String fingerprint = fingerprint(form.name(), form.phoneNumber(), form.email(), form.address());
        try {
            return writes.execute(tx -> users.findByCustomerCreationKey(key)
                    .map(user -> replay(user, fingerprint)).orElseGet(() -> createContact(form, key, fingerprint)));
        } catch (DataIntegrityViolationException collision) {
            // The losing INSERT has rolled back. Read the committed result or conflicting contact.
            Optional<User> existing = users.findByCustomerCreationKey(key);
            if (existing.isPresent()) return replay(existing.get(), fingerprint);
            checkEmail(form.email(), null);
            throw collision;
        }
    }

    private Detail createContact(ManagerCustomerForm form, String key, String fingerprint) {
        checkEmail(form.email(), null);
        User user = new User("contact_" + UUID.randomUUID().toString().replace("-", ""), "!CONTACT_ONLY!", 0);
        user.setContactOnly(true);
        user.setCustomerCreationKey(key);
        user.setCustomerCreationFingerprint(fingerprint);
        user.setRegistrationTime(Timestamp.from(Instant.now()));
        assignContact(user, form);
        user.setContactEmail(emptyToNull(form.email()));
        return sqlDetail(users.saveAndFlush(user));
    }

    private Detail replay(User user, String fingerprint) {
        if (!Objects.equals(user.getCustomerCreationFingerprint(), fingerprint))
            throw new ApiException(409, "CUSTOMER_REQUEST_REUSED", "Mã yêu cầu đã được dùng cho thông tin khác.");
        return sqlDetail(user);
    }

    public Detail update(int uid, ManagerCustomerForm form) {
        User user = customer(uid);
        try {
            return user.getFirebaseUid() == null ? writes.execute(tx -> updateSql(uid, form)) : updateFirebase(user, form);
        } catch (DataIntegrityViolationException collision) {
            if (form.includesEmail()) checkEmail(form.email(), uid);
            throw collision;
        }
    }

    private Detail updateSql(int uid, ManagerCustomerForm form) {
        User user = lockedCustomer(uid);
        requireActive(user);
        if (user.getFirebaseUid() != null || !Objects.equals(sqlVersion(user), form.version())) throw versionConflict();
        if (form.includesEmail()) {
            require(Boolean.TRUE.equals(user.getContactOnly()), "Email đăng nhập chỉ có thể được cập nhật bởi chủ tài khoản.");
            checkEmail(form.email(), uid);
            user.setContactEmail(emptyToNull(form.email()));
        }
        assignContact(user, form);
        return sqlDetail(user);
    }

    private Detail updateFirebase(User user, ManagerCustomerForm form) {
        requireActive(user);
        require(!form.includesEmail(), "Email đăng nhập chỉ có thể được cập nhật bởi chủ tài khoản.");
        String path = profilePath(user);
        var original = firebase.readVersioned(path);
        if (!usable(original) || !Objects.equals(original.etag(), form.version())) throw versionConflict();

        // Commit the retry marker before RTDB changes. Both the write and a retry serialize with archive.
        int uid = user.getUid();
        writes.executeWithoutResult(tx -> {
            User locked = lockedCustomer(uid);
            requireSameActiveLink(locked, path);
            locked.setCustomerProjectionPending(true);
        });
        return writes.execute(tx -> {
            User locked = lockedCustomer(uid);
            requireSameActiveLink(locked, path);
            if (!Boolean.TRUE.equals(locked.getCustomerProjectionPending())) throw versionConflict();
            ObjectNode next = original.data().deepCopy();
            next.put("name", form.name()).put("address", form.address());
            if (form.phoneNumber().isEmpty()) next.remove("phoneNumber");
            else next.put("phoneNumber", form.phoneNumber());
            if (!firebase.writeIfCurrent(path, next, original.etag())) throw versionConflict();
            var saved = firebase.readVersioned(path);
            if (!usable(saved)) throw new ApiException(503, "Chưa xác nhận được hồ sơ vừa lưu. Hãy tải lại hồ sơ.");
            applyProjection(locked, saved.data());
            return firebaseDetail(locked, saved);
        });
    }

    @Scheduled(fixedDelayString = "${pawpal.customers.projection-retry-ms:60000}",
            initialDelayString = "${pawpal.customers.projection-retry-ms:60000}")
    public void retryCustomerProjections() {
        List<Integer> pending = users.findPendingCustomerProjections(PageRequest.of(0, 20,
                org.springframework.data.domain.Sort.by("uid")));
        for (Integer uid : pending) {
            try {
                writes.executeWithoutResult(tx -> {
                    User user = lockedCustomer(uid);
                    if (!Boolean.TRUE.equals(user.getCustomerProjectionPending())) return;
                    var current = firebase.readVersioned(profilePath(user));
                    if (usable(current)) applyProjection(user, current.data());
                    else user.setCustomerProjectionPending(false);
                });
            } catch (ApiException | org.springframework.dao.DataAccessException e) {
                log.debug("Customer profile projection will be retried", e);
            }
        }
    }

    public void archive(int uid, User manager) {
        writes.executeWithoutResult(tx -> {
            User user = lockedCustomer(uid);
            if (user.getArchivedAt() != null) return;
            Instant now = Instant.now();
            if (appointments.countOpenForCustomer(uid, Timestamp.from(now)) > 0)
                throw new ApiException(409, "CUSTOMER_OPEN_APPOINTMENTS", "Khách còn lịch hẹn đang xử lý hoặc sắp tới.");
            user.setArchivedAt(now);
            user.setArchivedBy(manager.getUid());
        });
    }

    private User customer(int uid) {
        return users.findById(uid).filter(ManagerCustomerService::isCustomer).orElseThrow(ManagerCustomerService::notFound);
    }

    private User lockedCustomer(int uid) {
        User user = users.lockByUid(uid).orElseThrow(ManagerCustomerService::notFound);
        entities.refresh(user, LockModeType.PESSIMISTIC_WRITE);
        if (!isCustomer(user)) throw notFound();
        return user;
    }

    private static boolean isCustomer(User user) {
        return Integer.valueOf(0).equals(user.getType());
    }

    private static void requireSameActiveLink(User user, String path) {
        requireActive(user);
        if (user.getFirebaseUid() == null || !path.equals(profilePath(user))) throw versionConflict();
    }

    private static void requireActive(User user) {
        if (user.getArchivedAt() != null)
            throw new ApiException(409, "CUSTOMER_ARCHIVED", "Hồ sơ khách hàng đã được lưu trữ.");
    }

    private void checkEmail(String email, Integer uid) {
        if (email.isEmpty()) return;
        users.findByContactEmail(email).filter(user -> !Objects.equals(user.getUid(), uid))
                .or(() -> users.findByEmail(email).filter(user -> isCustomer(user) && !Objects.equals(user.getUid(), uid)))
                .ifPresent(user -> {
                    throw new ApiException(409, "CUSTOMER_EMAIL_EXISTS", "Email đã có trong hồ sơ khách hàng.",
                            Map.of("uid", user.getUid()));
                });
    }

    private static void assignContact(User user, ManagerCustomerForm form) {
        user.setName(form.name());
        user.setPhoneNumber(emptyToNull(form.phoneNumber()));
        user.setAddress(emptyToNull(form.address()));
    }

    private static void applyProjection(User user, JsonNode profile) {
        user.setName(profile.path("name").asText(displayName(user)));
        user.setPhoneNumber(profile.path("phoneNumber").textValue());
        user.setAddress(profile.path("address").textValue());
        user.setCustomerProjectionPending(false);
    }

    private Detail sqlDetail(User user) {
        return detail(user, displayName(user), user.getPhoneNumber(), user.getAddress(), sqlVersion(user));
    }

    private static Detail firebaseDetail(User user, FirebaseService.VersionedValue value) {
        if (value == null) throw new ApiException(503, "Chưa tải được hồ sơ Firebase.");
        if (!usable(value)) {
            return detail(user, displayName(user), user.getPhoneNumber(), user.getAddress(), null);
        }
        JsonNode profile = value.data();
        return detail(user, profile.path("name").asText(displayName(user)), profile.path("phoneNumber").textValue(),
                profile.path("address").textValue(), value.etag());
    }

    private static Detail detail(User user, String name, String phone, String address, String version) {
        String kind = user.getFirebaseUid() != null ? "firebase" : Boolean.TRUE.equals(user.getContactOnly()) ? "contact" : "legacy";
        String username = "legacy".equals(kind) ? user.getUsername() : null;
        return new Detail(user.getUid(), username, name, email(user), phone, address, user.getImageURL(),
                user.getRegistrationTime() == null ? null : user.getRegistrationTime().toInstant(), kind, user.getArchivedAt(), version);
    }

    private String sqlVersion(User user) {
        return fingerprint(user.getUid(), user.getName(), user.getPhoneNumber(), user.getAddress(), email(user), user.getArchivedAt());
    }

    private String fingerprint(Object... values) {
        try {
            byte[] snapshot = json.valueToTree(Arrays.asList(values)).toString().getBytes(StandardCharsets.UTF_8);
            return Base64.getUrlEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(snapshot));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is unavailable", e);
        }
    }

    private static boolean usable(FirebaseService.VersionedValue value) {
        return value != null && value.etag() != null && value.data() != null && value.data().isObject();
    }

    private static String profilePath(User user) { return "users/" + FirebaseService.key(user.getFirebaseUid()); }
    private static String displayName(User user) { return Objects.toString(user.getName(), Objects.toString(user.getUsername(), "")); }
    private static String publicUsername(User user) { return Boolean.TRUE.equals(user.getContactOnly()) ? null : user.getUsername(); }
    private static String email(User user) { return Boolean.TRUE.equals(user.getContactOnly()) ? user.getContactEmail() : user.getEmail(); }
    private static String emptyToNull(String value) { return value.isEmpty() ? null : value; }
    private static ApiException notFound() { return new ApiException(404, "Không tìm thấy khách hàng."); }
    private static ApiException versionConflict() {
        return new ApiException(409, "CUSTOMER_VERSION_CONFLICT", "Hồ sơ khách đã thay đổi. Hãy tải lại trước khi lưu.");
    }
}
