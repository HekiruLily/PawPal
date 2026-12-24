package com.cpt202.appointment_system.Models;

import java.time.OffsetDateTime;

public record AppointmentRescheduleForm(OffsetDateTime startTime, Long version) {}
