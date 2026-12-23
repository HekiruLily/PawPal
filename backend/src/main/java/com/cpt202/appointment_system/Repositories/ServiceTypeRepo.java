package com.cpt202.appointment_system.Repositories;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

import java.util.List;

import com.cpt202.appointment_system.Models.Appointment;
import com.cpt202.appointment_system.Models.ServiceType;

public interface ServiceTypeRepo extends JpaRepository<ServiceType, Integer>{
    java.util.Optional<ServiceType> findByFirebaseKey(String firebaseKey);
    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = "packageItems")
    List<ServiceType> findByFirebaseKeyIn(java.util.Collection<String> firebaseKeys);
    
    @Query("select distinct s from ServiceType s left join fetch s.packageItems where s.firebaseKey=:key "
            + "and not exists (select a.aid " + AppointmentRepo.BUSY_WINDOW
            + " and (:editing is null or a.aid<>:editing) and (:staff is null or a.groomer.gid=:staff or a.pet.pid=:pet))")
    java.util.Optional<ServiceType> linkedWhenFree(@Param("key") String key, @Param("staff") Integer staff,
            @Param("pet") Integer pet, @Param("start") java.sql.Timestamp start, @Param("end") java.sql.Timestamp end,
            @Param("now") java.sql.Timestamp now, @Param("editing") Integer editing);

    public ServiceType  findBySid(Integer sid);

    public List<ServiceType> findAll();

    public List<ServiceType> findByServiceName(String serviceName);

    @SuppressWarnings("unchecked")
    public ServiceType save(ServiceType service);

    public void deleteById(Integer sid);

    @Transactional(timeout = 10)
    @Query(value = "SELECT * FROM service_type a WHERE LOWER(a.service_name) like %?1%", nativeQuery = true)
    public List<ServiceType> findByServiceNameContaining(@Param("keyword") String keyword);

}
