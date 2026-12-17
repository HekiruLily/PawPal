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

## Giai đoạn 3, đo trên MySQL online và Firebase thật — 15/12/2026

Giữ Spring cục bộ, MySQL online qua TLS, Firebase cloud và cấu trúc thư mục hiện có. Đã giảm các lần đọc lặp khi tạo lịch, chỉ refresh nhân viên đã chọn trong khi vẫn giữ khóa lịch chung, tải quan hệ JPA bằng join/batch, xử lý hết hạn tối đa 100 lịch mỗi lượt và không khóa lịch khi không có bản ghi đến hạn. Đối chiếu Firebase đọc dữ liệu ngoài giao dịch SQL, xác minh trạng thái và phạm vi trong đoạn khóa ngắn rồi dọn chỉ mục ngoài giao dịch. Giữ cơ chế khóa chống đặt trùng.

Frontend tải từng trang 10 lịch sau khi lọc thời gian/quyền/trạng thái trên server. Trang chủ lấy một lịch gần nhất, dashboard lấy tối đa 10 lịch hôm nay và số đếm đầy đủ từ aggregate. Biểu đồ dùng summary=true, CSV tải riêng đủ dữ liệu khi bấm xem/chia sẻ, kèm Firebase Bearer và kiểm tra tài khoản hiện tại.

Bài đo trước và sau gồm cùng 6 nghiệp vụ, mỗi bản 144 yêu cầu, chia mức đồng thời 1 và 5, 12 mẫu mỗi API mỗi mức. Warmup 12 yêu cầu được ghi riêng. Heap Java 384 MB, pool tối đa 3 kết nối, cùng MySQL/Firebase, giả lập Pixel 7 vẫn chạy. Không chạy Maven hoặc bài ghi lịch trong các lượt đo. Bản mới dùng trang đầu 10 lịch và summary=true cho hai API báo cáo, phản ánh thay đổi cách tải dữ liệu của app. Các API cũ không truyền tham số vẫn trả dữ liệu đầy đủ.

| Mức đồng thời | p95 trước | p95 sau | Giảm p95 | Throughput trước | Throughput sau |
|---|---|---|---|---|---|
| 1 | 11.31 s | 6.15 s | 45.6% | 0.18 req/s | 0.24 req/s |
| 5 | 14.66 s | 7.77 s | 47.0% | 0.56 req/s | 0.93 req/s |

| API ở mức đồng thời 5 | p95 trước | p95 sau | Giảm | Dung lượng trước | Dung lượng sau |
|---|---|---|---|---|---|
| Danh sách lịch | 10.53 s | 6.17 s | 41.5% | 10430 B | 6211 B |
| Dashboard | 16.39 s | 9.00 s | 45.1% | 11043 B | 643 B |
| Báo cáo | 14.45 s | 7.77 s | 46.2% | 10987 B | 587 B |
| Giờ trống | 7.87 s | 7.56 s | 3.9% | 943 B | 943 B |
| Báo giá | 9.62 s | 5.76 s | 40.1% | 288 B | 288 B |
| Nhân viên | 11.88 s | 6.07 s | 48.9% | 821 B | 821 B |

Không có lỗi HTTP trong 288 yêu cầu đo. Dung lượng phản hồi trung bình giảm từ 5752 xuống 1582 byte, tương đương 72.5%.

Lượt tuần tự có p95 tổng tốt hơn nhưng trung vị tổng tăng từ 3,69 lên 3,79 giây. Báo giá, giờ trống và nhân viên trong lượt đó vẫn chậm hơn. Vì vậy đã đo thêm xen kẽ bản cũ cổng 8082 và mới cổng 8080, cùng heap 384 MB, cùng API và dữ liệu. Mỗi API có 6 cặp, đổi thứ tự trước/sau ở từng vòng.

| API xen kẽ | Trung vị bản cũ | Trung vị bản mới |
|---|---|---|
| Báo giá | 3.67 s | 3.38 s |
| Giờ trống | 4.60 s | 4.86 s |
| Nhân viên | 3.77 s | 3.86 s |

Kiểm tra chức năng sau tối ưu

