package com.cpt202.appointment_system.Services;

import java.time.Instant;
import java.util.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.cpt202.appointment_system.Models.*;
import com.cpt202.appointment_system.Repositories.*;
import com.cpt202.appointment_system.Common.*;
import static com.cpt202.appointment_system.Common.ApiException.require;

@Service
public class InvoiceService {
    private final InvoiceRepo invoices;
    private final StoreRepo stores;
    private final ObjectMapper json;
    public InvoiceService(InvoiceRepo invoices, StoreRepo stores, ObjectMapper json) {
        this.invoices=invoices; this.stores=stores; this.json=json;
    }

    // Called once under the appointment write lock, in the completion transaction.
    @Transactional(propagation=org.springframework.transaction.annotation.Propagation.MANDATORY)
    public void issue(Appointment a, User manager, String method) {
        require(validMethod(method),"Cần xác nhận phương thức đã thu tiền.");
        require(a.getTotalprice()!=null && Double.isFinite(a.getTotalprice()) && a.getTotalprice()>=0
                && a.getTotalprice()==a.getTotalprice().longValue(),"Số tiền không hợp lệ.");
        Groomer groomer = a.getGroomer();
        if (groomer == null || groomer.getGid() == null || groomer.getName() == null || groomer.getName().isBlank()) {
            throw new ApiException(409, "Thiếu thông tin nhân viên. Kiểm tra lịch trước khi hoàn thành.");
        }
        if (invoices.existsById(a.getAid())) throw new ApiException(409,"Lịch đã có hóa đơn.");
        Store store=stores.findById(1).orElseThrow(()->new ApiException(503,"Chưa cấu hình cửa hàng."));
        Invoice bill=new Invoice();
        bill.setAid(a.getAid()); bill.setAmount(a.getTotalprice().longValue());
        bill.setDiscount(a.getDiscount()==null?0:a.getDiscount());
        bill.setMethod(method); bill.setPaidAt(Instant.now()); bill.setCollectedBy(manager.getUid());
        bill.setStoreName(store.getName());
        bill.setAddress(store.getAddress());
        bill.setGroomerName(groomer.getName());
        bill.setPetName(a.getPetName()==null?a.getPet().getName():a.getPetName());
        try { bill.setLineItems(json.writeValueAsString(ApiViews.items(a))); }
        catch (JsonProcessingException ex) { throw new IllegalStateException(ex); }
        invoices.save(bill);
    }

    static boolean validMethod(String method) {
        return "cash".equals(method) || "transfer".equals(method);
    }

    public Map<String,Object> find(Integer aid, User user) {
        InvoiceRepo.Receipt row = invoices.receipt(aid, user.getUid(), Integer.valueOf(1).equals(user.getType()));
        if (row == null) throw new ApiException(404, "Không tìm thấy lịch hẹn.");
        boolean customerOwner = Integer.valueOf(0).equals(user.getType());
        Invoice bill = "completed".equals(AppointmentStatus.normalize(row.getStatus())) ? row.getBill() : null;
        if (bill == null) return Map.of("paid", false, "canReview", false);
        ServiceReview review = row.getReview();
        Map<String,Object> data = new HashMap<>();
        data.put("paid", true);
        data.put("invoice", bill);
        data.put("canReview", customerOwner && review == null && validMethod(bill.getMethod()));
        if (review != null) data.put("review", review);
        try {
            data.put("items", json.readTree(bill.getLineItems()));
            return data;
        }
        catch (JsonProcessingException ex) { throw new IllegalStateException(ex); }
    }
}
