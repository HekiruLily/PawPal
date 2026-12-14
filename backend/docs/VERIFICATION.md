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


## Tối ưu ba ưu tiên backend — 12/12/2026

Giữ nguyên thư mục và tên file. Không đổi dependency và không chuyển luồng Firebase sang SQL.

1. BookingService.slots không ghi danh mục/khóa lịch. create/edit ghi reservation và đọc snapshot Firebase trước khi mở transaction ghi MySQL (timeout 15 giây); đoạn khóa chỉ làm I/O SQL và kiểm tra báo giá/quyền/phiên bản/trùng lịch. Lỗi chuẩn bị/rollback dọn reservation mới; guard cũ được giữ đến khi SQL sửa/hủy commit. Chưa thay thế khóa lịch toàn cục của đoạn ghi bằng khóa theo nhân viên.
2. FirebaseService dùng 8 worker + hàng đợi hữu hạn 128; readMany giới hạn tổng thời gian batch mặc định 8 giây. Rejection/timeout/gián đoạn trả 503, hủy các Future của batch và purge hàng đợi, không trả quyền/danh mục từng phần. Không cache quyền/token/giá giữa các request. Tổng thời gian toàn bộ HTTP request vẫn có thể gồm nhiều batch và bước xác minh token.
3. Lịch có page/size tùy chọn; owner/status lọc ở SQL, sort ổn định startTime/aid. EntityGraph tải quan hệ đơn và BatchSize cho items để giảm truy vấn phụ. Tìm kiếm tiếng Việt vẫn lọc qua batch tại Java, không phải full-text SQL. CatalogService đếm lịch sắp tới theo GROUP BY; ReportService tổng hợp ngày/trạng thái/doanh thu/dịch vụ tại SQL; dashboard đếm user/pending tại SQL. Có summary=true để bỏ chi tiết lịch khỏi báo cáo/dashboard. API cũ không phân trang/không summary vẫn giữ đầy đủ dữ liệu; cần client dùng tùy chọn mới để hưởng lợi khi dữ liệu lớn.

Kiểm chứng:

- Maven verify: 90 test, 0 lỗi; bao gồm tranh chấp lịch, snapshot giá, owner/manager, phiên bản, quá tải/hủy/timeout executor, batch song song, slot không ghi SQL, Firebase reads ngoài transaction ghi, phân trang và báo cáo tại ranh giới ngày/trạng thái cũ.
- RTDB Emulator: 13 test Rules đạt. Không thay Rules hoặc deploy Rules trong lượt này.
- Firebase cloud + MySQL Docker thật: 6 checkpoint đạt. SQL aggregate khớp các lịch và snapshot; summary khớp full; phân trang nối lại đúng danh sách/không trùng; quyền/giới hạn size đúng; 5 request tranh slot => 1 thành công, 4 conflict 409; sửa/phiên bản cũ/xác nhận/hủy/timestamp và dọn guard đều đúng; số đếm nhân viên khớp lịch thực tế. Một lịch QA mới đã hủy, thú cưng QA đã xóa, không tạo doanh thu hoàn thành.
- MySQL thật có đủ 3 index: idx_appointment_start, idx_appointment_owner_start, idx_appointment_status_start. Index tạo qua ddl-auto=update của profile docker. Chưa đo EXPLAIN trên dữ liệu lớn nên không cam kết mỗi query đều dùng index này.

Đo trước–sau:

- Chạy lại bản trước thay đổi và bản mới cùng buổi, cùng MySQL/Firebase, heap Java -Xmx512m; không chạy Maven trong hai lượt đo cuối.
- Sáu API: profile, danh sách lịch, báo giá gói, dashboard, giờ trống, danh sách nhân viên. Mỗi mức 1/5/10 request đồng thời có 20 mẫu/API, 120 request/mức; 360 request cho mỗi bản, không lỗi. Warmup ghi riêng. Trong cả hai bài đo có cùng 12 lịch SQL; sau kiểm tra ghi QA là 13 lịch.
- Đồng thời 1: p95 872.19 → 604.6 ms (giảm 30.7%); throughput 2.03 → 2.21 req/s; p95 slots 973.64 → 699.04 ms.
- Đồng thời 5: p95 871.89 → 576.03 ms (giảm 33.9%); throughput 9.8 → 11.21 req/s; p95 slots 906.83 → 823.2 ms.
- Đồng thời 10: p95 2363.73 → 582.71 ms (giảm 75.3%); throughput 12.31 → 21.86 req/s; p95 slots 2501.19 → 645.02 ms.
- Sau bài đo, RAM resident Java khoảng 304 MB, MySQL khoảng 416 MiB. Đây là snapshot, chưa có soak test/heap profiling để kết luận xu hướng RAM dài hạn.
- Giới hạn: localhost, hai tài khoản QA, dữ liệu nhỏ, 20 mẫu/API/mức; ảnh hưởng mạng Firebase và trạng thái JVM. Không suy ra năng lực production hoặc tải ghi liên tục từ bài đo ngắn này. Chưa kiểm tra lại Android/iOS UI; chưa đẩy thay đổi lên Git trong lượt này.
- Chi tiết cục bộ: _pawpal_audit_tmp/priority123-performance-comparison.json, priority123-live-result.json, priority123-tests.log, priority123-emulator.log. Các file kiểm tra và khóa Admin không thuộc mã nguồn ứng dụng.