- Đối chiếu phân trang, summary, CSV đủ dữ liệu và lịch gần nhất với danh sách đầy đủ trên cloud.
- Ba lượt tranh lịch qua hai backend cùng dùng MySQL online, mỗi lượt một thành công và bốn phản hồi 409.
- Lượt tranh lịch 1, 5 yêu cầu qua hai backend, trạng thái [200, 409, 409, 409, 409], thời gian 8.26–17.07 giây.
- Lượt tranh lịch 2, 5 yêu cầu qua hai backend, trạng thái [200, 409, 409, 409, 409], thời gian 6.46–11.92 giây.
- Lượt tranh lịch 3, 5 yêu cầu qua hai backend, trạng thái [200, 409, 409, 409, 409], thời gian 6.38–12.76 giây.

Lượt kiểm tra cloud đầu phát hiện guard còn lại khi SQL trả lỗi chờ khóa. Đã sửa để dọn riêng reservation của giao dịch đã rollback chắc chắn, vẫn giữ guard khi chưa rõ kết quả commit. Lặp lại ba lượt trên bản cuối và xác nhận thú cưng QA xóa được bằng quyền chủ sở hữu. Các lịch thử được hủy, không tạo doanh thu. Bài đo đọc phía trên được thực hiện trước bản bổ sung này, các đường xử lý đọc và cấu hình kết nối giữ nguyên. Maven verify có 102 bài đạt, Jest có 58 bài đạt, TypeScript và ESLint các file đổi đạt. Kiểm thử gồm hơn hai trang dữ liệu, quyền chủ lịch, ngày Việt Nam, thứ tự ổn định, hủy/sửa/version, hai tác vụ hết hạn không gửi trùng thông báo và Firebase I/O không giữ giao dịch SQL. CSV có 45 lịch/thú cưng khác nhau được kiểm tra chỉ cần tối đa 4 câu SQL để tải quan hệ, thay cho truy vấn riêng từng bản ghi. Kiểm thử tự động dùng H2 và gateway Firebase mock. Kiểm tra cloud ở trên dùng dữ liệu thật với hồ sơ QA tạm.

Đã kiểm tra trên APK debug Pixel 7 chạy bundle mới từ Metro. Màn quản lý hiển thị 10 lịch ban đầu, nút tải thêm đưa số đã tải lên 20, tìm kiếm đặt lại phân trang và trả đủ 6 lịch QA. Màn báo cáo đổi kỳ và tải CSV khi bấm xem thành công. Đã thu hồi quyền manager tạm, tắt backend phụ và kiểm tra cả 6 lịch QA đều cancelled, không còn thú cưng hoặc chỉ mục giữ lịch của lượt thử.

Giới hạn gồm dữ liệu nhỏ, ít danh tính, bài đo ngắn trên một máy Windows. p95 từng API chỉ có 12 mẫu và đường truyền tới MySQL/Firebase biến động. Không suy ra tải production hoặc cam kết mọi API dưới 15 giây. Một phản hồi tranh lịch trên bản cuối mất 17,07 giây, vượt timeout 15 giây của app. Khóa lịch chung vẫn là giới hạn với tải ghi đồng thời. Giờ trống chưa có cải thiện rõ trong phép đo xen kẽ, trung vị tăng khoảng 5,8%. Tìm kiếm tiếng Việt vẫn quét batch, phân trang dùng offset cần kéo làm mới khi dữ liệu máy khác thay đổi. Cloudinary vẫn thiếu cấu hình. Không đổi schema, Rules hoặc timeout frontend để tạo kết quả đo.

Bằng chứng cục bộ nằm trong _pawpal_audit_tmp/phase3-performance-before.json, phase3-performance-after.json, phase3-paired-result.json, phase3-live-result.json và phase3-maven-final.log. Không đưa token, mật khẩu, khóa Admin hoặc dữ liệu QA vào Git.


## Bổ sung tối ưu giờ trống và tranh lịch — 15/12/2026

Giữ nguyên các tầng Controllers/Services/Repositories/Models và frontend api/hooks, không đổi tên thư mục hoặc file hiện có. Thêm ScheduleEntry.java trong Models theo kiểu đặt tên Java hiện hữu. Truy vấn lịch bận trả projection ID/khóa Firebase/khoảng giờ thay vì tải các entity và quan hệ danh mục/hồ sơ. Chỉ đọc lịch còn chặn giờ, kể cả accepted cũ, không đưa pending hết hạn vào lịch bận. Lấy khóa thú cưng từ projection tránh SELECT thú cưng riêng khi chỉ xem giờ trống. Khóa lịch chung và kiểm tra lại chủ sở hữu/giá/version vẫn giữ cho thao tác ghi.

