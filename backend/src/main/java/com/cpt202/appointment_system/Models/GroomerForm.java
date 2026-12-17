package com.cpt202.appointment_system.Models;

import lombok.Data;

/** Writable staff fields. IDs and derived appointment counts are server-owned. */
@Data
public class GroomerForm {
    private String name, gender, imageURL, phoneNumber, address, description, title, specialties;
    private Integer rank, experienceYears;
    private Boolean veterinary, acceptingAppointments;
    public Groomer toGroomer() {
        Groomer g = new Groomer();
        g.setName(name); g.setGender(gender); g.setImageURL(imageURL); g.setPhoneNumber(phoneNumber);
        g.setAddress(address); g.setDescription(description); g.setTitle(title); g.setSpecialties(specialties);
        g.setRank(rank); g.setExperienceYears(experienceYears); g.setVeterinary(veterinary);
        g.setAcceptingAppointments(acceptingAppointments); return g;
    }
}