## MySQL online, backend cục bộ — 12/12/2026

- Database Enzonic `main`, MySQL `8.4.13`. Đăng nhập và nhập SQL qua TLS có xác thực chứng chỉ/hostname; không tắt SSL. Backend Spring chạy trên Windows tại `127.0.0.1:8080`, profile `online`, pool tối đa 3 kết nối, Hibernate `validate`. MySQL Docker và Docker Desktop đã dừng trong các bài kiểm tra cloud cuối.
- Đã sao lưu Docker rồi nhập 9 bảng, 97 dòng ban đầu. SHA-256 dữ liệu từng bảng khớp khi đặt cả hai session ở UTC; toàn bộ index và 7 khóa ngoại khớp. Sau các bài thử, kiểm tra lại checksum phần dữ liệu gốc của cả 9 bảng vẫn khớp. Bản SQL riêng nằm trong `backend/.mysql-backups/`, không đưa lên Git.
- Server online dùng múi giờ mặc định khác Docker. JDBC đặt `connectionTimeZone=Asia/Ho_Chi_Minh` và `forceConnectionTimeZoneToSession=true`. Đã đối chiếu start/finish/updatedAt (kể cả fallback createTime của lịch cũ), tổng tiền và version giữa API với SQL online.
- Sửa mapping `Groomer.acceptingAppointments`: để dialect quyết định kiểu Boolean, khai báo default riêng bằng `ColumnDefault`. Không đổi dữ liệu hoặc kiểu cột cloud để vượt kiểm tra schema.
- Lượt tranh slot đầu phát hiện `[409,200,500,409,409]`: đồng bộ gói lặp trong các request đã mất slot làm hết transaction 15 giây. Create hiện kiểm tra xung đột trước khi đồng bộ Firebase catalog, vẫn giữ kiểm tra cuối trước lưu; catalog liên kết được tải theo batch cùng packageItems, không saveAndFlush từng thành phần. Không cache giá/quyền giữa request, không tăng timeout transaction hoặc timeout frontend để che lỗi.
- Maven `verify`: **91 test đạt**, 0 lỗi, gồm test hồi quy xác nhận request Firebase trùng lịch trả 409 và không gọi bước đồng bộ catalog trong khóa. Test tự động dùng H2 và Firebase gateway mock; kiểm tra dưới đây dùng MySQL/Firebase cloud thật.
- 6 checkpoint API cloud đạt: báo cáo aggregate/summary, phân trang/quyền/size, dashboard, 5 request tranh slot, sửa/version cũ/xác nhận/hủy/timestamp/dọn guard và số đếm lịch nhân viên. 4 checkpoint bổ sung đạt: thời gian/giá/version khớp SQL, xuất CSV, chặn 401/403, đọc thông báo/khách hàng/danh mục liên kết. CRUD nhân viên và bật/tắt nhận lịch ghi đúng SQL; nhân viên tạm được xóa qua API.
- Sau sửa truy vấn, 5 request tranh slot đã trả 1 HTTP 200 + 4 HTTP 409, nhưng còn 2 request mất hơn 15 giây. Profile online bổ sung `innodb_lock_wait_timeout=5` cho mỗi connection. Thử lại đúng tình huống: 1 HTTP 200 + 4 HTTP 409, 8.46–14.69 giây, không request vượt 15 giây trong lượt này; request thành công 9.18 giây. Lock timeout MySQL 1205 được chuyển thành 409, không phải lỗi HTTP 500. Sửa/xác nhận/hủy vẫn đạt sau cấu hình này.
- Ba lịch QA mới giữ ở trạng thái cancelled; thú cưng RTDB tạm và nhân viên tạm đã xóa. Sau test có 16 lịch SQL, không còn lịch thử đang mở, không tạo doanh thu hoàn thành giả. Các bản liên kết SQL/thông báo QA được giữ làm lịch sử.
- Launcher kiểm tra cú pháp và `-Database online -CheckOnly` đạt khi Docker Desktop tắt. Chế độ online không gọi Docker và không tự tạo booking scope mới. Thông tin MySQL được giữ trong `.env.mysql-online`, khóa Admin ở ngoài repository; không đưa khóa/file AI agent vào bản mã nguồn chuẩn bị cho nhóm.
- Giới hạn: kiểm tra trên một máy Windows, chưa nghiệm thu trên máy thành viên khác hoặc thử lại UI Android/iOS. Không thay Rules/Firebase services nên không chạy lại Emulator/frontend trong lượt migration. Độ trễ mạng cloud làm API chậm hơn Docker; đây là cấu hình để phát triển/thử chung, chưa có soak test, thử tải lớn hoặc cam kết luôn trả dưới 15 giây.
- Bằng chứng cục bộ: `online-mysql-migration-result.json`, `online-mysql-final-data-result.json`, `online-mysql-live-result.json`, `online-mysql-deadline-result.json`, `online-mysql-extra-result.json`, `online-mysql-staff-result.json`, `online-mysql-maven-verify.log` trong `_pawpal_audit_tmp/`. Không đưa dữ liệu kiểm tra hoặc credential lên Git.
## Kiểm tra nghiệp vụ và Firebase cloud với MySQL online — 15/12/2026

