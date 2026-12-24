package com.cpt202.appointment_system.Repositories;

import java.sql.Timestamp;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import com.cpt202.appointment_system.Models.Appointment;
import com.cpt202.appointment_system.Models.Groomer;
import com.cpt202.appointment_system.Models.User;

public interface AppointmentRepo extends JpaRepository<Appointment, Integer> {
    String BUSY_STATUS = "(lower(a.status) in ('confirmed','accepted') or lower(coalesce(a.status,'pending')) = 'pending' and a.startTime > :now)";
    String BUSY_WINDOW = "from Appointment a where a.startTime < :end and a.finishTime > :start and " + BUSY_STATUS;

    // The assigned pending visit already occupies its window. Lock the target by PK;
    // an overlapping-row locking scan would also wait behind unrelated confirmations.
    interface ConfirmationCheck {
        Integer getAid();
        Long getConflicts();
    }
    @org.springframework.data.jpa.repository.Lock(javax.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select target.aid as aid, (select count(a.aid) from Appointment a where a.aid<>target.aid "
            + "and (a.groomer.gid=target.groomer.gid or a.pet.pid=target.pet.pid) "
            + "and a.startTime < target.finishTime and a.finishTime > target.startTime and " + BUSY_STATUS
            + ") as conflicts from Appointment target where target.aid=:id")
    ConfirmationCheck lockConfirmationWindow(@Param("id") Integer id, @Param("now") Timestamp now);
    String BUSY_SCHEDULE = "select new com.cpt202.appointment_system.Models.ScheduleEntry(a.aid, a.pet.pid, a.pet.firebaseKey, a.groomer.gid, a.startTime, a.finishTime, a.status) "
            + BUSY_WINDOW + " order by a.aid";
    interface StaffVisit {
        boolean getStoreActive();
        String getDayHours();
        java.time.LocalDate getClosedOn();
        Groomer getStaff();
        Integer getAid();
        Integer getPetId();
        String getPetKey();
        Timestamp getStartTime();
        Timestamp getFinishTime();
        String getStatus();
    }

    // Keep idle staff and visits of unavailable staff (a pet can still be busy there).
    @Query("select s.active as storeActive, value(h) as dayHours, key(c) as closedOn, " +
           "g as staff, a.aid as aid, p.pid as petId, p.firebaseKey as petKey, " +
           "a.startTime as startTime, a.finishTime as finishTime, a.status as status " +
           "from Store s left join s.hours h with key(h)=?4 left join s.closures c with key(c)=?5 " +
           "left join Groomer g on g.gid is not null " +
           "left join Appointment a on a.groomer=g and a.startTime < ?2 and a.finishTime > ?1 " +
           "and (lower(a.status) in ('confirmed','accepted') or lower(coalesce(a.status,'pending'))='pending' and a.startTime > ?3) " +
           "left join a.pet p where s.id=1 order by g.gid, a.aid")
    List<StaffVisit> staffVisits(Timestamp start, Timestamp end, Timestamp now, int weekday, java.time.LocalDate date);

    @org.springframework.data.jpa.repository.Lock(javax.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select a.aid from Appointment a where a.aid=?1")
    Integer lockAppointmentId(Integer aid);

    @Query("select distinct a from Appointment a left join fetch a.pet left join fetch a.user " +
           "left join fetch a.groomer left join fetch a.serviceType left join fetch a.items where a.aid=?1")
    Appointment withDetails(Integer aid);

    // Time-only edits: lock the appointment and its current pet together, after staff.
    @org.springframework.data.jpa.repository.Lock(javax.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from Appointment a join fetch a.pet p join fetch a.user "
            + "join fetch a.groomer join fetch a.serviceType left join fetch a.items "
            + "where a.aid=:id and a.user.uid=:uid and a.groomer.gid=:gid and p.firebaseKey=:key")
    Appointment lockForReschedule(@Param("id") Integer id, @Param("uid") Integer uid,
            @Param("gid") Integer gid, @Param("key") String key);

    @Query(BUSY_SCHEDULE)
    List<com.cpt202.appointment_system.Models.ScheduleEntry> findSchedule(@Param("start") Timestamp start, @Param("end") Timestamp end, @Param("now") Timestamp now);

    @org.springframework.data.jpa.repository.Lock(javax.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query(BUSY_SCHEDULE)
    List<com.cpt202.appointment_system.Models.ScheduleEntry> lockScheduleEntries(@Param("start") Timestamp start, @Param("end") Timestamp end, @Param("now") Timestamp now);

    @Query("select a.groomer.gid from Appointment a where a.aid = :aid")
    java.util.Optional<Integer> findAssignedGroomerId(@Param("aid") Integer aid);

    @Query("select a.user.uid from Appointment a where a.aid = :aid")
    java.util.Optional<Integer> findOwnerUid(@Param("aid") Integer aid);

    @Query("select a from Appointment a where a.aid <> :aid and (a.groomer.gid = :groomer or a.pet.pid = :pet) "
            + "and a.startTime >= :dayStart and a.startTime < :end and (a.finishTime is null or a.finishTime <= a.startTime) and " + BUSY_STATUS)
    List<Appointment> findUnfinishedIntervals(@Param("aid") Integer aid, @Param("groomer") Integer groomer,
            @Param("pet") Integer pet, @Param("dayStart") Timestamp dayStart, @Param("end") Timestamp end, @Param("now") Timestamp now);
    @Override
    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"user", "pet", "groomer", "serviceType"})
    List<Appointment> findAll();

    @Override
    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"user", "pet", "groomer", "serviceType"})
    java.util.Optional<Appointment> findById(Integer id);
    @Query("select a.aid from Appointment a where lower(coalesce(a.status, 'pending')) = 'pending' and a.startTime <= :now order by a.aid")
    List<Integer> findDueIds(@Param("now") Timestamp now, org.springframework.data.domain.Pageable page);

    @org.springframework.data.jpa.repository.Lock(javax.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from Appointment a where a.aid in :ids and lower(coalesce(a.status, 'pending')) = 'pending' and a.startTime <= :now order by a.aid")
    List<Appointment> lockDue(@Param("ids") List<Integer> ids, @Param("now") Timestamp now);

    @Query("select a.firebaseLockKey, a.status, a.startTime from Appointment a where a.firebaseLockKey in :paths")
    List<Object[]> bookingGuards(@Param("paths") List<String> paths);
    // Fetch items only for the first upcoming appointment, without paginating a collection join.
    String NEXT_UPCOMING = "x.user.uid=:owner and x.startTime>:now and lower(coalesce(x.status,'pending')) in ('pending','confirmed','accepted')";
    @Query("select distinct a from Appointment a left join fetch a.pet left join fetch a.user "
            + "left join fetch a.groomer left join fetch a.serviceType left join fetch a.items "
            + "where a.user.uid=:owner and a.startTime>:now and lower(coalesce(a.status,'pending')) in ('pending','confirmed','accepted') "
            + "and not exists (select x.aid from Appointment x where " + NEXT_UPCOMING
            + " and (x.startTime<a.startTime or (x.startTime=a.startTime and x.aid<a.aid)))")
    List<Appointment> nextForCustomer(@Param("owner") Integer owner, @Param("now") Timestamp now);

    String CURRENT_STATUS = "case when lower(coalesce(a.status, 'pending')) = 'accepted' then 'confirmed' "
            + "when lower(a.status) = 'finished' then 'completed' "
            + "when lower(coalesce(a.status, 'pending')) = 'pending' and a.startTime <= :now then 'expired' "
            + "else lower(coalesce(a.status, 'pending')) end";
    String UPCOMING = "a.startTime > :now and (" + CURRENT_STATUS + ") in ('pending','confirmed')";
    @Query("select count(a) from Appointment a where a.user.uid = :uid and (" + CURRENT_STATUS
            + ") in ('pending','confirmed') and (a.startTime > :now or a.finishTime > :now)")
    long countOpenForCustomer(@Param("uid") Integer uid, @Param("now") Timestamp now);

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"user", "pet", "groomer", "serviceType"})
    org.springframework.data.domain.Slice<Appointment> findByUserUid(Integer uid, org.springframework.data.domain.Pageable page);

    @Query("select a from Appointment a where (:owner is null or a.user.uid = :owner) and (:status is null or " + CURRENT_STATUS + " = :status)")
    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"user", "pet", "groomer", "serviceType"})
    List<Appointment> findVisible(@Param("owner") Integer owner, @Param("status") String status, @Param("now") Timestamp now,
            org.springframework.data.domain.Pageable pageable);
    @Query("select count(a) from Appointment a where " + CURRENT_STATUS + " = :status")
    long countCurrent(@Param("status") String status, @Param("now") Timestamp now);
    @Query("select g, (select count(a) from Appointment a where a.groomer = g and " + UPCOMING + ") from Groomer g order by g.gid")
    List<Object[]> staffWithUpcomingCounts(@Param("now") Timestamp now);

    String MANAGER_WINDOW = " from Appointment a where (:status is null or (" + CURRENT_STATUS + ") = :status) "
            + "and (:dayStart is null or (a.startTime >= :dayStart and a.startTime < :dayEnd)) "
            + "and (:groomer is null or a.groomer.gid = :groomer) ";
    // Apply the queue order before LIMIT, including legacy statuses and expired requests.
    String MANAGER_ORDER = " order by case (" + CURRENT_STATUS + ") when 'pending' then 0 when 'confirmed' then 1 "
            + "when 'completed' then 2 when 'rejected' then 3 when 'cancelled' then 4 else 5 end, "
            + "case when (" + CURRENT_STATUS + ") in ('pending','confirmed') then a.startTime else null end asc, "
            + "a.startTime desc, a.aid desc";
    @Query(value = "select a" + MANAGER_WINDOW + MANAGER_ORDER, countQuery = "select count(a)" + MANAGER_WINDOW)
    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"user", "pet", "groomer", "serviceType"})
    org.springframework.data.domain.Page<Appointment> managerQueue(@Param("status") String status, @Param("now") Timestamp now,
            @Param("dayStart") Timestamp dayStart, @Param("dayEnd") Timestamp dayEnd, @Param("groomer") Integer groomer,
            org.springframework.data.domain.Pageable pageable);

    String SQL_STATUS = "case when lower(coalesce(a.status, 'pending')) = 'accepted' then 'confirmed' "
            + "when lower(a.status) = 'finished' then 'completed' "
            + "when lower(coalesce(a.status, 'pending')) = 'pending' and a.start_time <= :now then 'expired' "
            + "else lower(coalesce(a.status, 'pending')) end";
    String SQL_PERIOD = " (:fromTime is null or a.start_time >= :fromTime) and (:toTime is null or a.start_time < :toTime) ";
    @Query("select a from Appointment a where (:owner is null or a.user.uid = :owner) and (:status is null or " + CURRENT_STATUS + " = :status) "
            + "and (:dayStart is null or (a.startTime >= :dayStart and a.startTime < :dayEnd)) "
            + "and (:groomer is null or a.groomer.gid = :groomer) "
            + "and (:view in ('all','today') or (:view = 'upcoming' and " + UPCOMING + ") "
            + "or (:view = 'history' and (a.startTime <= :now or (" + CURRENT_STATUS + ") not in ('pending','confirmed'))) "
            + "or (:view = 'agenda' and (" + CURRENT_STATUS + ") in ('pending','confirmed','completed')))")
    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"user", "pet", "groomer", "serviceType"})
    List<Appointment> findVisibleInWindow(@Param("owner") Integer owner, @Param("status") String status, @Param("now") Timestamp now,
            @Param("view") String view, @Param("dayStart") Timestamp dayStart, @Param("dayEnd") Timestamp dayEnd,
            @Param("groomer") Integer groomer, org.springframework.data.domain.Pageable pageable);
    @Query(value = "select count(distinct a.uid) from appointment a where " + SQL_PERIOD
            + "and (" + SQL_STATUS + ") = 'completed'", nativeQuery = true)
    long reportUniqueCustomerCount(@Param("fromTime") Timestamp from, @Param("toTime") Timestamp to, @Param("now") Timestamp now);
    String DAILY = "select cast(a.start_time as date), " + SQL_STATUS + ", count(*), sum(coalesce(bill.amount,floor(a.totalprice),0)), sum(coalesce(bill.amount,0)) "
            + "from appointment a left join invoices bill on bill.aid=a.aid where " + SQL_PERIOD + "group by cast(a.start_time as date), " + SQL_STATUS;
    String SERVICE_NAME = "case when i.aid is null then s.service_name else i.service_name end";
    String SERVICE_ROWS = "from appointment a left join appointment_item i on i.aid=a.aid join service_type s on s.sid=a.sid where "
            + SQL_PERIOD + " and (" + SQL_STATUS + ") not in ('cancelled','rejected','expired') "
            + "group by " + SERVICE_NAME;
    // One statement per summary. The final column distinguishes daily and service rows.
    String REPORT_SUMMARY = "select d.*, 0 from (" + DAILY + ") d"
            + " union all select null, " + SERVICE_NAME + ", count(*), 0, 0, 1 " + SERVICE_ROWS;
    @Query(value = REPORT_SUMMARY
            + " union all select null, null, (select count(*) from user where type=0), "
            + "0, " // petCount is supplied by ManagerController from the manager pet catalog
            + "(select count(*) from appointment a where " + SQL_STATUS + "='pending'), 2", nativeQuery = true)
    List<Object[]> dashboardSummary(@Param("fromTime") Timestamp from, @Param("toTime") Timestamp to, @Param("now") Timestamp now);

    @Query(value = REPORT_SUMMARY, nativeQuery = true)
    List<Object[]> reportSummary(@Param("fromTime") Timestamp from, @Param("toTime") Timestamp to, @Param("now") Timestamp now);

    @org.springframework.data.jpa.repository.Lock(javax.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from Appointment a where a.startTime < ?2 and a.finishTime > ?1 order by a.aid")
    List<Appointment> lockOverlapping(Timestamp start, Timestamp end);


    public List<Appointment> findByUser(User user);
    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"user", "pet", "groomer", "serviceType"})
    List<Appointment> findByStartTimeLessThanAndFinishTimeGreaterThan(Timestamp end, Timestamp start);
    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"user", "pet", "groomer", "serviceType"})
    List<Appointment> findByStartTimeGreaterThanEqualAndStartTimeLessThan(Timestamp start, Timestamp end);

    // Appointment can be searched by username
    // ZYH TODO: I do not realy know how to form the function name (if any problem,
    // please change it)
    public List<Appointment> findByUserUsernameContaining(String username);

    @Query("select a from Appointment a where a.user.username like concat('%', ?1, '%')")
    public List<Appointment> findByUserContaining(String username);

    public Appointment findByAid(Integer aid);

    @Transactional(timeout = 10)
    @Query(value = "SELECT * FROM appointment WHERE gid = ?1", nativeQuery = true)
    public List<Appointment> findByGroomer(Integer gid);

    @Transactional(timeout = 10)
    @Query(value = "SELECT * FROM appointment WHERE pid = ?1", nativeQuery = true)
    public List<Appointment> findByPet(Integer pid);

    @Transactional(timeout = 10)
    @Query(value = "SELECT * FROM appointment WHERE sid = ?1", nativeQuery = true)
    public List<Appointment> findBySid(Integer sid);

    @Transactional(timeout = 10)
    @Query(value = "SELECT * FROM appointment WHERE totalprice = ?1", nativeQuery = true)
    public List<Appointment> findBytotalPrice(Double price);

    @Transactional(timeout = 10)
    @Query(value = "SELECT * FROM appointment WHERE gid = ?1", nativeQuery = true)
    public List<Appointment> findByGid(Integer gid);

    @Transactional(timeout = 10)
    @Query(value = "SELECT * FROM appointment WHERE status = :status", nativeQuery = true)
    public List<Appointment> findByStatus(@Param("status") String status);

    @Transactional(timeout = 10)
    @Query(value = "SELECT * FROM appointment WHERE pid = ?1", nativeQuery = true)
    public List<Appointment> findByPid(Integer pid);

    @Transactional(timeout = 10)
    @Query(value = "SELECT * FROM appointment WHERE uid = ?1", nativeQuery = true)
    public List<Appointment> findByUid(Integer uid);

    // @Transactional(timeout = 10)
    // @Query(value = "SELECT * FROM appointment WHERE service_name = :serviceType", nativeQuery = true)
    // public List<Appointment> findByService_type(@Param("serviceType") String serviceType);

    // @Transactional(timeout = 10)
    // @Query(value = "SELECT * FROM appointment WHERE service_name = :service_type", nativeQuery = true)
    // public List<Appointment> fetchByServiceType(@Param("service_type") String service_type);

    @Transactional
    @Modifying
    @Query(value = "UPDATE appointment SET `status` = ?2 WHERE aid = ?1", nativeQuery = true)
    public void updateStatusByAid(@Param("aid") Integer aid, @Param("status") String status);

    // WJT
    @Query("select a from Appointment a where a.serviceType.serviceName = ?1")
    public List<Appointment> findByserviceType(String servicetype);

    public List<Appointment> findByGroomer(Groomer groomer);

    @Query(value = "SELECT * FROM appointment WHERE finish_time BETWEEN ?1 AND ?2", nativeQuery = true)
    public List<Appointment> findAllByFinishTimeBetween(Timestamp start, Timestamp end);
    
    @Query(value = "SELECT YEAR(finish_time), COUNT(*) FROM appointment GROUP BY YEAR(finish_time)", nativeQuery = true)
    public List<Integer[]> findYearAndCount();

    // 使用@Query注解来指定自定义的JPQL语句，根据年份来查询sale
    @Query(value = "select * from appointment where YEAR(finish_time) = :year", nativeQuery = true)
    public List<Appointment> findByYear(@Param("year") int year);

    interface StoreVisit {
        Integer getAid();
        String getReference();
        Timestamp getStartTime();
        Timestamp getFinishTime();
    }

    // Only open visits can conflict. A closure needs just one local calendar day.
    @Query("select a.aid as aid, a.reference as reference, a.startTime as startTime, a.finishTime as finishTime " +
           "from Appointment a where ((lower(a.status)='pending' and a.startTime > ?1) " +
           "or (lower(a.status) in ('confirmed','accepted') and (a.finishTime > ?1 or a.startTime > ?1))) " +
           "and (?2 is null or a.startTime >= ?2) and (?3 is null or a.startTime < ?3) order by a.startTime")
    List<StoreVisit> upcomingForStore(Timestamp now, Timestamp dayStart, Timestamp dayEnd);
}
