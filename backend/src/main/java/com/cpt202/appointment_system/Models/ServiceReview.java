package com.cpt202.appointment_system.Models;

import javax.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

@Entity @Table(name="service_reviews") @Getter @Setter
public class ServiceReview {
    @Id private Integer id;
    private String username;
    @Column(length=1000) private String serviceNames;
    private int stars;
    @Column(length=500) private String content;
    @Column(length=1024) private String imageUrl;
    private Instant createdAt;
    @Column(length=500) private String reply;
    private Integer repliedBy;
    private Instant repliedAt;
    @Version private long version;
}
