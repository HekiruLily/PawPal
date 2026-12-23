package com.cpt202.appointment_system.Services;

import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.stream.Collectors;
import java.util.concurrent.CompletableFuture;
import javax.persistence.EntityManager;
import javax.persistence.LockModeType;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Isolation;
import com.cpt202.appointment_system.Common.*;
import com.cpt202.appointment_system.Models.*;
import com.cpt202.appointment_system.Repositories.*;
import static com.cpt202.appointment_system.Common.ApiException.require;

@Service
@Transactional(readOnly = true)
public class BookingService {
    private static final int SLOT_MINUTES = 30;

    @Value("${pawpal.booking.manager-reschedule-enabled:false}") private boolean managerRescheduleEnabled;
    @org.springframework.beans.factory.annotation.Autowired private StoreService stores;
    @org.springframework.beans.factory.annotation.Autowired private CatalogService catalog;
    @org.springframework.beans.factory.annotation.Autowired
    @org.springframework.beans.factory.annotation.Qualifier("applicationTaskExecutor")
    private java.util.concurrent.Executor homeReads;
    @org.springframework.beans.factory.annotation.Autowired private InvoiceService invoices;
    @org.springframework.beans.factory.annotation.Autowired private FirebaseBridgeService firebase;
    @org.springframework.beans.factory.annotation.Autowired private FirebaseBookingService firebaseBookings;
    // A local duplicate never needs a second RTDB guard. SQL still arbitrates between machines.
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.cpt202.appointment_system.Config.BookingDataSourceConfig.BookingPools onlinePools;
    private record PendingBooking(String uid, String pet, Integer staff, Instant start) {}
    private final Set<PendingBooking> pendingBookings = java.util.concurrent.ConcurrentHashMap.newKeySet();
    private final AppointmentRepo appointments;
    private final UserRepo users;
    private final PetRepo pets;
    private final GroomerRepo groomers;
    private final ServiceTypeRepo services;
    private final NotificationService notifications;
    private final EntityManager entities;
    private final org.springframework.transaction.support.TransactionTemplate writes, reads;
    public BookingService(AppointmentRepo appointments, UserRepo users, PetRepo pets, GroomerRepo groomers,
            ServiceTypeRepo services, NotificationService notifications, EntityManager entities, org.springframework.transaction.PlatformTransactionManager transactionManager) {
        this.appointments = appointments; this.users = users; this.pets = pets; this.groomers = groomers;
        this.services = services; this.notifications = notifications; this.entities = entities;
        writes = new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        writes.setTimeout(15);
        // After waiting on a staff or pet row, read the latest committed schedule.
        writes.setIsolationLevel(org.springframework.transaction.TransactionDefinition.ISOLATION_READ_COMMITTED);
        reads = new org.springframework.transaction.support.TransactionTemplate(transactionManager); reads.setReadOnly(true);
    }
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    public Map<String, Object> quote(User user, BookingForm form) {
        if (user.getFirebaseUid() != null) return totals(pricedItems(firebase.preview(user, form)));
        return reads.execute(tx -> {
            ownedPet(user, form.getPetId(), false);
            return totals(selection(form.getServiceIds(), false));
        });
    }
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    public Map<String, Object> availability(User user, LocalDate date, BookingForm form) {
        Preview preview = preparePreview(user, date, form);
        Map<String, Object> price = preview.selection() == null ? quote(user, form)
                : totals(pricedItems(firebase.preview(form, preview.selection())));
        return Map.of("quote", price, "slots", previewSlots(user, date, form, preview));
    }
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    public List<Map<String, Object>> slots(User user, LocalDate date, BookingForm form) {
        return previewSlots(user, date, form, preparePreview(user, date, form));
    }

    private record Preview(FirebaseBridgeService.Selection selection, List<AppointmentRepo.StaffVisit> visits) {}

    private List<AppointmentRepo.StaffVisit> schedule(LocalDate date) {
        return appointments.staffVisits(Timestamp.from(date.atStartOfDay(ApiViews.ZONE).toInstant()),
                Timestamp.from(date.plusDays(1).atStartOfDay(ApiViews.ZONE).toInstant()), Timestamp.from(Instant.now()),
                date.getDayOfWeek().getValue(), date);
    }

    private Preview preparePreview(User user, LocalDate date, BookingForm form) {
        require(date != null && !date.isBefore(LocalDate.now(ApiViews.ZONE)), "Ngày phải từ hôm nay trở đi.");
        if (user.getFirebaseUid() == null)
            return new Preview(firebase.prepare(user, form), null);
        // One fresh SQL snapshot on the request thread while RTDB loads the pet and prices.
        // This is a preview only. Submit still validates under the store, staff and pet locks.
        List<AppointmentRepo.StaffVisit> visits = new ArrayList<>();
        var selection = firebase.prepare(user, form, () -> visits.addAll(schedule(date)));
        return new Preview(selection, visits);
    }