Báo giá Firebase không giữ transaction SQL khi gọi mạng. Create/edit dùng các entity vừa đồng bộ từ snapshot mới lấy của chính request, tránh truy vấn lặp trong đoạn khóa. Auth xác minh chữ ký/issuer/audience/hạn trước khi tin UID, rồi chạy kiểm tra thu hồi song song với đọc role/hồ sơ. Chỉ trả danh tính sau khi cả hai đạt; lỗi hoặc quá thời gian bị từ chối. Tài khoản SQL có dữ liệu khớp Firebase vừa đọc chỉ cần SELECT, không mở transaction ghi. Role/profile đổi vẫn đồng bộ ngay, không cache quyền hoặc token đã xác minh giữa request.

Frontend useBooking gọi POST /Appointment/api/availability?date=... trả {quote, slots} từ một snapshot thay cho hai request song song quote/slots. Giữ các API cũ tương thích, bỏ phản hồi cũ khi đổi lựa chọn, làm mới khi revision dịch vụ đổi và giữ editingAid/version. Đặt/sửa vẫn đọc lại Firebase và đối chiếu báo giá, không coi giờ trống là reservation.

Bài đo bản cuối xen kẽ bản trước lượt sửa này (8082) và bản mới (8080), đảo thứ tự từng vòng, cùng tài khoản/lựa chọn/ngày/dữ liệu cloud, heap 384 MB mỗi tiến trình, pool 3, MySQL online TLS và Firebase thật. 8 cặp API slots, 8 cặp luồng form; mọi cặp đối chiếu response bằng nhau. Luồng form cũ là hai request đồng thời, bản mới một request availability. Tổng 40 request được tính thời gian, warmup ghi ngoài phép đo, không chạy ghi lịch/Maven cùng lúc.

| Phép đo | Trước | Sau | Giảm |
|---|---|---|---|
| API giờ trống, trung vị 8 cặp | 3.76 s | 2.50 s | 33.4% |
| Báo giá + giờ trống cho form, trung vị 8 cặp | 4.63 s | 2.48 s | 46.5% |
| Tranh lịch, request chậm nhất trong 3 lượt x 5 | 17.07 s | 8.12 s | 52.4% |

p95 trong 8 mẫu/API thực chất là mẫu lớn nhất, chỉ dùng tham khảo. API giờ trống p95 3.99 → 2.92 giây, luồng form 4.87 → 3.38 giây. Kết quả trên là độ trễ HTTP; không đo thời gian render hoặc animation Android. Bản thử trung gian chỉ thay projection/auth song song chưa cải thiện giờ trống ổn định, nên đã bổ sung bỏ transaction tài khoản không đổi và bỏ tra cứu thú cưng riêng, sau đó mới đo xen kẽ bản cuối. Không dùng số của bản trung gian để báo cải thiện.

Kiểm chứng chức năng và bảo mật bản cuối

- Maven verify 108 bài đạt, 0 lỗi; H2/JPA và gateway Firebase mock. Kiểm tra projection lịch đang bận/trạng thái cũ, không ghi catalog khi xem giờ, Firebase I/O ngoài transaction, bỏ transaction khi tài khoản không đổi, cập nhật/thu hồi quyền, token bị thu hồi/sai/quá hạn tác vụ, tranh lịch và version.
- Jest 58 bài/13 suite đạt, TypeScript và ESLint file TypeScript thay đổi đạt. Rules Emulator 13 bài và Auth Emulator 9 tình huống đạt trên demo-pawpal cô lập; không đổi/deploy Rules trong lượt này.
- Hai tiến trình bản mới cùng MySQL online/Firebase thật, ba lượt tranh một slot, mỗi lượt 1 HTTP 200 + 4 HTTP 409, không 500 hoặc timeout. Request thành công 4.27 / 3.88 / 3.66 giây; chậm nhất các lượt 8.12 / 7.68 / 7.90 giây. Cả 15 request dưới timeout 15 giây của app trong phép thử này.
- Cùng thú cưng khác nhân viên chỉ một thành công; khác thú cưng cùng nhân viên chỉ một thành công; khác thú cưng và nhân viên cả hai thành công. Sửa với editingAid/version, chặn bản cũ, xác nhận và hủy đạt trên cloud. Response availability khớp hai API riêng; thú cưng ngoài quyền trả 404, token sai trả 401.
- Tài khoản QA riêng được cấp/thu hồi manager tạm: cùng token phản ánh quyền mới ngay ở request tiếp theo. Token thật sau thu hồi phiên trả 401, đăng nhập mới trả 200. Vai trò manager tạm đã gỡ. Không thay mật khẩu hoặc thu hồi phiên tài khoản thành viên khác.
- Đọc MySQL độc lập qua TLS xác nhận 8 lịch QA mới đều cancelled, cùng snapshot 420000 đồng/150 phút; một lịch đã sửa rồi xác nhận/hủy, version API khớp SQL. Đã xóa cả hai thú cưng qua Rules client, xác nhận không còn guard QA, khôi phục nhân viên QA cũ về tạm ngưng, tắt backend phụ và Emulator. Giữ lịch/thông báo QA làm lịch sử, không tạo doanh thu hoàn thành. Backend chính tiếp tục chạy profile online.

