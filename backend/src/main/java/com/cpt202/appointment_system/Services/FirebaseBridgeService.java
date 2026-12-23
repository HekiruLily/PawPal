package com.cpt202.appointment_system.Services;

import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import com.fasterxml.jackson.databind.JsonNode;
import com.cpt202.appointment_system.Common.ApiException;
import com.cpt202.appointment_system.Models.*;
import com.cpt202.appointment_system.Repositories.*;
import static com.cpt202.appointment_system.Common.ApiException.require;

/** Firebase is the master catalog; SQL rows are links/snapshots for booking, not a second editable catalog. */
@Service
public class FirebaseBridgeService {
    public static final String REQUEST_USER = "pawpal.firebase.user";
    private final FirebaseService firebase;
    private final UserRepo users;
    private final PetRepo pets;
    private final ServiceTypeRepo services;
    private final org.springframework.transaction.support.TransactionTemplate transactions;
    // Bound memory while serializing concurrent first requests from the same mobile account.
    private final Object[] accountLocks = java.util.stream.Stream.generate(Object::new).limit(64).toArray(Object[]::new);
    public FirebaseBridgeService(FirebaseService firebase, UserRepo users, PetRepo pets, ServiceTypeRepo services, org.springframework.transaction.PlatformTransactionManager transactionManager) {
        this.firebase = firebase; this.users = users; this.pets = pets; this.services = services;
        this.transactions = new org.springframework.transaction.support.TransactionTemplate(transactionManager);
    }
    public User authenticate(String token) {
        var snapshot = new java.util.concurrent.atomic.AtomicReference<User>();
        FirebaseService.AuthenticatedAccount authenticated = firebase.authenticate(token,
                uid -> snapshot.set(users.findByFirebaseUid(uid).orElse(null)));
        FirebaseService.Identity identity = authenticated.identity();
        String uid = FirebaseService.key(identity.uid());
        Map<String, JsonNode> account = authenticated.data();
        boolean manager = "manager".equals(account.get("roles/" + uid).asText());
        JsonNode profile = account.get("users/" + uid);
        // Fresh Firebase authorization + a single SQL read; unchanged profiles need no write transaction.
        User existing = snapshot.get();
        if (existing != null && Objects.equals(existing.getEmail(), identity.email().toLowerCase(Locale.ROOT))
                && Objects.equals(existing.getType(), manager ? 1 : 0)
                && Objects.equals(existing.getName(), profile.path("name").asText(identity.email()))
                && Objects.equals(existing.getPhoneNumber(), profile.path("phoneNumber").asText(null))
                && Objects.equals(existing.getAddress(), profile.path("address").asText(null))) return existing;
        synchronized (accountLocks[Math.floorMod(uid.hashCode(), accountLocks.length)]) {
            return transactions.execute(status -> syncAccount(identity, uid, manager, profile));
        }
    }
    private User syncAccount(FirebaseService.Identity identity, String uid, boolean manager, JsonNode profile) {
        User user = users.lockByFirebaseUid(uid).orElse(null);
        if (user == null) {
            // Never merge by email alone: an existing SQL account must be linked by an administrator.
            if (users.existsByEmail(identity.email().toLowerCase(Locale.ROOT)))
                throw new ApiException(409, "Email đã có tài khoản SQL chưa liên kết. Cần quản trị viên gắn Firebase UID.");
            user = new User("fb_" + UUID.nameUUIDFromBytes(uid.getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString().replace("-", ""),
                    "!FIREBASE_ONLY!", 0);
            user.setFirebaseUid(uid); user.setRegistrationTime(Timestamp.from(Instant.now()));
        }
        user.setEmail(identity.email().toLowerCase(Locale.ROOT)); user.setType(manager ? 1 : 0);
        if (!Boolean.TRUE.equals(user.getCustomerProjectionPending())) {
            user.setName(profile.path("name").asText(identity.email()));
            user.setPhoneNumber(profile.path("phoneNumber").asText(null));
            user.setAddress(profile.path("address").asText(null));
        }
        return users.saveAndFlush(user);
    }
    public record Selection(JsonNode pet, Map<String, JsonNode> services) {}
    public Selection prepare(User user, BookingForm form) {
        return prepare(user, form, null);
    }
    Selection prepare(User user, BookingForm form, Runnable readSchedule) {
        if (user.getFirebaseUid() == null) {
            require(form.getFirebasePetId() == null && form.getFirebaseServiceIds() == null, "Đăng nhập Firebase để dùng hồ sơ này.");
            return null;
        }
        String uid = FirebaseService.key(user.getFirebaseUid()), petId = FirebaseService.key(form.getFirebasePetId());
        List<String> ids = form.getFirebaseServiceIds();
        require(ids != null && !ids.isEmpty() && ids.size() <= 20 && new HashSet<>(ids).size() == ids.size(), "Chọn từ 1 đến 20 dịch vụ, không trùng.");
        List<String> paths = new ArrayList<>(); String petPath = "pets/" + uid + "/" + petId;
        paths.add(petPath);
        for (String id : ids) paths.add("services/" + FirebaseService.key(id));
        Map<String, JsonNode> data = readSchedule == null ? firebase.readMany(paths)
                : firebase.readMany(paths, readSchedule);
        JsonNode pet = data.get(petPath);
        if (pet.isNull() || !uid.equals(pet.path("ownerId").asText())) throw new ApiException(404, "Không tìm thấy thú cưng của bạn.");
        Set<String> members = new LinkedHashSet<>();
        for (String id : ids) members.addAll(packageMembers(id, data.get("services/" + id)));
        List<String> missing = members.stream().map(id -> "services/" + id).filter(path -> !data.containsKey(path)).toList();
        data.putAll(firebase.readMany(missing));
        Selection selection = new Selection(pet, data);
        preview(form, selection); // Validate all members before acquiring SQL schedule locks.
        return selection;
    }
    public Pet lockPet(User user, BookingForm form) {
        String key = FirebaseService.key(user.getFirebaseUid()) + "/" + FirebaseService.key(form.getFirebasePetId());
        return pets.lockByFirebaseKey(key).orElseGet(Pet::new);
    }
    /** Apply an already validated request snapshot. No network I/O under SQL locks. */
    public List<ServiceType> selection(User user, BookingForm form, Selection prepared) {
        return prepared == null ? null : selection(user, form, prepared, lockPet(user, form));
    }
    public List<ServiceType> selection(User user, BookingForm form, Selection prepared, Pet pet) {
        return selection(user, form, prepared, pet, null);
    }
    public List<ServiceType> selection(User user, BookingForm form, Selection prepared, Pet pet, ServiceType linkedService) {
        if (prepared == null) return null;
        String uid = FirebaseService.key(user.getFirebaseUid()), petId = FirebaseService.key(form.getFirebasePetId());
        JsonNode source = prepared.pet();
        pet.setFirebaseKey(uid + "/" + petId); pet.setUser(user); pet.setDeleted(false);
        pet.setName(text(source, "name", 40)); pet.setType(text(source, "species", 50)); pet.setSize(text(source, "size", 10));
        pet.setBreed(source.path("breed").asText("")); pet.setAge(source.path("age").asInt()); pet.setGender(source.path("gender").asText(""));
        pet.setNotes(source.path("notes").asText("")); pet.setImageURL(source.path("imageURL").asText(""));
        form.setPetId(pets.saveAndFlush(pet).getPid());
        Map<String, ServiceType> linked = new HashMap<>();
        List<String> keys = prepared.services().keySet().stream().filter(path -> path.startsWith("services/"))
                .map(path -> path.substring("services/".length())).toList();
        if (linkedService != null) linked.put(linkedService.getFirebaseKey(), linkedService);
        else services.findByFirebaseKeyIn(keys).forEach(service -> linked.put(service.getFirebaseKey(), service));
        List<Integer> ids = new ArrayList<>();
        List<ServiceType> selected = new ArrayList<>();
        for (String id : form.getFirebaseServiceIds().stream().sorted().toList()) {
            ServiceType service = syncService(id, prepared.services(), linked);
            selected.add(service); ids.add(service.getSid());
        }
        form.setServiceIds(ids);
        return selected;
    }
    private ServiceType syncService(String id, Map<String, JsonNode> data, Map<String, ServiceType> linked) {
        ServiceType service = linked.computeIfAbsent(id, key -> new ServiceType());
        readService(service, id, data.get("services/" + id));
        Set<Integer> included = new HashSet<>();
        for (String child : packageMembers(id, data.get("services/" + id))) included.add(syncService(child, data, linked).getSid());
        if (!service.getPackageItems().equals(included)) { service.getPackageItems().clear(); service.getPackageItems().addAll(included); }
        return services.save(service);
    }
    private void readService(ServiceType service, String id, JsonNode data) {
        service.setFirebaseKey(id); service.setServiceName(text(data, "name", 60)); service.setCategory(text(data, "category", 40));
        service.setBasicPrice(integer(data, "price", 1, 999999999)); service.setServiceTime(integer(data, "duration", 5, 600));
        service.setActive(true); service.setDescription(data.path("description").asText("")); service.setImageURL(data.path("imageURL").asText(""));
        service.setVeterinary("Sức khỏe".equals(service.getCategory()));
        service.setDiscountPercent(data.has("discountPercent") ? integer(data, "discountPercent", 0, 100) : 0);
        try {
            service.setPromotionStart(data.has("promotionStart") ? LocalDate.parse(data.get("promotionStart").asText()) : null);
            service.setPromotionEnd(data.has("promotionEnd") ? LocalDate.parse(data.get("promotionEnd").asText()) : null);
            if (service.getDiscountPercent() > 0)
                require(service.getPromotionStart() != null && service.getPromotionEnd() != null
                        && !service.getPromotionEnd().isBefore(service.getPromotionStart()), "Khoảng ngày ưu đãi không hợp lệ.");
        } catch (java.time.format.DateTimeParseException e) { throw new ApiException(400, "Ngày ưu đãi không hợp lệ."); }
    }
    /** Quote preview has no SQL writes and no schedule locks; create/edit re-read Firebase. */
    public List<ServiceType> preview(User user, BookingForm form) { return preview(form, prepare(user, form)); }
    public List<ServiceType> preview(BookingForm form, Selection prepared) {
        Map<String, JsonNode> data = prepared.services();
        List<String> ids = form.getFirebaseServiceIds();
        Set<String> covered = new HashSet<>(); List<ServiceType> selected = new ArrayList<>();
        for (String id : ids) {
            JsonNode source = data.get("services/" + id); ServiceType service = new ServiceType();
            require(!source.isNull() && source.path("active").asBoolean(false), "Dịch vụ không tồn tại hoặc đã tạm ngưng.");
            readService(service, id, source);
            require(covered.add(id), "Dịch vụ đã có trong gói trọn gói.");
            for (String childId : packageMembers(id, source)) {
                require(covered.add(childId), "Dịch vụ đã có trong gói trọn gói.");
                JsonNode child = data.get("services/" + childId);
                require(!child.isNull() && child.path("active").asBoolean(false), "Dịch vụ trong gói không tồn tại hoặc đã tạm ngưng.");
                require(packageMembers(childId, child).isEmpty(), "Không lồng gói dịch vụ.");
                ServiceType member = new ServiceType(); readService(member, childId, child);
                require(Objects.equals(service.getVeterinary(), member.getVeterinary()), "Gói không được trộn khám thú y với chăm sóc.");
            }
            selected.add(service);
        }
        return selected;
    }
    private List<String> packageMembers(String id, JsonNode data) {
        JsonNode members = data.path("packageItems");
        require(members.isMissingNode() || members.isObject(), "Danh sách dịch vụ trong gói không hợp lệ.");
        require(members.size() <= 20, "Gói tối đa 20 dịch vụ.");
        List<String> ids = new ArrayList<>();
        members.fields().forEachRemaining(entry -> {
            require(!entry.getKey().equals(id) && entry.getValue().isBoolean() && entry.getValue().booleanValue(), "Thành phần gói không hợp lệ.");
            ids.add(FirebaseService.key(entry.getKey()));
        });
        return ids;
    }
    private String text(JsonNode data, String field, int max) {
        JsonNode value = data.path(field); require(value.isTextual() && !value.asText().isBlank() && value.asText().length() <= max, "Dữ liệu Firebase không hợp lệ: " + field);
        return value.asText();
    }
    private int integer(JsonNode data, String field, int min, int max) {
        JsonNode value = data.path(field); require(value.isIntegralNumber() && value.canConvertToInt() && value.intValue() >= min && value.intValue() <= max, "Dữ liệu Firebase không hợp lệ: " + field);
        return value.intValue();
    }
}
