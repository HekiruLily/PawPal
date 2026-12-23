package com.cpt202.appointment_system.Services;

import com.cpt202.appointment_system.Common.ApiException;
import com.cpt202.appointment_system.Models.ManagerPetForm;
import com.cpt202.appointment_system.Models.Pet;
import com.cpt202.appointment_system.Models.User;
import com.cpt202.appointment_system.Repositories.PetRepo;
import com.cpt202.appointment_system.Utils.TextUtil;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import static com.cpt202.appointment_system.Common.ApiException.require;

@Service
public class ManagerPetService {
    private static final Logger log = LoggerFactory.getLogger(ManagerPetService.class);
    private static final Map<String, String> SPECIES = Map.of("Dog", "Chó", "Cat", "Mèo", "Other", "Khác");
    private static final Map<String, String> SIZES = Map.of("Small", "Nhỏ", "Medium", "Vừa", "Large", "Lớn");
    private static final Set<String> GENDERS = Set.of("Cái", "Đực", "Không rõ");

    private final FirebaseService firebase;
    private final PetRepo pets;
    private final ObjectMapper json;
    private final TransactionTemplate transactions;
    private final boolean firebaseEnabled;

    public ManagerPetService(FirebaseService firebase, PetRepo pets, ObjectMapper json,
                             PlatformTransactionManager transactionManager,
                             @Value("${pawpal.firebase.enabled:false}") boolean firebaseEnabled) {
        this.firebase = firebase;
        this.pets = pets;
        this.json = json;
        this.transactions = new TransactionTemplate(transactionManager);
        this.firebaseEnabled = firebaseEnabled;
    }

    public record Summary(String petKey, String name, String species, String ownerName, String imageURL) {}
    public record Detail(String petKey, String name, String species, String ownerName, String imageURL,
                         String breed, Integer age, String size, String gender, String notes, String version) {}
    public record Page(List<Summary> items, int page, int size, int total, boolean hasNext) {}

    private record FirebasePet(String uid, String petId, JsonNode data) {
        String key() { return "firebase:" + uid + ":" + petId; }
        String ownerPath() { return "users/" + uid + "/name"; }
        Summary summary(String ownerName) {
            return new Summary(key(), data.path("name").asText(""), data.path("species").asText(""),
                    ownerName, data.path("imageURL").asText(""));
        }
    }

    private record Key(Integer sqlId, String uid, String petId) {
        static Key parse(String petKey) {
            String[] parts = petKey.split(":", -1);
            if (parts.length == 3 && parts[0].equals("firebase")) {
                return new Key(null, FirebaseService.key(parts[1]), FirebaseService.key(parts[2]));
            }
            if (parts.length == 2 && parts[0].equals("sql") && parts[1].matches("[1-9][0-9]{0,9}")) {
                try { return new Key(Integer.parseInt(parts[1]), null, null); }
                catch (NumberFormatException ignored) { /* Outside the SQL ID range. */ }
            }
            throw new ApiException(400, "Mã hồ sơ thú cưng không hợp lệ.");
        }
        String path() { return "pets/" + uid + "/" + petId; }
    }

    public Page list(String query, int page, int size) {
        require(query == null || query.length() <= 100, "Từ khóa tối đa 100 ký tự.");
        require(page >= 0 && size >= 1 && size <= 50, "Trang hoặc kích thước trang không hợp lệ.");
        String search = TextUtil.search(query);

        List<FirebasePet> firebasePets = readFirebasePets();
        Map<String, FirebasePet> firebaseByKey = new HashMap<>();
        for (FirebasePet pet : firebasePets) firebaseByKey.put(pet.key(), pet);
        Map<String, JsonNode> names = search.isEmpty() ? Map.of() : ownerNames(firebasePets);
        List<Summary> matching = new ArrayList<>();
        for (FirebasePet pet : firebasePets) {
            Summary summary = pet.summary(ownerName(names.get(pet.ownerPath())));
            if (matches(summary, search)) matching.add(summary);
        }
        for (Pet pet : pets.findActiveStandalonePets()) {
            Summary summary = sqlSummary(pet);
            if (matches(summary, search)) matching.add(summary);
        }
        matching.sort(summaryOrder());
        int start = (int) Math.min((long) page * size, matching.size());
        int end = Math.min(start + size, matching.size());
        List<Summary> items = matching.subList(start, end);
        if (search.isEmpty()) {
            List<FirebasePet> pagePets = items.stream().map(item -> firebaseByKey.get(item.petKey()))
                    .filter(Objects::nonNull).toList();
            Map<String, JsonNode> pageNames = ownerNames(pagePets);
            items = items.stream().map(item -> {
                FirebasePet pet = firebaseByKey.get(item.petKey());
                return pet == null ? item : pet.summary(ownerName(pageNames.get(pet.ownerPath())));
            }).toList();
        }
        return new Page(items, page, size, matching.size(), end < matching.size());
    }

