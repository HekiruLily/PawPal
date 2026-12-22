package com.cpt202.appointment_system.Models;

import javax.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

@Entity @Table(name="invoices") @Getter @Setter
public class Invoice {
    @Id private Integer aid;
    private long amount;
    private long discount;
    private String method;
    private Instant paidAt;
    private Integer collectedBy;
    private String storeName;
    private String address;
    private String petName;
    private String groomerName;
    @Lob @com.fasterxml.jackson.annotation.JsonIgnore
    private String lineItems;
}