Giới hạn còn lại là mẫu nhỏ, ít danh tính, đường truyền tới MySQL/Firebase biến động và khóa lịch chung còn tuần tự hóa thao tác ghi. Mức tối đa 17.07 giây trước đây và 8.12 giây sau là hai lượt đo ngắn cùng kịch bản, không phải cam kết độ trễ mọi request hoặc chứng nhận tải production. Chưa chạy lại giao diện Android trong lượt bổ sung này; thay đổi frontend được kiểm tra bằng Jest/TypeScript và API cloud. Cloudinary vẫn chưa cấu hình. Không tăng timeout, đổi schema hoặc giảm kiểm tra quyền để tạo kết quả đo.

Bằng chứng cục bộ: slots-paired-performance.json, slots-live-result.json, slots-auth-result.json, slots-sql-final.json, slots-maven-final.log, slots-emulator.log và slots-auth-emulator-result.json trong _pawpal_audit_tmp/. Không đưa token, mật khẩu, khóa Admin hoặc công cụ QA vào Git.


## Kiểm tra Android sau tối ưu giờ trống — 15/12/2026

Đã khởi động Pixel_7 với RAM cấu hình 1536 MB và 2 CPU, chạy APK debug hiện có với JavaScript mới từ Metro, Spring profile online, MySQL online qua TLS và Firebase Auth/Realtime Database cloud thật. Không dùng dữ liệu mock hoặc Emulator Firebase trong lượt giao diện này.

13 checkpoint UI đạt. Tài khoản khách QA đăng nhập, tạo hồ sơ thú cưng riêng; gói chăm sóc trọn gói tải giá 420000 đồng/150 phút. Đổi 17/12 sang 18/12 rồi về 17/12 làm mới giờ trống và bỏ lựa chọn cũ. Đặt lịch lúc 08:00 ngày 17/12/2026 thành công; mở lại chi tiết và sửa sang 09:00. Form sửa vẫn trả giờ cũ 08:00 và giờ 09:00 chồng khoảng cũ nhờ editingAid/version. Sau lưu, danh sách hiển thị 09:00 và ẩn nút sửa khi editCount đã bằng 1. Hủy qua hộp thoại Android thành công, lịch rời Sắp tới và xuất hiện trong Lịch sử. Mở form đặt mới thấy 09:00 được giải phóng trở lại.

Đọc MySQL/Firebase độc lập ở ba mốc tạo/sửa/hủy xác nhận cùng lịch aid 32, mã PP-60DDD725289B, từ pending lúc 08:00/version 0/editCount 0 sang pending 09:00/version 2/editCount 1 rồi cancelled/version 3/editCount 1. Giá 420000 và thời lượng 150 phút giữ nguyên. Firebase có guard khi lịch mở và không còn guard sau hủy. Đã xóa thú cưng QA qua UI/Rules, đọc cloud xác nhận thú cưng và guard đều không tồn tại. Lịch và thông báo SQL đã hủy giữ làm lịch sử, không tạo doanh thu hoàn thành. Không cấp quyền manager hoặc sửa lịch của tài khoản khác.