    public Long countActivePets() {
        long sqlCount = pets.countActiveStandalonePets();
        if (!firebaseEnabled) return sqlCount;

        long started = System.nanoTime();
        try {
            int firebaseCount = readFirebasePets().size();
            log.debug("Dashboard loaded Firebase pets in {} ms", TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started));
            return sqlCount + firebaseCount;
        } catch (ApiException e) {
            if (e.getStatus() != 503) throw e;
            log.warn("Dashboard could not load Firebase pets after {} ms", TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started));
            return null;
        }
    }

    public List<Summary> forCustomer(User customer) {
        List<Summary> items = new ArrayList<>();
        for (Pet pet : pets.findActiveStandalonePetsByOwner(customer.getUid())) items.add(sqlSummary(pet));
        if (customer.getFirebaseUid() != null) {
            String uid = FirebaseService.key(customer.getFirebaseUid());
            for (FirebasePet pet : firebasePetsForOwner(uid, firebase.read("pets/" + uid))) {
                items.add(pet.summary(customer.getName()));
            }
        }
        items.sort(summaryOrder());
        return items;
    }

    private static Comparator<Summary> summaryOrder() {
        return Comparator.comparing((Summary pet) -> TextUtil.search(pet.name())).thenComparing(Summary::petKey);
    }

    private List<FirebasePet> readFirebasePets() {
        JsonNode root = firebase.read("pets");
        if (root == null || (!root.isObject() && !root.isNull())) {
            throw new ApiException(503, "Chưa đọc được danh sách thú cưng từ Firebase.");
        }
        List<FirebasePet> result = new ArrayList<>();
        root.fields().forEachRemaining(owner -> {
            String uid = owner.getKey();
            if (!FirebaseService.validKey(uid)) return;
            result.addAll(firebasePetsForOwner(uid, owner.getValue()));
        });
        return result;
    }

    private List<FirebasePet> firebasePetsForOwner(String uid, JsonNode root) {
        if (root == null) throw new ApiException(503, "Chưa đọc được danh sách thú cưng từ Firebase.");
        List<FirebasePet> result = new ArrayList<>();
        root.fields().forEachRemaining(entry -> {
            if (FirebaseService.validKey(entry.getKey()) && hasOwner(entry.getValue(), uid)) {
                result.add(new FirebasePet(uid, entry.getKey(), entry.getValue()));
            }
        });
        return result;
    }

    private Map<String, JsonNode> ownerNames(List<FirebasePet> items) {
        return items.isEmpty() ? Map.of() : firebase.readInBatches(items.stream().map(FirebasePet::ownerPath).distinct().toList());
    }

    private static boolean matches(Summary pet, String search) {
        return TextUtil.search(pet.name()).contains(search) || TextUtil.search(pet.ownerName()).contains(search);
    }

    public Detail detail(String petKey) {
        Key key = Key.parse(petKey);
        if (key.sqlId() != null) {
            Pet pet = standalone(pets.findById(key.sqlId()));
            return sqlDetail(pet);
        }
        FirebaseService.VersionedValue snapshot = firebase.readVersioned(key.path());
        return firebaseDetail(key, snapshot);
    }

    public Detail update(String petKey, ManagerPetForm form) {
        Key key = Key.parse(petKey);
        Pet fields = editableFields(form);
        if (key.sqlId() != null) {
            return transactions.execute(status -> updateSql(key.sqlId(), form, fields));
        }
        FirebaseService.VersionedValue original = firebase.readVersioned(key.path());
        if (!hasOwner(original.data(), key.uid())) throw notFound();
        checkVersion(original.etag(), form.version());
        ObjectNode next = original.data().deepCopy();
        next.put("name", fields.getName()).put("species", fields.getType()).put("breed", fields.getBreed())
                .put("age", fields.getAge()).put("size", fields.getSize()).put("gender", fields.getGender())
                .put("notes", fields.getNotes());
        if (form.imageURL() != null) next.put("imageURL", form.imageURL());
        else if (!next.hasNonNull("imageURL")) next.put("imageURL", "");
        if (!firebase.writeIfCurrent(key.path(), next, original.etag())) throw conflict();
        return firebaseDetail(key, firebase.readVersioned(key.path()));
    }

    private Detail updateSql(int id, ManagerPetForm form, Pet fields) {
        Pet pet = standalone(pets.lockById(id));
        checkVersion(sqlVersion(pet), form.version());
        fields.setType(legacyValue(pet.getType(), form.species(), SPECIES));
        fields.setSize(legacyValue(pet.getSize(), form.size(), SIZES));
        if (pet.getGender() != null && form.gender().equals(displayGender(pet.getGender()))) {
            fields.setGender(pet.getGender());
        }
        CatalogService.applyPetFields(pet, fields);
        if (form.imageURL() != null) pet.setImageURL(CatalogService.image(form.imageURL()));
        return sqlDetail(pet);
    }

    private static Pet editableFields(ManagerPetForm form) {
        require(SPECIES.containsValue(form.species()), "Loài không hợp lệ.");
        require(SIZES.containsValue(form.size()), "Kích cỡ không hợp lệ.");
        require(GENDERS.contains(form.gender()), "Giới tính không hợp lệ.");
        Pet fields = new Pet();
        fields.setName(form.name());
        fields.setType(form.species());
        fields.setBreed(form.breed());
        fields.setAge(form.age());
        fields.setSize(form.size());
        fields.setGender(form.gender());
        fields.setNotes(form.notes());
        CatalogService.validatePet(fields);
        return fields;
    }

    private Detail firebaseDetail(Key key, FirebaseService.VersionedValue snapshot) {
        JsonNode data = snapshot.data();
        if (!hasOwner(data, key.uid())) throw notFound();
        FirebasePet pet = new FirebasePet(key.uid(), key.petId(), data);
        Summary summary = pet.summary(ownerName(firebase.read(pet.ownerPath())));
        JsonNode age = data.path("age");
        return detail(summary, data.path("breed").asText(""), age.isIntegralNumber() && age.canConvertToInt() ? age.intValue() : null,
                data.path("size").asText(""), data.path("gender").asText("Không rõ"),
                data.path("notes").asText(""), snapshot.etag());
    }

    private Detail sqlDetail(Pet pet) {
        return detail(sqlSummary(pet), Objects.toString(pet.getBreed(), ""), pet.getAge(),
                displayValue(pet.getSize(), SIZES), displayGender(pet.getGender()),
                Objects.toString(pet.getNotes(), ""), sqlVersion(pet));
    }

    private static Summary sqlSummary(Pet pet) {
        String name = pet.getUser().getName();
        if (name == null || name.isBlank()) name = pet.getUser().getUsername();
        return new Summary("sql:" + pet.getPid(), pet.getName(), displayValue(pet.getType(), SPECIES),
                name, Objects.toString(pet.getImageURL(), ""));
    }

    private static Detail detail(Summary summary, String breed, Integer age, String size, String gender,
                                 String notes, String version) {
        return new Detail(summary.petKey(), summary.name(), summary.species(), summary.ownerName(), summary.imageURL(),
                breed, age, size, gender, notes, version);
    }

    private String sqlVersion(Pet pet) {
        String snapshot = json.valueToTree(Arrays.asList(pet.getPid(), pet.getUser().getUid(), pet.getName(),
                pet.getType(), pet.getBreed(), pet.getAge(), pet.getSize(), pet.getGender(), pet.getNotes(),
                pet.getImageURL())).toString();
        try {
            byte[] bytes = MessageDigest.getInstance("SHA-256").digest(snapshot.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is unavailable", e);
        }
    }

    private static boolean hasOwner(JsonNode pet, String uid) {
        return pet != null && pet.isObject() && uid.equals(pet.path("ownerId").textValue());
    }

    private static String ownerName(JsonNode name) { return name == null ? null : name.textValue(); }

    private static String displayValue(String current, Map<String, String> values) {
        return current == null ? "" : values.getOrDefault(current, current);
    }

    private static String legacyValue(String current, String updated, Map<String, String> values) {
        if (current == null || !values.containsKey(current)) return updated;
        return values.entrySet().stream().filter(value -> value.getValue().equals(updated))
                .findFirst().orElseThrow().getKey();
    }

    private static String displayGender(String current) {
        if (current == null) return "Không rõ";
        switch (current.toLowerCase(Locale.ROOT)) {
            case "male", "đực": return "Đực";
            case "female", "cái": return "Cái";
            default: return "Không rõ";
        }
    }

    private static Pet standalone(Optional<Pet> record) {
        return record.filter(pet -> pet.getFirebaseKey() == null && !Boolean.TRUE.equals(pet.getDeleted())
                && pet.getType() != null && !pet.getType().isEmpty()).orElseThrow(ManagerPetService::notFound);
    }

    private static void checkVersion(String current, String expected) {
        if (!Objects.equals(current, expected)) throw conflict();
    }

    private static ApiException notFound() { return new ApiException(404, "Không tìm thấy hồ sơ thú cưng."); }

    private static ApiException conflict() {
        return new ApiException(409, "Hồ sơ đã thay đổi hoặc đã bị xóa. Hãy tải lại hồ sơ trước khi lưu.");
    }
}
