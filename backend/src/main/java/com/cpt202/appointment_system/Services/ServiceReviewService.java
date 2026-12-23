package com.cpt202.appointment_system.Services;

import java.time.Instant;
import java.util.List;
import javax.persistence.*;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.cpt202.appointment_system.Models.*;
import com.cpt202.appointment_system.Repositories.*;
import com.cpt202.appointment_system.Common.*;
import static com.cpt202.appointment_system.Common.ApiException.require;

@Service
@Transactional(readOnly=true)
public class ServiceReviewService {
    private final ServiceReviewRepo reviews;
    private final EntityManager em;
    public ServiceReviewService(ServiceReviewRepo reviews,EntityManager em) {
        this.reviews=reviews; this.em=em;
    }

    public record Input(Integer stars, String content, String imageUrl) {}
    public record Response(String reply) {}
    public record PendingPage(List<ServiceReview> items, int page, boolean hasNext) {}

    @Transactional
    public ServiceReview create(User customer, Integer aid, Input input) {
        Appointment a=em.find(Appointment.class,aid,LockModeType.PESSIMISTIC_WRITE);
        if (a==null || !customer.getUid().equals(a.getUser().getUid())) throw new ApiException(404,"Không tìm thấy lịch.");
        require("completed".equals(AppointmentStatus.current(a)),"Chỉ được đánh giá lịch hoàn thành.");
        Invoice invoice = em.find(Invoice.class, aid);
        require(invoice != null && InvoiceService.validMethod(invoice.getMethod()),
                "Cần hóa đơn có phương thức thanh toán hợp lệ trước khi đánh giá.");
        require(input.stars()!=null && input.stars()>=1 && input.stars()<=5,"Chọn từ 1 đến 5 sao.");
        if (reviews.existsById(aid)) throw new ApiException(409,"Bạn đã đánh giá lịch này.");
        ServiceReview review=new ServiceReview();
        review.setId(aid); review.setCreatedAt(Instant.now());
        review.setUsername(customer.getName()==null?"Khách hàng":customer.getName());
        review.setServiceNames(StoreService.text(ApiViews.serviceNames(a),1000,true));
        review.setStars(input.stars()); review.setContent(StoreService.text(input.content(),500,false));
        review.setImageUrl(StoreService.image(input.imageUrl()));
        em.persist(review);
        return review;
    }

    public ServiceReview find(Integer aid) { return reviews.findById(aid).orElse(null); }

    public PendingPage pending(int page) {
        require(page>=0 && page<100000,"Trang không hợp lệ.");
        var slice = reviews.findByReplyIsNullOrderByCreatedAtDescIdDesc(PageRequest.of(page, 25));
        return new PendingPage(slice.getContent(), page, slice.hasNext());
    }

    @Transactional
    public ServiceReview reply(User manager,Integer aid,Response input) {
        ServiceReview review=em.find(ServiceReview.class,aid,LockModeType.PESSIMISTIC_WRITE);
        if (review==null) throw new ApiException(404,"Không tìm thấy đánh giá.");
        if (review.getReply()!=null) throw new ApiException(409,"Đánh giá đã được trả lời.");
        review.setReply(StoreService.text(input.reply(),500,true));
        review.setRepliedBy(manager.getUid()); review.setRepliedAt(Instant.now());
        return review;
    }
}
