package com.cpt202.appointment_system.Models;

import java.time.LocalDate;
import java.util.HashSet;
import java.util.Set;
import lombok.Data;

/** Legacy SQL catalog input; Firebase links cannot be assigned by a request. */
@Data
public class ServiceTypeForm {
    private String serviceName, category, imageURL, description;
    private Integer serviceTime, basicPrice;
    private Integer discountPercent = 0;
    private Boolean active = true, veterinary = false;
    private LocalDate promotionStart, promotionEnd;
    private Set<Integer> packageItems = new HashSet<>();
    public ServiceType toServiceType() {
        ServiceType s = new ServiceType();
        s.setServiceName(serviceName); s.setCategory(category); s.setImageURL(imageURL); s.setDescription(description);
        s.setServiceTime(serviceTime); s.setBasicPrice(basicPrice); s.setDiscountPercent(discountPercent);
        s.setActive(active); s.setVeterinary(veterinary); s.setPromotionStart(promotionStart); s.setPromotionEnd(promotionEnd);
        s.setPackageItems(packageItems == null ? new HashSet<>() : new HashSet<>(packageItems)); return s;
    }
}