Lần mở đầu sau cold boot báo không tải được JavaScript, Reload còn màn trắng. Đã nối cổng backend/Metro và mở lại tiến trình app khi Metro sẵn sàng; đăng nhập và toàn bộ các bước trên sau đó đạt. Đây là khôi phục môi trường chạy debug, không thay mã ứng dụng trong lượt kiểm tra. Không phát hiện lỗi nghiệp vụ hoặc HTTP timeout trong các thao tác đã quan sát. Các thời gian ObservedSeconds trong công cụ QA bao gồm dump/poll UI, không phải số đo HTTP hoặc tốc độ render.

Để lại app ở Lịch sử, hiển thị lịch QA đã hủy; máy ảo, backend chính và Metro tiếp tục chạy. Bằng chứng cục bộ trong _pawpal_audit_tmp/slots-android-ui-result.json, slots-android-cloud-result.json và slots-android-ui-*.png. Không đưa công cụ QA, thông tin đăng nhập hoặc khóa lên Git. Lượt này kiểm tra các luồng khách hàng giờ trống/đặt/sửa/hủy, không phải kiểm tra lại mọi màn quản lý hoặc benchmark tải.

## Giai đoạn 4 — Tổ chức mã và kiểm tra tương thích ngày 15/12/2026

### Phạm vi

Tách HTML và biểu mẫu cũ sang AppointmentWebController và ManagerWebController trong Controllers. AppointmentController và ManagerController xử lý API. Đối chiếu trước và sau cho thấy cả 52 cặp phương thức HTTP và đường dẫn vẫn giữ nguyên, không trùng. Models có GroomerForm, ServiceTypeForm và AppointmentStatusForm để giới hạn trường đầu vào API. ReportService tính các số liệu tổng quan. Không đổi schema MySQL, Firebase Rules hay cấu hình triển khai.

React Native dùng kiểu tham số điều hướng cho đặt, sửa và lọc lịch. Các hook tải nhân viên, thống kê, báo cáo và khách hàng theo quyền, tài khoản và kỳ. Tách BookingProgress, BookingDatePicker, BookingTimeSlots và GroomerForm trong components. Giữ hợp đồng finishTime, báo cáo tổng hợp và báo cáo đầy đủ đã dùng từ trước. Màn phản hồi vẫn nêu giới hạn chưa có backend.

### Kết quả kiểm tra

- Trước khi tách controller, 43 kiểm tra tích hợp đạt. Sau thay đổi, Maven verify đạt 112 bài, không bỏ qua bài nào. Các kiểm tra tự động có dùng H2 và mock.
- TypeScript và ESLint trên phần thay đổi đạt. Jest đạt 65 bài trong 14 bộ. Hai ca tái hiện lỗi CSV đã chuyển từ trượt sang đạt. Bấm liên tiếp chỉ tạo một yêu cầu đang chạy. Lỗi trả muộn của kỳ cũ không hiện khi chuyển kỳ rồi quay lại. Bộ booking cũ vẫn ghi cảnh báo act trong môi trường Jest.
- Firebase Emulator đạt 13 kiểm tra Rules và 9 tình huống Auth, độc lập với thử nghiệm cloud.
- Spring chạy trên máy với MySQL online qua TLS và Firebase thật. Bảy nhóm kiểm tra API đạt, gồm hiển thị năm trang quản lý HTML, biểu mẫu nhân viên và dịch vụ SQL, phân quyền, giờ trống, đặt/sửa/phân công/xác nhận/hủy lịch, thống kê và CSV. Server từ chối phiên bản cũ, phiên bản sai kiểu, đọc lịch của khách khác và hoàn thành trước giờ. API dịch vụ SQL cũ được kiểm tra riêng, ứng dụng vẫn dùng Firebase cho danh mục dịch vụ.
- APK debug Pixel 7 dùng JavaScript qua Metro. Đã tạo hồ sơ thú cưng, chọn gói, đổi ngày, đặt 08:00 rồi sửa thành 09:00 ngày 17/12/2026. Sau khi mở lại ứng dụng, lịch giữ giờ mới và không cho sửa lần hai. MySQL ghi nhận các phiên bản 0, 2, 3 của lịch 34 qua tạo, sửa, hủy. Giá giữ ở 420.000 đồng cho 150 phút. Firebase giữ khóa khi lịch mở và giải phóng khi hủy. Lịch chuyển sang Lịch sử, 09:00 hiện lại trong giờ trống. Xóa hồ sơ QA qua giao diện thành công.
- Trên Android, tài khoản QA được cấp quyền quản lý tạm. Đã chuyển kỳ tổng quan 7 ngày, 30 ngày và Tất cả, mở bộ lọc Chờ xác nhận từ chuông, tìm khách hàng có và không có kết quả, mở bản xem trước CSV kỳ 30 ngày. Biểu mẫu chặn tên trống. Đối chiếu MySQL cho nhân viên QA số 11 qua thêm, tạm ngưng, sửa kinh nghiệm từ 0 lên 3 năm trong khi giữ tạm ngưng và xóa.