    private List<Map<String, Object>> previewSlots(User user, LocalDate date, BookingForm form, Preview preview) {
        if (preview.visits() != null) return slots(user, date, form, preview);
        return reads.execute(status -> slots(user, date, form, preview));
    }
    private List<Map<String, Object>> slots(User user, LocalDate date, BookingForm form, Preview preview) {
        var prepared = preview.selection();
        Integer editing = form.getEditingAid();
        if (editing != null) {
            Appointment original = Optional.ofNullable(appointments.withDetails(editing))
                    .orElseThrow(() -> new ApiException(404, "Không tìm thấy lịch hẹn."));
            checkEditable(user, original, form);
        }
        Integer petId;
        List<AppointmentItem> items;
        if (prepared == null) { petId = ownedPet(user, form.getPetId(), false).getPid(); items = selection(form.getServiceIds(), false); }
        else {
            petId = null;
            items = pricedItems(firebase.preview(form, prepared));
        }
        int duration = duration(items);
        var visits = preview.visits() == null ? schedule(date) : preview.visits();
        if (visits.isEmpty()) throw new ApiException(503, "Chưa khởi tạo thông tin cửa hàng.");
        var day = visits.get(0);
        StoreService.Window window = StoreService.dailyWindow(day.getDayHours(), !day.getStoreActive() || day.getClosedOn() != null);
        if (window.end() - window.start() < duration) return List.of();
        Map<Integer, Groomer> byId = new LinkedHashMap<>();
        List<ScheduleEntry> existing = new ArrayList<>();
        for (var visit : visits) {
            Groomer member = visit.getStaff();
            if (member == null) continue;
            byId.putIfAbsent(member.getGid(), member);
            if (visit.getAid() != null) existing.add(new ScheduleEntry(visit.getAid(), visit.getPetId(),
                    visit.getPetKey(), member.getGid(), visit.getStartTime(), visit.getFinishTime(), visit.getStatus()));
        }
        if (prepared != null) {
            String petKey = user.getFirebaseUid() + "/" + form.getFirebasePetId();
            petId = existing.stream().filter(a -> petKey.equals(a.firebasePetKey())).map(ScheduleEntry::petId).findFirst().orElse(null);
        }
        List<Groomer> staff = new ArrayList<>(byId.values());
        return openSlots(date, duration, window, staff, existing, form.getGroomerId(), petId,
                items.get(0).isVeterinary(), editing, null, Instant.now());
    }

