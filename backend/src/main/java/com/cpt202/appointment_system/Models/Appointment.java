package com.cpt202.appointment_system.Models;
import java.sql.Date;
import java.sql.Time;
import java.sql.Timestamp;

import javax.persistence.Column;
import javax.persistence.Entity;
import javax.persistence.GeneratedValue;
import javax.persistence.GenerationType;
import javax.persistence.Id;
import javax.persistence.JoinColumn;
import javax.persistence.ManyToOne;
import org.springframework.format.annotation.DateTimeFormat;
import com.fasterxml.jackson.annotation.JsonFormat;
import lombok.Data;

@Data
@Entity
@javax.persistence.Table(indexes = {
    @javax.persistence.Index(name = "idx_appointment_start", columnList = "startTime"),
    @javax.persistence.Index(name = "idx_appointment_owner_start", columnList = "uid,startTime"),
    @javax.persistence.Index(name = "idx_appointment_status_start", columnList = "status,startTime")
})
public class Appointment {
    private java.time.Instant updatedAt;

    @javax.persistence.PrePersist
    @javax.persistence.PreUpdate
    private void markUpdated() { updatedAt = java.time.Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MILLIS); }

    @Column(length = 512)
    private String firebaseLockKey;
    @javax.persistence.Version
    private Long version;
    @Column(unique = true, length = 32)
    private String reference;
    private String petName;
    private Integer durationMinutes;
    private Long subtotal;
    private Long discount;
    private Integer editCount = 0;
    @org.hibernate.annotations.BatchSize(size = 50)
    @javax.persistence.ElementCollection
    @javax.persistence.CollectionTable(name = "appointment_item", joinColumns = @JoinColumn(name = "aid"))
    @javax.persistence.OrderColumn(name = "item_order")
    private java.util.List<AppointmentItem> items = new java.util.ArrayList<>();

    
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(columnDefinition = "int(7)")
    private Integer aid;

    @Column(columnDefinition = "Timestamp DEFAULT CURRENT_TIMESTAMP", nullable = false)
    @DateTimeFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    @JsonFormat(timezone = "Asia/Ho_Chi_Minh",pattern = "yyyy-MM-dd'T'HH:mm:ssXXX")//bowen li's modification
    private Timestamp createTime;

    @Column(columnDefinition = "Timestamp", nullable = false)
    @DateTimeFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    @JsonFormat(timezone = "Asia/Ho_Chi_Minh",pattern = "yyyy-MM-dd'T'HH:mm:ssXXX")//bowen li's modification
    private Timestamp startTime;

    /* @Column(columnDefinition = "tinyint", nullable = false)
        ZYH's modification: change the type of status from tinyint to varchar(50)
        The status of an appointment may be something like "pending", "accepted", "finished", "cancelled":
            When an appointment is created, the status is "pending"
            When an appointment is accepted, the status is "accepted"
            When an appointment is finished, the status is "finished"
            When an appointment is cancelled, the status is "cancelled"
    */

    @Column(columnDefinition = "varchar(50)", nullable = false)
    private String status;

    //Bowen Li's modification
    //Actually create a new constructor can slove this problem I add a pet Object below
    //you can try to use pid to modify it
    // @Column(columnDefinition = "varchar(50)", nullable = false)
    // private String petName;
    
    @ManyToOne
    @JoinColumn(name="sid",referencedColumnName = "sid",nullable = false)
    private ServiceType serviceType;

    @ManyToOne
    @JoinColumn(name = "gid", referencedColumnName = "gid", nullable = false)
    private Groomer groomer;

    @ManyToOne
    @JoinColumn(name = "uid", referencedColumnName = "uid", nullable = false)
    private User user;

    @ManyToOne//bowenli's modification
    @JoinColumn(name = "pid", referencedColumnName = "pid", nullable = false)
    // delete foreign key may be better
    // @Column(name="pid", columnDefinition = "int", nullable = false)
    private Pet pet;

    @Column(columnDefinition = "Timestamp", nullable = true)
    @DateTimeFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    @JsonFormat(timezone = "Asia/Ho_Chi_Minh",pattern = "yyyy-MM-dd'T'HH:mm:ssXXX")//bowen li's modification
    private Timestamp finishTime;
    
    @Column(columnDefinition = "Timestamp", nullable = true)
    @DateTimeFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    @JsonFormat(timezone = "Asia/Ho_Chi_Minh",pattern = "yyyy-MM-dd'T'HH:mm:ssXXX")//bowen li's modification
    private Timestamp cancelTime;

    //bowen li's modification
    @Column(columnDefinition = "Double", nullable = true)
    private Double totalprice;
    
    public Appointment(){
        
    }


    public Appointment(Integer aid, Timestamp createTime, Timestamp startTime, String status, ServiceType serviceType,
            Groomer groomer, User user, Pet pet, Timestamp finishTime, Timestamp cancelTime, Double totalprice) {
        this.aid = aid;
        this.createTime = createTime;
        this.startTime = startTime;
        this.status = status;
        this.serviceType = serviceType;
        this.groomer = groomer;
        this.user = user;
        this.pet = pet;
        this.finishTime = finishTime;
        this.cancelTime = cancelTime;
        this.totalprice = totalprice;
    }



    public Appointment(Timestamp startTime, ServiceType serviceType, Groomer groomer, User user, Pet pet) {
        this.startTime = startTime;
        this.serviceType = serviceType;
        this.groomer = groomer;
        this.user = user;
        this.pet = pet;
    }

    
    
    // public Appointment(Timestamp startTime, ServiceType serviceType, Groomer groomer, User user, Pet pet, Double totalprice) {
    //     this.startTime = startTime;
    //     this.serviceType = serviceType;
    //     this.groomer = groomer;
    //     this.user = user;
    //     this.pet = pet;
    //     this.totalprice = totalprice;
    // }


    public Appointment(Integer aid) {
        this.aid = aid;
    }


}