- Backend có 96 bài kiểm tra đạt, gồm sửa lịch giữ khung giờ cũ, quyền sở hữu, phiên bản, mốc hủy đúng 24 giờ, giữ chỉ mục bảo vệ khi chưa rõ kết quả commit và đăng nhập đồng thời. Các bài tự động dùng H2 và Firebase gateway mock.
- Đã triển khai Rules mới lên pawpal-e40a5 và đọc lại xác nhận khớp file nguồn. Bộ Rules Emulator đạt 13 bài, Auth Emulator đạt 9 tình huống. Frontend đạt 55 bài Jest, TypeScript và ESLint các file thay đổi.
- Đã chạy APK debug trên Pixel 7 với Metro và Spring profile online, dùng Firebase thật và MySQL online thật. Kiểm tra đăng ký, hồ sơ, thú cưng, chọn gói, đặt/sửa giữ giờ, xác nhận, hủy, thông báo và chi tiết lịch. Kiểm tra thêm/sửa giá/tạm ngưng dịch vụ, thêm/tạm ngưng/xóa nhân viên, báo cáo và xem trước CSV trên giao diện.
- Đối chiếu SQL trực tiếp xác nhận lịch QA đã sửa một lần, giữ giá 180000 và thời lượng 60 phút, sau đó chuyển cancelled. Thu hồi vai trò manager tạm, xóa thú cưng/dịch vụ/nhân viên thử và xác nhận không còn chỉ mục giữ lịch Firebase của tài khoản QA. Giữ lịch đã hủy và các bản liên kết SQL làm lịch sử, không tạo doanh thu hoàn thành.
- Sửa các lỗi quan sát được trong lượt này gồm tạo liên kết tài khoản đồng thời, thông báo permission_denied, trạng thái thông báo tiếng Anh và xử lý khi thao tác nhân viên báo mất kết nối sau khi SQL đã ghi. Khi chưa rõ kết quả, app tải lại danh sách và yêu cầu kiểm tra trước khi gửi lại.
- Profile online hiện kiểm tra TLS VERIFY_IDENTITY, múi giờ session, booking scope riêng và ddl-auto=validate ngay cả khi chạy từ IDE. Không chạy tác vụ tự đổi schema/dữ liệu cũ trong profile online. Các thành viên cần cập nhật backend cùng frontend để dùng tham số sửa lịch mới.
- Giới hạn còn lại gồm Cloudinary chưa có cấu hình, chưa thử hoàn thành lịch/doanh thu trên cloud thật, chưa gửi email khôi phục thật và chưa tái hiện lỗi mất mạng sau bản sửa cuối. Không dùng số đếm test hoặc bài kiểm tra giao diện này để kết luận hiệu năng tải lớn hay hoàn tất mọi chức năng.
