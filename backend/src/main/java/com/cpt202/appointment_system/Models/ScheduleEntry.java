package com.cpt202.appointment_system.Models;

import java.util.Date;

/** Scheduling needs identifiers and intervals, without loading catalog/profile entities. */
public record ScheduleEntry(Integer aid, Integer petId, String firebasePetKey, Integer groomerId,
        Date startTime, Date finishTime, String status) {}
