package com.cpt202.appointment_system.Models;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.databind.JsonNode;
import lombok.Getter;
import static com.cpt202.appointment_system.Common.ApiException.require;

/** Typed transition input while preserving rejection of string IDs/versions. */
@Getter
public class AppointmentStatusForm {
    private final String status;
    @JsonProperty private String paymentMethod;
    private final Integer groomerId;
    private final Long version;
    @JsonCreator
    public AppointmentStatusForm(@JsonProperty("status") JsonNode status,
            @JsonProperty("groomerId") JsonNode groomerId, @JsonProperty("version") JsonNode version) {
        this.status = status != null && status.isTextual() ? status.asText() : "invalid";
        if (groomerId == null || groomerId.isNull()) this.groomerId = null;
        else {
            require(groomerId.isNumber() && groomerId.canConvertToInt() && groomerId.doubleValue() == groomerId.intValue(), "ID phải là số nguyên hợp lệ.");
            this.groomerId = groomerId.intValue();
        }
        if (version == null || version.isNull()) this.version = null;
        else {
            require(version.isNumber() && version.canConvertToLong() && version.doubleValue() == version.longValue(), "version phải là số nguyên.");
            this.version = version.longValue();
        }
    }
}