### Giới hạn

Chưa thử tải ảnh lên Cloudinary vì thiếu cấu hình. Đã kiểm tra nội dung CSV qua API và mở xem trước trên Android, không gửi báo cáo ra ngoài. Không build bản phát hành, đo tải lại hay triển khai Rules mới trong đợt này.

Sau kiểm tra, Firebase đã thu hồi quyền quản lý QA. Giao diện trở về khách hàng, MySQL ghi nhận loại tài khoản 0 và API quản lý trả 403. Đã xóa thú cưng QA, khóa giữ lịch, nhân viên và dịch vụ thử chưa sử dụng. Hai lịch 33 và 34 được giữ trong lịch sử SQL với trạng thái cancelled.

## Giai đoạn 5 — khóa lịch và đối soát dùng chung, 16/12/2026

Maven chạy 114 bài kiểm thử thành công trên cấu hình test H2, gồm đặt lịch khi một nhân viên khác đang bị khóa và trường hợp máy không lấy được quyền đối soát. Phần đo trực tiếp dùng hai tiến trình Spring Boot trên cùng máy, heap 320 MB mỗi tiến trình, tối đa 3 kết nối mỗi pool, MySQL online qua TLS và Firebase thật. Không dùng kết quả H2 làm số đo mạng.

| Tình huống | Bản cũ | Bản mới |
|---|---:|---:|
| 5 yêu cầu tranh cùng lịch, trung vị thời gian hoàn tất cả nhóm qua 3 lượt | 9,346 s | 8,067 s |
| Trung vị từng yêu cầu trong 15 yêu cầu trên | 6,143 s | 7,290 s |
| Trung vị thời gian của 3 yêu cầu đặt thành công trong nhóm tranh lịch | 4,266 s | 6,236 s |
| Cùng thú cưng, khác nhân viên, 1 lượt | 10,035 s | 7,544 s |
| Khác thú cưng, cùng nhân viên, 1 lượt | 9,423 s | 6,541 s |
| Khác thú cưng và nhân viên | 1/2 thành công, 10,196 s | 6/6 thành công qua 3 lượt, trung vị 7,041 s |
| Giờ trống và báo giá, 4 mẫu mỗi bản chạy lần lượt | 2,710 s | 3,455 s |
| Giờ trống và báo giá, 8 cặp xen kẽ | 3,778 s | 2,625 s |

Mỗi lượt tranh lịch có đúng một lịch thành công. Bản cũ dừng ở cặp độc lập đầu tiên do MySQL 1205, một yêu cầu nhận 409. Chỉ so sánh tỷ lệ thành công mô tả ở tình huống này. Khi đo giờ trống xen kẽ, bỏ cặp khởi động, đảo thứ tự từng cặp, cùng tài khoản QA, thú cưng, gói dịch vụ và ngày. Nội dung trả về trùng khớp. Đây là mẫu nhỏ qua mạng, chưa đo tải dài hạn hoặc kiểm tra cạn pool.

Bản mới qua các bước tự phân công, sửa lịch, từ chối phiên bản cũ, xác nhận, hủy, từ chối hồ sơ không tồn tại và token sai. Firebase thật đã dọn khóa thử quá hạn và giữ khóa mới. Đã kiểm tra lại MySQL, cả 18 lịch QA ở hai lần chạy đều đã hủy. Đã thu hồi vai trò tạm, khôi phục trạng thái nhân viên QA và dọn hồ sơ cùng khóa thử trên Firebase.

## Đo lại tranh lịch sau giai đoạn 5 — 16/12/2026