    private List<Map<String, Object>> openSlots(LocalDate date, int duration, StoreService.Window window, List<Groomer> staff,
            List<ScheduleEntry> existing, Integer groomerId, Integer petId, boolean veterinary,
            Integer excludeAid, Instant excludeStart, Instant now) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (int minute = window.start(); minute + duration <= window.end(); minute += SLOT_MINUTES) {
            Instant start = date.atStartOfDay(ApiViews.ZONE).plusMinutes(minute).toInstant();
            if (!start.isAfter(now) || start.equals(excludeStart)) continue;
            Groomer chosen = available(staff, existing, groomerId, petId, start,
                    start.plusSeconds(duration * 60L), veterinary, excludeAid);
            if (chosen != null) out.add(Map.of("startTime", start.atZone(ApiViews.ZONE).toOffsetDateTime(), "groomerId", chosen.getGid()));
        }
        return out;
    }
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    public Map<String, Object> create(User user, BookingForm form) {
        requireActiveBookingCustomer(user);
        PendingBooking key = user.getFirebaseUid() == null || form.getStartTime() == null ? null
                : form.getGroomerId() == null
                    ? new PendingBooking(user.getFirebaseUid(), FirebaseService.key(form.getFirebasePetId()), null, form.getStartTime().toInstant())
                    : new PendingBooking(null, null, form.getGroomerId(), form.getStartTime().toInstant());
        if (key != null && !pendingBookings.add(key))
            throw new ApiException(409, "Khung giờ đang được xử lý. Hãy kiểm tra lại trước khi gửi yêu cầu mới.");
        try {
            return firebaseBookings.reserved(user, form, firebaseLock -> {
                FirebaseBridgeService.Selection prepared = firebase.prepare(user, form);
                java.util.function.Supplier<Map<String,Object>> save =
                        () -> writes.execute(status -> create(user, form, prepared, firebaseLock));
                return useSlotLocks(form, prepared) ? onlinePools.withSlotSession(save) : save.get();
            });
        } finally {
            if (key != null) pendingBookings.remove(key);
        }
    }
    private boolean useSlotLocks(BookingForm form, FirebaseBridgeService.Selection prepared) {
        return onlinePools != null && prepared != null && form.getGroomerId() != null;
    }

    // A shared row lock blocks edits/auto-assignment. Among parallel mobile creates
    // we also need a session lock for every staff AND pet half-hour before reading visits.
    private record Slot(int staff, String pet, long first, int count) {
        String staffKey(int i) { return "pawpal:staff:" + staff + ":" + (first + i); }
        String petKey(int i) { return "pawpal:pet:" + pet + ":" + (first + i); }
    }

    private Object[] reserveStaff(User user, BookingForm form, int minutes) {
        OffsetDateTime start = form.getStartTime();
        require(start != null && minutes > 0 && minutes <= 1440, "Giờ hoặc thời lượng không hợp lệ.");
        String petKey = user.getFirebaseUid() + "/" + form.getFirebasePetId();
        // Bound MySQL lock names to 64 characters even for long Firebase keys.
        String petId = UUID.nameUUIDFromBytes(petKey.getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();
        Slot slot = new Slot(form.getGroomerId(), petId, start.toEpochSecond() / 1800, (minutes + 29) / 30);
        StringBuilder sql = new StringBuilder("select s,g,p from Store s left join fetch s.hours left join fetch s.closures "
                + "join Groomer g on g.gid=:gid left join Pet p on p.firebaseKey=:petKey left join fetch p.user where s.id=1");
        for (int i = 0; i < slot.count(); i++) {
            sql.append(" and function('get_lock', :slot").append(i).append(",0)=1");
            sql.append(" and function('get_lock', :pet").append(i).append(",0)=1");
        }
        var query = entities.createQuery(sql.toString(), Object[].class)
                .setLockMode(LockModeType.PESSIMISTIC_READ).setParameter("gid", slot.staff()).setParameter("petKey", petKey);
        for (int i = 0; i < slot.count(); i++) {
            query.setParameter("slot" + i, slot.staffKey(i));
            query.setParameter("pet" + i, slot.petKey(i));
        }
        var rows = query.getResultList();
        if (rows.isEmpty()) throw new ApiException(409, "Nhân viên hoặc thú cưng không còn trống trong khung giờ này.");
        return rows.get(0);
    }

    private Map<String, Object> create(User user, BookingForm form, FirebaseBridgeService.Selection prepared, String firebaseLock) {
        user = lockBookingCustomer(user.getUid());
        require(Integer.valueOf(0).equals(user.getType()), "Chỉ khách hàng được đặt lịch.");
        require(user.getFirebaseUid() == null || user.getPhoneNumber() != null && user.getPhoneNumber().matches("[+0-9() .-]{7,20}"),
                "Cập nhật số điện thoại trong hồ sơ trước khi đặt lịch.");
        Store store;
        List<Groomer> staff;
        ServiceType linkedService = null;
        Pet linkedPet = null;
        List<ScheduleEntry> existing = null;
        if (prepared != null) {
            // A losing request must not resync the whole catalog while holding the schedule lock.
            List<AppointmentItem> preview = pricedItems(firebase.preview(form, prepared));
            checkQuote(form, preview);
            if (useSlotLocks(form, prepared)) {
                var row = reserveStaff(user, form, duration(preview));
                store = (Store) row[0];
                staff = List.of((Groomer) row[1]);
                linkedPet = (Pet) row[2];
            } else {
                store = stores.lockForBooking();
                staff = lockStaff(form.getGroomerId());
            }
            Instant previewStart = validTime(store, form.getStartTime(), duration(preview));
            Instant previewEnd = previewStart.plusSeconds(duration(preview) * 60L);
            // First link or non-slot path: keep the existing exclusive lookup and unique key.
            if (linkedPet == null) linkedPet = firebase.lockPet(user, form);
            Timestamp from = Timestamp.from(previewStart), to = Timestamp.from(previewEnd), now = Timestamp.from(Instant.now());
            // A single service link can also prove the locked staff and pet are free.
            // With auto-assignment only an entirely empty window skips the schedule read.
            if (linkedPet.getPid() != null && prepared.services().size() == 2 && form.getFirebaseServiceIds().size() == 1)
                linkedService = services.linkedWhenFree(form.getFirebaseServiceIds().get(0), form.getGroomerId(),
                        linkedPet.getPid(), from, to, now, null).orElse(null);
            existing = linkedService == null ? appointments.findSchedule(from, to, now) : List.of();
            if (available(staff, existing, form.getGroomerId(), linkedPet.getPid(), previewStart, previewEnd, preview.get(0).isVeterinary(), null) == null)
                throw new ApiException(409, "Khung giờ không còn nhân viên phù hợp hoặc thú cưng đã có lịch.");
        } else {
            store = stores.lockForBooking();
            staff = lockStaff(form.getGroomerId());
        }
        List<ServiceType> synced = firebase.selection(user, form, prepared, linkedPet, linkedService);
        Pet pet = ownedPet(user, form.getPetId(), prepared == null);
        List<AppointmentItem> items = synced == null ? selection(form.getServiceIds(), true) : pricedItems(synced);
        checkQuote(form, items);
        Instant start = validTime(store, form.getStartTime(), duration(items));
        Instant end = start.plusSeconds(duration(items) * 60L);
        if (existing == null) existing = appointments.findSchedule(Timestamp.from(start), Timestamp.from(end), Timestamp.from(Instant.now()));
        Groomer groomer = available(staff, existing, form.getGroomerId(), pet.getPid(), start, end, items.get(0).isVeterinary(), null);
        if (groomer == null) throw new ApiException(409, "Khung giờ không còn nhân viên phù hợp hoặc thú cưng đã có lịch.");
        Appointment a = new Appointment();
        a.setFirebaseLockKey(firebaseLock);
        a.setReference("PP-" + UUID.randomUUID().toString().replace("-", "").substring(0, 12).toUpperCase(Locale.ROOT));
        a.setCreateTime(Timestamp.from(Instant.now())); a.setUser(user); a.setPet(pet); a.setPetName(pet.getName());
        a.setGroomer(groomer); a.setStartTime(Timestamp.from(start)); a.setFinishTime(Timestamp.from(end));
        applyItems(a, items); a.setStatus("pending");
        appointments.saveAndFlush(a); notifications.changed(a);
        return ApiViews.appointment(a);
    }
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    public Map<String, Object> edit(User user, Integer id, BookingForm form) {
        return firebaseBookings.reserved(user, form, firebaseLock -> {
            FirebaseBridgeService.Selection prepared = firebase.prepare(user, form);
            return writes.execute(status -> edit(user, id, form, prepared, firebaseLock));
        });
    }
    private Map<String, Object> edit(User user, Integer id, BookingForm form, FirebaseBridgeService.Selection prepared, String firebaseLock) {
        user = lockBookingCustomer(user.getUid());
        Store store = stores.lockForBooking();
        List<Groomer> staff = lockStaff(form.getGroomerId());
        Appointment same = null;
        if (prepared != null && form.getGroomerId() != null
                && !entities.getEntityManagerFactory().getPersistenceUnitUtil()
                        .isLoaded(entities.getReference(Appointment.class, id))) {
            same = appointments.lockForReschedule(id, user.getUid(), form.getGroomerId(),
                    user.getFirebaseUid() + "/" + form.getFirebasePetId());
        }
        Appointment a = same != null ? same : locked(id);
        checkEditable(user, a, form);
        // Once staff and pet are locked, a single service lookup can also prove
        // the new window is free. The current appointment may overlap itself.
        Pet linkedPet = same != null ? same.getPet() : prepared == null ? null : firebase.lockPet(user, form);
        ServiceType linkedService = null;
        if (linkedPet != null && linkedPet.getPid() != null && form.getGroomerId() != null
                && prepared.services().size() == 2 && form.getFirebaseServiceIds().size() == 1) {
            List<AppointmentItem> preview = pricedItems(firebase.preview(form, prepared));
            checkQuote(form, preview);
            Instant from = validTime(store, form.getStartTime(), duration(preview));
            Instant to = from.plusSeconds(duration(preview) * 60L);
            linkedService = services.linkedWhenFree(form.getFirebaseServiceIds().get(0), form.getGroomerId(),
                    linkedPet.getPid(), Timestamp.from(from), Timestamp.from(to), Timestamp.from(Instant.now()), id).orElse(null);
        }
        List<ServiceType> synced = firebase.selection(user, form, prepared, linkedPet, linkedService);
        Pet pet = ownedPet(user, form.getPetId(), prepared == null);
        List<AppointmentItem> items = synced == null ? selection(form.getServiceIds(), true) : pricedItems(synced);
        checkQuote(form, items);
        Instant start = validTime(store, form.getStartTime(), duration(items));
        Instant end = start.plusSeconds(duration(items) * 60L);
        List<ScheduleEntry> existing = linkedService != null ? List.of()
                : appointments.findSchedule(Timestamp.from(start), Timestamp.from(end), Timestamp.from(Instant.now()));
        Groomer g = available(staff, existing, form.getGroomerId(), pet.getPid(), start, end, items.get(0).isVeterinary(), a.getAid());
        if (g == null) throw new ApiException(409, "Khung giờ không còn trống.");
        // Mutate only after schedule reads so Hibernate cannot flush a partial edit.
        firebaseBookings.releaseReplacedGuard(a.getFirebaseLockKey(), firebaseLock); a.setFirebaseLockKey(firebaseLock);
        a.setPet(pet); a.setPetName(pet.getName()); a.setGroomer(g);
        a.setStartTime(Timestamp.from(start)); a.setFinishTime(Timestamp.from(end)); applyItems(a, items);
        a.setEditCount(1); appointments.flush(); notifications.changed(a); return ApiViews.appointment(a);
    }
    @Transactional
    public Map<String, Object> cancel(User user, Integer id, Long version) {
        // Cancellation only releases capacity. The versioned appointment row serializes edits.
        Appointment a = locked(id); owned(user, a); checkVersion(a, version);
        String status = AppointmentStatus.current(a);
        Instant now = Instant.now();
        require(AppointmentStatus.open(a) && a.getStartTime().toInstant().isAfter(now), "Lịch không còn được tự hủy.");
        require(AppointmentStatus.canSelfCancel(status, a.getStartTime().toInstant(), now), "Lịch đã xác nhận cần báo hủy trước 24 giờ.");
        a.setStatus("cancelled"); a.setCancelTime(Timestamp.from(Instant.now()));
        firebaseBookings.releaseAfterCommit(a.getFirebaseLockKey());
        appointments.flush(); notifications.changed(a); return ApiViews.appointment(a);
    }
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> transition(User manager, Integer id, String target, Integer groomerId, Long version) {
        return transition(manager,id,target,groomerId,version,null);
    }
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> transition(User manager, Integer id, String target, Integer groomerId, Long version, String paymentMethod) {
        require(Integer.valueOf(1).equals(manager.getType()), "Cần quyền quản lý.");
        // Match create/edit lock order. Admin hours and closures take the exclusive store lock.
        boolean checkSchedule = target == null || "confirmed".equals(AppointmentStatus.normalize(target));
        boolean confirmingAssigned = groomerId == null && target != null && checkSchedule;
        Store store;
        List<Groomer> staff;
        List<ScheduleEntry> window = null;
        if (confirmingAssigned) {
            // One shared locking read, before checking conflicts on the target row.
            var rows = groomers.readScheduleForConfirmation();
            if (rows.isEmpty()) throw new ApiException(503, "Chưa khởi tạo thông tin cửa hàng.");
            store = (Store) rows.get(0)[0];
            staff = rows.stream().map(row -> (Groomer) row[1]).filter(Objects::nonNull).distinct().toList();
            var check = appointments.lockConfirmationWindow(id, Timestamp.from(Instant.now()));
            if (check == null) throw new ApiException(404, "Không tìm thấy lịch hẹn.");
            if (check.getConflicts() != 0) throw new ApiException(409, "Nhân viên hoặc thú cưng đã có lịch.");
            window = List.of();
        } else {
            store = checkSchedule ? stores.lockForBooking() : null;
            staff = groomerId == null ? groomers.lockSchedule() : lockStaff(groomerId);
        }
        Appointment a = window == null ? locked(id) : loadLocked(id);
        checkVersion(a, version);
        String current = AppointmentStatus.current(a);
        String next = target == null ? current : AppointmentStatus.normalize(target);
        boolean assignOnly = target == null && groomerId != null;
        require((assignOnly && ("pending".equals(current) || "confirmed".equals(current)))
                || ("pending".equals(current) && Set.of("confirmed", "rejected").contains(next))
                || ("confirmed".equals(current) && Set.of("completed", "cancelled").contains(next)), "Không được chuyển trạng thái lịch như yêu cầu.");
        if (assignOnly || "confirmed".equals(next)) {
            require(a.getStartTime().toInstant().isAfter(Instant.now()), "Không phân công hoặc xác nhận lịch đã bắt đầu.");
            if (!StoreService.fitsSchedule(store, a))
                throw new ApiException(409, "Lịch ngoài giờ hoạt động hoặc trùng ngày nghỉ của cửa hàng.");
            if (groomerId == null && a.getGroomer() == null)
                throw new ApiException(409, "Vui lòng chọn nhân viên phù hợp.");
            Integer picked = groomerId == null ? a.getGroomer().getGid() : groomerId;
            if (window == null)
                window = appointments.lockScheduleEntries(a.getStartTime(), a.getFinishTime(), Timestamp.from(Instant.now()));
            Groomer g = available(staff, window, picked,
                    a.getPet().getPid(), a.getStartTime().toInstant(), a.getFinishTime().toInstant(), ApiViews.items(a).get(0).isVeterinary(), a.getAid());
            if (g == null) throw new ApiException(409, "Nhân viên không phù hợp hoặc khung giờ bị trùng.");
            a.setGroomer(g);
        }
        if ("completed".equals(next)) require(a.getFinishTime() != null && !a.getFinishTime().toInstant().isAfter(Instant.now()), "Chỉ hoàn thành sau giờ kết thúc.");
        if ("cancelled".equals(next)) a.setCancelTime(Timestamp.from(Instant.now()));
        if ("completed".equals(next)) invoices.issue(a,manager,paymentMethod);
        a.setStatus(next);
        if (!AppointmentStatus.open(a)) firebaseBookings.releaseAfterCommit(a.getFirebaseLockKey());
        appointments.flush(); notifications.changed(a); return ApiViews.appointment(a);
    }

    public boolean managerRescheduleEnabled() {
        return managerRescheduleEnabled;
    }

    public List<Map<String, Object>> rescheduleSlots(User manager, Integer id, LocalDate date, Long version) {
        requireReschedulePermission(manager);
        Instant now = Instant.now();
        require(date != null && !date.isBefore(now.atZone(ApiViews.ZONE).toLocalDate()), "Ngày phải từ hôm nay trở đi.");
        require(version != null && version >= 0, "Cần phiên bản lịch hợp lệ.");
        Appointment appointment = appointments.findById(id)
                .orElseThrow(() -> new ApiException(404, "Không tìm thấy lịch hẹn."));
        checkReschedulable(appointment, version, now);
        Groomer groomer = appointment.getGroomer();
        Instant dayStart = date.atStartOfDay(ApiViews.ZONE).toInstant();
        Instant dayEnd = date.plusDays(1).atStartOfDay(ApiViews.ZONE).toInstant();
        List<ScheduleEntry> existing = rescheduleConflicts(appointment, dayStart, dayEnd, now);
        return openSlots(date, rescheduleDuration(appointment), StoreService.window(stores.get(), date), List.of(groomer), existing, groomer.getGid(),
                appointment.getPet().getPid(), ApiViews.items(appointment).get(0).isVeterinary(), id,
                appointment.getStartTime().toInstant(), now);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED, timeout = 15)
    public Map<String, Object> reschedule(User manager, Integer id, AppointmentRescheduleForm form) {
        requireReschedulePermission(manager);
        require(form != null && form.version() != null && form.version() >= 0, "Cần phiên bản lịch hợp lệ.");
        lockBookingCustomer(appointments.findOwnerUid(id)
                .orElseThrow(() -> new ApiException(404, "Không tìm thấy lịch hẹn.")));
        Integer groomerId = appointments.findAssignedGroomerId(id)
                .orElseThrow(() -> new ApiException(404, "Không tìm thấy lịch hẹn."));
        // Match customer edits: lock customer, store, staff, appointment, then pet before reading the schedule.
        Store store = stores.lockForBooking();
        List<Groomer> staff = lockStaff(groomerId);
        Appointment appointment = locked(id);
        checkReschedulable(appointment, form.version(), Instant.now());
        if (!groomerId.equals(appointment.getGroomer().getGid()))
            throw new ApiException(409, "Nhân viên vừa thay đổi. Hãy tải lại lịch hẹn.");
        Integer petId = appointment.getPet().getPid();
        pets.lockById(petId).orElseThrow(() -> new ApiException(404, "Không tìm thấy thú cưng."));

        Instant now = Instant.now();
        checkReschedulable(appointment, form.version(), now);
        int duration = rescheduleDuration(appointment);
        Instant previous = appointment.getStartTime().toInstant();
        Instant start = validTime(store, form.startTime(), duration);
        require(!start.equals(previous), "Chọn khung giờ khác giờ hẹn hiện tại.");
        Instant end = start.plusSeconds(duration * 60L);
        List<ScheduleEntry> existing = rescheduleConflicts(appointment, start, end, now);
        if (available(staff, existing, groomerId, petId, start, end,
                ApiViews.items(appointment).get(0).isVeterinary(), id) == null)
            throw new ApiException(409, "Nhân viên không phù hợp hoặc khung giờ vừa có lịch khác.");

        appointment.setStartTime(Timestamp.from(start));
        appointment.setFinishTime(Timestamp.from(end));
        appointments.flush();
        notifications.rescheduled(appointment, previous);
        return ApiViews.appointment(appointment);
    }

    private void requireReschedulePermission(User manager) {
        if (!Integer.valueOf(1).equals(manager.getType()) || !managerRescheduleEnabled)
            throw new ApiException(403, "Cửa hàng chưa cấp quyền dời lịch hẹn.");
    }

    private void checkReschedulable(Appointment appointment, Long version, Instant now) {
        checkVersion(appointment, version);
        if (!AppointmentStatus.open(appointment) || !appointment.getStartTime().toInstant().isAfter(now))
            throw new ApiException(409, "Lịch không còn đủ điều kiện dời giờ.");
    }

    private int rescheduleDuration(Appointment appointment) {
        int minutes = scheduledMinutes(appointment);
        require(minutes > 0, "Không xác định được thời lượng lịch hẹn.");
        return minutes;
    }

    private int scheduledMinutes(Appointment appointment) {
        Integer stored = appointment.getDurationMinutes();
        if (stored != null && stored > 0) return stored;
        if (appointment.getFinishTime() != null) {
            long minutes = Duration.between(appointment.getStartTime().toInstant(), appointment.getFinishTime().toInstant()).toMinutes();
            if (minutes > 0 && minutes <= Integer.MAX_VALUE) return (int) minutes;
        }
        return duration(ApiViews.items(appointment));
    }

    private List<ScheduleEntry> rescheduleConflicts(Appointment appointment, Instant start, Instant end, Instant now) {
        List<ScheduleEntry> existing = new ArrayList<>(appointments.findSchedule(Timestamp.from(start), Timestamp.from(end), Timestamp.from(now)));
        LocalDate date = start.atZone(ApiViews.ZONE).toLocalDate();
        Timestamp dayStart = Timestamp.from(date.atStartOfDay(ApiViews.ZONE).toInstant());
        for (Appointment legacy : appointments.findUnfinishedIntervals(appointment.getAid(), appointment.getGroomer().getGid(),
                appointment.getPet().getPid(), dayStart, Timestamp.from(end), Timestamp.from(now))) {
            int minutes = scheduledMinutes(legacy);
            Instant finish = minutes > 0 ? legacy.getStartTime().toInstant().plusSeconds(minutes * 60L)
                    : date.plusDays(1).atStartOfDay(ApiViews.ZONE).toInstant();
            existing.add(new ScheduleEntry(legacy.getAid(), legacy.getPet().getPid(), legacy.getPet().getFirebaseKey(),
                    legacy.getGroomer().getGid(), legacy.getStartTime(), Timestamp.from(finish), legacy.getStatus()));
        }
        return existing;
    }

    public List<Map<String, Object>> list(User user, boolean manager, String status, String query) {
        return list(user, manager, status, query, null, null);
    }
    // The public reads use independent SQL connections. Keep the owner lookup on the
    // authenticated request thread and never hold a transaction while waiting.
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    public Map<String, Object> home(User customer) {
        long started = System.nanoTime();
        var store = CompletableFuture.supplyAsync(stores::get, homeReads);
        var team = CompletableFuture.supplyAsync(() -> catalog.publicGroomers(null), homeReads);
        int uid = customer.getUid();
        var unread = CompletableFuture.supplyAsync(() -> notifications.unreadCount(uid), homeReads);
        var upcoming = nextForCustomer(customer);
        try {
            Map<String, Object> data = Map.of("store", store.join(), "team", team.join(), "appointments", upcoming,
                    "unreadCount", unread.join());
            org.slf4j.LoggerFactory.getLogger(BookingService.class).debug("Home reads ms={}", (System.nanoTime()-started)/1000000);
            return data;
        } catch (java.util.concurrent.CompletionException failure) {
            if (failure.getCause() instanceof RuntimeException cause) throw cause;
            throw failure;
        }
    }
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.SUPPORTS, readOnly = true)
    public List<Map<String, Object>> nextForCustomer(User customer) {
        return appointments.nextForCustomer(customer.getUid(), Timestamp.from(Instant.now())).stream()
                .map(ApiViews::appointment).collect(Collectors.toList());
    }
    public List<Map<String, Object>> list(User user, boolean manager, String status, String query, Integer page, Integer size) {
        return list(user, manager, status, query, page, size, "all");
    }
    public List<Map<String, Object>> list(User user, boolean manager, String status, String query, Integer page, Integer size, String view) {
        return list(user, manager, status, query, page, size, view, null);
    }
    public List<Map<String, Object>> list(User user, boolean manager, String status, String query, Integer page, Integer size, String view, LocalDate date) {
        return list(user, manager, status, query, page, size, view, date, null);
    }
    public List<Map<String, Object>> list(User user, boolean manager, String status, String query, Integer page, Integer size,
            String view, LocalDate date, Integer groomerId) {
        return listPage(user, manager, status, query, page, size, view, date, groomerId, false).items();
    }

    public record ManagerQueue(List<Map<String,Object>> items, long total) {}

    public ManagerQueue managerQueue(User manager, String status, String query, Integer page, Integer size,
                                     String view, LocalDate date, Integer groomerId) {
        require("all".equals(view) || "today".equals(view), "Nhóm lịch không hợp lệ.");
        return listPage(manager, true, status, query, page, size, view, date, groomerId, true);
    }

    private ManagerQueue listPage(User user, boolean manager, String status, String query, Integer page, Integer size,
                                  String view, LocalDate date, Integer groomerId, boolean includeTotal) {
        require(groomerId == null || manager && groomerId > 0, "Mã nhân viên phải là số nguyên dương.");
        require((page == null && size == null) || page != null && size != null && page >= 0 && page <= 100000 && size >= 1 && size <= 100,
                "page từ 0 đến 100000, size từ 1 đến 100; cần truyền cả hai.");
        String q = com.cpt202.appointment_system.Utils.TextUtil.search(query);
        require(Set.of("all", "upcoming", "history", "today", "agenda").contains(view), "Nhóm lịch không hợp lệ.");
        String filter = status == null || status.isBlank() || "all".equals(status) ? null : AppointmentStatus.normalize(status);
        Timestamp now = Timestamp.from(Instant.now());
        var direction = Set.of("upcoming", "agenda").contains(view)
                ? org.springframework.data.domain.Sort.Direction.ASC : org.springframework.data.domain.Sort.Direction.DESC;
        org.springframework.data.domain.Sort order = org.springframework.data.domain.Sort.by(direction, "startTime", "aid");
        if ("today".equals(view) || "agenda".equals(view)) {
            LocalDate today = now.toInstant().atZone(ApiViews.ZONE).toLocalDate();
            if (date != null && !date.equals(today)) return new ManagerQueue(List.of(), 0);
            date = today;
        }
        Timestamp dayStart = date == null ? null : Timestamp.from(date.atStartOfDay(ApiViews.ZONE).toInstant());
        Timestamp dayEnd = date == null ? null : Timestamp.from(date.plusDays(1).atStartOfDay(ApiViews.ZONE).toInstant());
        boolean queue = manager && (includeTotal || filter == null && ("all".equals(view) || "today".equals(view)));
        if (queue && q.isEmpty()) {
            var window = page == null ? org.springframework.data.domain.Pageable.unpaged() : org.springframework.data.domain.PageRequest.of(page, size);
            var rows = appointments.managerQueue(filter, now, dayStart, dayEnd, groomerId, window);
            return new ManagerQueue(rows.map(ApiViews::appointment).getContent(), rows.getTotalElements());
        }
        if (q.isEmpty()) {
            var pageable = page == null ? org.springframework.data.domain.Pageable.unpaged() : org.springframework.data.domain.PageRequest.of(page, size, order);
            // Unpaged requests preserve the existing API. New callers can bound results with page/size.
            List<Appointment> rows = appointments.findVisibleInWindow(manager ? null : user.getUid(), filter, now, view, dayStart, dayEnd, groomerId, pageable);
            if (page == null) {
                Comparator<Appointment> comparator = Comparator.comparing(Appointment::getStartTime).thenComparing(Appointment::getAid);
                rows.sort(direction.isAscending() ? comparator : comparator.reversed());
            }
            return new ManagerQueue(rows.stream().map(ApiViews::appointment).collect(Collectors.toList()), rows.size());
        }
        // Keep accent-insensitive Vietnamese search across H2/MySQL; scan bounded SQL batches until the requested page is filled.
        List<Map<String,Object>> result = new ArrayList<>(); long skip = page == null ? 0 : (long)page * size;
        long total = 0;
        for (int batch = 0; ; batch++) {
            List<Appointment> rows = queue
                    ? appointments.managerQueue(filter, now, dayStart, dayEnd, groomerId, org.springframework.data.domain.PageRequest.of(batch, 100)).getContent()
                    : appointments.findVisibleInWindow(manager ? null : user.getUid(), filter, now, view, dayStart, dayEnd, groomerId,
                    org.springframework.data.domain.PageRequest.of(batch, 100, order));
            for (Appointment a : rows) {
                String ownerText = Objects.toString(a.getUser().getUsername(), "") + " " + Objects.toString(a.getUser().getName(), "");
                String petName = a.getPetName() == null ? Objects.toString(a.getPet().getName(), "") : a.getPetName();
                String text = a.getAid() + " " + ApiViews.appointmentReference(a) + " " + ownerText + " "
                        + petName + " " + ApiViews.serviceNames(a);
                if (!com.cpt202.appointment_system.Utils.TextUtil.search(text).contains(q)) continue;
                if (total++ < skip || (size != null && result.size() == size)) continue;
                result.add(ApiViews.appointment(a));
                if (!queue && size != null && result.size() == size) return new ManagerQueue(result, total);
            }
            if (rows.size() < 100) return new ManagerQueue(result, total);
        }
    }
    public Map<String, Object> detail(User user, Integer id) {
        Appointment a = appointments.findById(id).orElseThrow(() -> new ApiException(404, "Không tìm thấy lịch hẹn."));
        if (!Integer.valueOf(1).equals(user.getType())) owned(user, a);
        return ApiViews.appointment(a);
    }

    public record CustomerHistory(List<Map<String, Object>> items, int page, int size, boolean hasNext) {}

    // A single slice query fetches all associations required by ApiViews.
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    public CustomerHistory customerHistory(int uid, int page, int size) {
        require(page >= 0 && page <= 100000 && size >= 1 && size <= 50, "Trang hoặc kích thước trang không hợp lệ.");
        var order = org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Direction.DESC, "startTime", "aid");
        var rows = appointments.findByUserUid(uid, org.springframework.data.domain.PageRequest.of(page, size, order));
        return new CustomerHistory(rows.map(ApiViews::appointment).getContent(), page, size, rows.hasNext());
    }

    private User lockBookingCustomer(int uid) {
        // Authentication can already have loaded this customer. Refresh under
        // the lock in that case, otherwise fetch and lock in a single query.
        User user = entities.getReference(User.class, uid);
        if (entities.getEntityManagerFactory().getPersistenceUnitUtil().isLoaded(user)) {
            try {
                entities.refresh(user, LockModeType.PESSIMISTIC_WRITE);
            } catch (javax.persistence.EntityNotFoundException missing) {
                throw new ApiException(404, "Không tìm thấy khách hàng.");
            }
        } else {
            user = users.lockByUid(uid).orElseThrow(() -> new ApiException(404, "Không tìm thấy khách hàng."));
        }
        requireActiveBookingCustomer(user);
        return user;
    }

    private static void requireActiveBookingCustomer(User user) {
        if (user.getArchivedAt() != null)
            throw new ApiException(409, "CUSTOMER_ARCHIVED", "Hồ sơ đã lưu trữ. Liên hệ cửa hàng để đặt lịch.");
    }
    private List<Groomer> lockStaff(Integer picked) {
        List<Integer> ids = picked == null ? groomers.acceptingIds() : List.of(picked);
        return ids.isEmpty() ? List.of() : groomers.lockStaff(ids);
    }
    private Appointment locked(Integer id) {
        // Lock only the appointment before fetching its associations in one statement.
        if (appointments.lockAppointmentId(id) == null) throw new ApiException(404, "Không tìm thấy lịch hẹn.");
        return loadLocked(id);
    }
    private Appointment loadLocked(Integer id) {
        Appointment a = entities.getReference(Appointment.class, id);
        if (entities.getEntityManagerFactory().getPersistenceUnitUtil().isLoaded(a)) {
            entities.refresh(a, LockModeType.PESSIMISTIC_WRITE);
            return a;
        }
        return appointments.withDetails(id);
    }
    private void checkEditable(User user, Appointment a, BookingForm form) {
        owned(user, a); checkVersion(a, form.getVersion());
        require("pending".equals(AppointmentStatus.current(a)), "Chỉ sửa lịch đang chờ xác nhận.");
        require(a.getEditCount() == null || a.getEditCount() < 1, "Mỗi lịch chỉ được sửa một lần.");
    }
    private void owned(User user, Appointment a) {
        if (!user.getUid().equals(a.getUser().getUid())) throw new ApiException(404, "Không tìm thấy lịch hẹn.");
    }
    private Pet ownedPet(User user, Integer id, boolean lock) {
        require(id != null, "Chọn thú cưng.");
        Pet pet = (lock ? pets.lockById(id) : pets.findById(id)).orElseThrow(() -> new ApiException(404, "Không tìm thấy thú cưng."));
        if (!user.getUid().equals(pet.getUser().getUid()) || Boolean.TRUE.equals(pet.getDeleted())
                || "".equals(pet.getType())) throw new ApiException(404, "Không tìm thấy thú cưng.");
        return pet;
    }
    private List<AppointmentItem> selection(List<Integer> ids, boolean lock) {
        require(ids != null && !ids.isEmpty() && ids.size() <= 20 && ids.stream().allMatch(Objects::nonNull), "Chọn từ 1 đến 20 dịch vụ.");
        require(new HashSet<>(ids).size() == ids.size(), "Không chọn trùng dịch vụ.");
        List<ServiceType> selected = new ArrayList<>();
        for (Integer id : ids.stream().sorted().collect(Collectors.toList())) {
            ServiceType s = lock ? entities.find(ServiceType.class, id, LockModeType.PESSIMISTIC_READ) : services.findById(id).orElse(null);
            require(s != null && !Boolean.FALSE.equals(s.getActive()), "Dịch vụ không tồn tại hoặc đã tạm ngưng.");
            if (lock) entities.refresh(s, LockModeType.PESSIMISTIC_READ);
            require(!Boolean.FALSE.equals(s.getActive()), "Dịch vụ đã tạm ngưng.");
            selected.add(s);
        }
        Set<Integer> included = new HashSet<>();
        for (ServiceType s : selected) {
            Set<Integer> covered = new HashSet<>(); covered.add(s.getSid()); covered.addAll(s.getPackageItems());
            require(Collections.disjoint(included, covered), "Dịch vụ đã có trong gói trọn gói."); included.addAll(covered);
        }
        return pricedItems(selected);
    }
    private List<AppointmentItem> pricedItems(List<ServiceType> selected) {
        List<AppointmentItem> items = new ArrayList<>();
        for (ServiceType s : selected) {
            require(s.getBasicPrice() != null && s.getBasicPrice() > 0 && s.getServiceTime() != null
                    && s.getServiceTime() >= 5 && s.getServiceTime() <= 600, "Giá hoặc thời lượng dịch vụ không hợp lệ.");
            AppointmentItem item = new AppointmentItem(); item.setServiceId(s.getSid()); item.setServiceName(s.getServiceName());
            item.setFirebaseServiceId(s.getFirebaseKey());
            item.setPrice(s.getBasicPrice()); item.setDuration(s.getServiceTime());
            item.setVeterinary(Boolean.TRUE.equals(s.getVeterinary()) || "Sức khỏe".equals(s.getCategory()));
            LocalDate today = LocalDate.now(ApiViews.ZONE);
            int percent = s.getDiscountPercent() == null ? 0 : s.getDiscountPercent();
            if (percent > 0 && s.getPromotionStart() != null && s.getPromotionEnd() != null
                    && !today.isBefore(s.getPromotionStart()) && !today.isAfter(s.getPromotionEnd())) item.setDiscount(item.getPrice() * percent / 100);
            items.add(item);
        }
        require(items.stream().allMatch(i -> i.isVeterinary() == items.get(0).isVeterinary()), "Đặt khám thú y ở một lịch riêng.");
        require(duration(items) <= 600, "Tổng thời lượng không được vượt 600 phút.");
        return items;
    }
    private Map<String, Object> totals(List<AppointmentItem> items) {
        long subtotal = items.stream().mapToLong(AppointmentItem::getPrice).sum();
        long discount = items.stream().mapToLong(AppointmentItem::getDiscount).sum();
        return Map.of("items", items, "subtotal", subtotal, "discount", discount, "totalPrice", subtotal - discount, "durationMinutes", duration(items));
    }
    private int duration(List<AppointmentItem> items) { return items.stream().mapToInt(AppointmentItem::getDuration).sum(); }
    private void checkQuote(BookingForm form, List<AppointmentItem> items) {
        require(form.getExpectedTotal() != null && form.getExpectedDuration() != null, "Cần gửi expectedTotal và expectedDuration từ báo giá đã xem.");
        Map<String,Object> current = totals(items);
        if (!form.getExpectedTotal().equals(current.get("totalPrice")) || form.getExpectedDuration() != duration(items)
                || form.getExpectedDiscount() != null && !form.getExpectedDiscount().equals(current.get("discount")))
            throw new ApiException(409, "Giá, thời lượng hoặc ưu đãi vừa thay đổi. Vui lòng xem lại báo giá.");
    }
    private Instant validTime(Store store, OffsetDateTime value, int duration) {
        require(value != null, "Chọn giờ bắt đầu có múi giờ.");
        ZonedDateTime local = value.atZoneSameInstant(ApiViews.ZONE);
        require(local.getSecond() == 0 && local.getNano() == 0 && local.getMinute() % SLOT_MINUTES == 0, "Khung bắt đầu cách nhau 30 phút.");
        require(StoreService.window(store, local.toLocalDate()).accepts(local.getHour()*60 + local.getMinute(), duration),
                "Cửa hàng nghỉ, tạm dừng nhận lịch hoặc dịch vụ vượt giờ hoạt động.");
        require(value.toInstant().isAfter(Instant.now()), "Lịch phải ở tương lai."); return value.toInstant();
    }
    private Groomer available(List<Groomer> staff, List<ScheduleEntry> existing, Integer picked, Integer petId,
            Instant start, Instant end, boolean veterinary, Integer skip) {
        List<ScheduleEntry> busy = existing.stream().filter(a -> !Objects.equals(a.aid(), skip)
                && a.startTime().toInstant().isBefore(end) && a.finishTime().toInstant().isAfter(start)).collect(Collectors.toList());
        if (busy.stream().anyMatch(a -> Objects.equals(a.petId(), petId))) return null;
        return staff.stream().filter(g -> picked == null || picked.equals(g.getGid())).filter(g -> !Boolean.FALSE.equals(g.getAcceptingAppointments()))
                .filter(g -> (Boolean.TRUE.equals(g.getVeterinary()) || "Bác sĩ thú y".equalsIgnoreCase(g.getTitle())) == veterinary)
                .sorted(Comparator.comparing(Groomer::getGid)).filter(g -> busy.stream().noneMatch(a -> a.groomerId().equals(g.getGid()))).findFirst().orElse(null);
    }
    private void applyItems(Appointment a, List<AppointmentItem> items) {
        if (!a.getItems().equals(items)) { a.getItems().clear(); a.getItems().addAll(items); }
        a.setServiceType(services.getReferenceById(items.get(0).getServiceId()));
        Map<String, Object> t = totals(items); a.setSubtotal((Long)t.get("subtotal")); a.setDiscount((Long)t.get("discount"));
        a.setTotalprice(((Long)t.get("totalPrice")).doubleValue()); a.setDurationMinutes(duration(items));
    }
    private void checkVersion(Appointment a, Long version) {
        if (version == null || !Objects.equals(a.getVersion(), version)) throw new ApiException(409, "Lịch vừa thay đổi. Hãy tải lại phiên bản mới nhất.");
    }
}
