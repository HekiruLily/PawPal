package com.cpt202.appointment_system.Models;

import java.time.LocalDate;
import java.util.*;
import javax.persistence.*;
import lombok.Getter;
import lombok.Setter;

@Getter @Setter @Entity @Table(name = "stores")
public class Store {
    @Id private Integer id = 1;
    @Version private long version;
    private String name = "PawPal";
    private String address = "";
    private String phone = "";
    private String email = "";
    @Column(length = 1000) private String description = "";
    @Column(length = 1024) private String imageUrl = "";
    private boolean active = true;

    // ISO weekdays 1..7. Missing days are closed.
    @ElementCollection
    @CollectionTable(name = "store_working_hours", joinColumns = @JoinColumn(name = "store_id"))
    @MapKeyColumn(name = "weekday_no")
    @Column(name = "time_range", length = 11)
    private Map<Integer,String> hours = new TreeMap<>();

    @ElementCollection
    @CollectionTable(name = "store_closures", joinColumns = @JoinColumn(name = "store_id"))
    @MapKeyColumn(name = "closed_on")
    @Column(name = "reason")
    private Map<LocalDate,String> closures = new TreeMap<>();
}
