package com.cpt202.appointment_system.Repositories;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import com.cpt202.appointment_system.Models.Pet;
import com.cpt202.appointment_system.Models.User;

public interface PetRepo extends JpaRepository<Pet, Integer>{
    String ACTIVE_STANDALONE = "p.firebaseKey is null and (p.deleted = false or p.deleted is null) and p.type <> ''";

    @Query("select p from Pet p join fetch p.user where " + ACTIVE_STANDALONE)
    List<Pet> findActiveStandalonePets();

    @Query("select count(p) from Pet p join p.user where " + ACTIVE_STANDALONE)
    long countActiveStandalonePets();

    @Query("select p from Pet p join fetch p.user where p.user.uid = ?1 and " + ACTIVE_STANDALONE)
    List<Pet> findActiveStandalonePetsByOwner(Integer uid);

    @org.springframework.data.jpa.repository.Query("select p.pid from Pet p where p.firebaseKey = ?1")
    Integer findIdByFirebaseKey(String firebaseKey);
    @org.springframework.data.jpa.repository.Lock(javax.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select p from Pet p join fetch p.user where p.firebaseKey = ?1")
    java.util.Optional<Pet> lockByFirebaseKey(String key);

    java.util.Optional<Pet> findByFirebaseKey(String firebaseKey);

    @org.springframework.data.jpa.repository.Lock(javax.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select p from Pet p where p.pid = ?1")
    java.util.Optional<Pet> lockById(Integer pid);

    
    public List<Pet> findByUser(User user);

    public Pet  findByPid(Integer pid);
    
}
