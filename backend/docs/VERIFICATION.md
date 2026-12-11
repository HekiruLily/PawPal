# Kết quả kiểm tra backend

Ngày kiểm tra: 23/11/2026. Mã nền: `75f1b0c628c6ff1e07f812848206a87e8a386863`, nhánh làm việc local `feature/demo-backend`.

## Đã thực hiện

- Biên dịch bằng JDK 17, giữ target Java 16; đóng gói Spring Boot JAR.
- Bộ test đầy đủ dùng H2 MySQL mode: 56 test, không lỗi và không bỏ qua.
- Chạy riêng `BookingIntegrationTest` và `LoginThenMakeAppointmentTest` trên MySQL 8.0.46 trong container độc lập: 20 test, không lỗi và không bỏ qua. Có kiểm tra hai thread tranh cùng slot chỉ tạo một lịch, nhiều dịch vụ, snapshot, version, chuyển trạng thái, quyền sở hữu, slot, upload, thông báo, hết hạn và báo cáo/CSV.
- Smoke test JAR thật qua HTTP với cookie session, kết nối database MySQL thử mang schema cũ.
- Xác nhận nâng cấp cột password từ 15 lên 100 ký tự và mật khẩu rõ được chuyển thành BCrypt dài 60 ký tự sau đăng nhập.
- Xác nhận dữ liệu cũ `Accepted` được trả thành `confirmed`; lịch có giá cũ 777 giữ nguyên snapshot `Original bath`, dù dịch vụ hiện tại đã đổi tên và giá thành 999999.
- Đăng xuất hủy phiên; yêu cầu lấy phiên sau đó trả HTTP 401.
- Container/database và server thử được dừng sau kiểm tra. Không sử dụng database dự án thật, không gửi email thật và không thay frontend.

## Giới hạn nghiệm thu

- Chưa nối app React Native với các API mới hoặc build app Android/iOS.
- SMTP thật cần được cấu hình và nghiệm thu việc nhận email; test không gửi thư ra ngoài.
- Đơn vị tiền và múi giờ của dữ liệu lịch sử thực tế cần được nhóm xác nhận. Không tự đổi số tiền cũ bằng tỷ giá suy đoán.
- Ảnh `/g-images/`, `/u-images/` của web cũ cần chuyển hoặc cấu hình theo hướng dẫn SETUP; ảnh upload mới dùng `/uploads/`.

Hướng dẫn chạy ở [SETUP.md](SETUP.md), hợp đồng frontend–backend ở [API.md](API.md). Chưa commit/push thay đổi lên GitHub.


## Tối ưu hiệu năng — 11/12/2026

- Giữ nguyên cấu trúc và tên file. Không thêm dependency.
- BookingService.quote đọc trực tiếp Firebase và không ghi danh mục/khóa lịch nhân viên. Create/edit vẫn đọc lại danh mục, kiểm tra báo giá và giữ khóa bảo vệ lịch. Dùng chung logic tính giá/ưu đãi.
- FirebaseService.readMany dùng tối đa 8 thread đọc, khử đường dẫn trùng trong một batch, đóng executor theo vòng đời service. Không cache token, quyền hoặc danh mục giữa các request. Vẫn kiểm tra token bị thu hồi và quyền manager mới nhất. FirebaseBridgeService đọc quyền/hồ sơ trước khi mở transaction đồng bộ tài khoản.
- Danh sách lịch khách hàng lọc theo chủ sở hữu tại repository; slots chỉ lấy lịch giao với ngày chọn; báo cáo giới hạn khoảng ngày tại SQL. Giữ nguyên response API và các màn hình cũ, chưa thay hợp đồng API sang phân trang.
- updatedAt chuẩn hóa độ chính xác mili giây để response sau lưu khớp giá trị đọc lại từ MySQL.
- Maven verify: 83 test đạt, gồm đọc Firebase song song, lỗi đọc phải chặn, báo giá không ghi SQL và giá mới vẫn áp dụng. 8 kiểm tra Firebase cloud + MySQL Docker thật đạt; lịch QA đã hủy và thú cưng thử đã xóa.
- Đo lại cùng 4 API profile/appointments/packageQuote/dashboard, 20 request/API/mức tải, mức đồng thời 1/5/10, tổng 240 request: 0 lỗi.
- Đồng thời 1: p95 1482.77 → 596.55 ms (giảm 59.8%); throughput 1.27 → 2.08 req/s.
- Đồng thời 5: p95 1472.06 → 627.31 ms (giảm 57.4%); throughput 5.58 → 10.41 req/s.
- Đồng thời 10: p95 4316.86 → 622.92 ms (giảm 85.6%); throughput 6.02 → 20.28 req/s.
- Báo giá gói ở mức 10: p95 4416 → 647.22 ms (giảm khoảng 85.3%). Có một request profile 2280.64 ms ở mức 1; không loại request này khỏi thống kê.
- Giới hạn: kiểm tra ngắn trên localhost, hai tài khoản QA, dữ liệu nhỏ; số lịch từ 10 lên 12 do các lịch hồi quy đã hủy. Mạng Firebase và trạng thái JVM khác giữa lượt. Chưa đo tải ghi lịch đồng thời/soak test/quy mô dữ liệu lớn, nên không suy ra khả năng production từ các con số này.
- Chi tiết cục bộ: _pawpal_audit_tmp/backend-performance-comparison.json. Backend JAR tối ưu đang chạy với MySQL Docker và Firebase thật; chưa kiểm tra lại UI Android ở lượt này.

- RAM resident sau đo: 349.9 MB (lượt trước 266.3 MB); private memory 385.3 MB (trước 371.6 MB). Đây là snapshot JVM khác thời điểm, chưa có đo heap/GC dài hạn để kết luận nguyên nhân tăng RAM. Tối ưu lần này cải thiện độ trễ và throughput, chưa chứng minh cải thiện bộ nhớ.