Hai backend Spring Boot chạy cùng phiên bản trên một máy, mỗi tiến trình tối đa 3 kết nối MySQL online và heap 320 MB. Dùng Firebase thật, tài khoản QA, một hồ sơ thử riêng cho từng phiên bản, cùng nhân viên, giờ và gói dịch vụ. Mỗi phiên bản chạy 4 lượt, mỗi lượt gửi đồng thời 5 yêu cầu giống nhau chia 3 và 2 giữa hai backend. Đo HTTP từ lúc gửi đến khi nhận phản hồi, không cộng thời gian hủy lịch giữa các lượt. Đo bản giai đoạn 5 trước, bản mới sau. Mạng và tải dịch vụ ngoài có thể thay đổi.

| Chỉ số | Giai đoạn 5 đo lại | Sau sửa | Mức giảm |
|---|---:|---:|---:|
| Trung vị từng yêu cầu | 6,62 s | 1,36 s | 79,5% |
| Trung vị yêu cầu tạo thành công | 5,48 s | 4,84 s | 11,7% |
| Trung vị yêu cầu bị từ chối | 6,88 s | 1,06 s | 84,6% |
| Trung vị thời gian hoàn tất cả nhóm | 7,40 s | 6,02 s | 18,7% |
| P95 từng yêu cầu | 8,43 s | 6,24 s | 26,0% |
| Lâu nhất | 8,84 s | 6,67 s | 24,5% |

Cả 8 lượt đều có đúng một HTTP 200 và bốn HTTP 409. Trong 20 yêu cầu bản mới, 12 yêu cầu trùng bị chặn tại tiến trình trước khi ghi khóa Firebase. Đây là tình huống một tài khoản gửi lặp, chưa đo 5 khách hàng khác nhau. Khóa MySQL vẫn xử lý tranh chấp giữa hai tiến trình. Kiểm tra độc lập xác nhận 8 mã lịch thử đều đã hủy, đã xóa hai hồ sơ QA và khóa tương ứng trên Firebase. Maven chạy 115 bài kiểm thử thành công, gồm gửi lại sau lỗi ghi Firebase.

## Giai đoạn 6 — bảo mật backend, 17/12/2026

Maven package trên bản cuối chạy 122 bài kiểm thử thành công, không bỏ qua bài nào. Bộ tự động dùng H2 và mô phỏng các dịch vụ bên ngoài. Các kiểm tra gồm chuyển mật khẩu SQL cũ sang BCrypt khi khởi động cục bộ, từ chối mật khẩu chưa băm khi đăng nhập, đặt lại mật khẩu bằng mã thử, thu hồi phiên sau đổi quyền, thay ID phiên web, xử lý cookie SQL đồng thời với token Firebase và giới hạn theo IP/tài khoản.

Đã chạy Spring Boot local với profile online, MySQL qua TLS và Firebase thật. Tài khoản SQL tạm đăng ký với vai trò khách hàng, hai phiên mất quyền sau đổi mật khẩu, đăng nhập lại và đăng xuất thành công. Đã thử CRUD thú cưng SQL, hồ sơ Firebase, kiểm tra quyền chủ lịch và quyền quản lý, nhân viên, dịch vụ, báo giá, giờ trống, tạo/sửa/phân công/xác nhận/hủy lịch, thông báo, năm trang quản lý web, dashboard 7/30/toàn kỳ, đối chiếu báo cáo JSON và CSV. Sau khi thu hồi vai trò Firebase, token cũ bị từ chối truy cập quản lý.

Luồng cloud chính chạy trên bản trước chỉnh sửa cuối của ba trang web cũ. Bản cuối kiểm tra riêng ba trang này qua Firebase thật, quyền 403 và phản hồi 429 kèm Retry-After với ngưỡng thử 4 yêu cầu/tài khoản và 3 yêu cầu xác thực/IP. Không gửi email SMTP thật, không chạy lại Android, Cloudinary hoặc kiểm thử tải phân tán trong đợt này.

Công cụ dọn QA dừng ở phép so sánh BIT với số nguyên. Đã kiểm tra lại giá trị dạng byte, định danh và liên kết trước khi xóa dịch vụ QA. Đã đối chiếu MySQL và RTDB độc lập sau khi dọn. Lịch thử đã hủy và dữ liệu lịch sử liên quan vẫn được giữ.
