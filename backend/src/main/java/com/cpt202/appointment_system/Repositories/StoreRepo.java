package com.cpt202.appointment_system.Repositories;

import com.cpt202.appointment_system.Models.Store;
import org.springframework.data.jpa.repository.*;
import javax.persistence.LockModeType;

public interface StoreRepo extends JpaRepository<Store,Integer> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from Store s where s.id=1")
    Store forUpdate();

    @Lock(LockModeType.PESSIMISTIC_READ)
    @Query("select s from Store s left join fetch s.hours left join fetch s.closures where s.id=1")
    Store forBooking();

    @EntityGraph(attributePaths = {"hours","closures"})
    @Query("select distinct s from Store s where s.id=1")
    Store settings();
}
