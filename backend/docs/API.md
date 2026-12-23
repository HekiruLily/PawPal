# PawPal — API cho ứng dụng

Backend giữ cấu trúc Java hiện hữu: `Common/`, `Config/`, `Controllers/`, `intercepter/`, `Models/`, `Repositories/`, `Services/`, `Utils/`. Controller hiện hữu giữ route web và bổ sung route JSON. Không cần đổi cấu trúc frontend trong TXT để dùng API này.

## Quy ước

- Mobile gửi `Authorization: Bearer <Firebase ID token>` và `credentials: 'omit'`; backend xác minh token và đọc role từ Firebase. Cookie `JSESSIONID`/`credentials: 'include'` giữ riêng cho client SQL cũ. Bearer không hợp lệ không được rơi về cookie. `GET /appointment-system/api/auth/me` trả danh tính đã xác minh, gồm `firebaseUid` nếu liên kết.
- Thành công: `{ "code": "0", "msg": "OK", "data": ... }`. HTTP 400: đầu vào/nghiệp vụ; 401: chưa đăng nhập; 403: sai quyền; 404: không tìm thấy hoặc không sở hữu; 409: lịch/giá/phiên bản thay đổi; 429: khóa đăng nhập.
- Ngoại lệ tương thích: `GET /maintain/api/groomers` trả mảng trực tiếp; POST trạng thái nhận lịch trả object trực tiếp. CSV trả file UTF-8 có BOM.
- Ngày `yyyy-MM-dd`. Giờ đặt truyền ISO 8601 có offset: `2026-12-01T10:00:00+07:00`. Cửa hàng sử dụng `Asia/Ho_Chi_Minh`; không suy luận múi giờ điện thoại.
- Các trường JSON kiểu số nguyên như tuổi, giá và thời lượng từ chối số thập phân với HTTP 400; không tự cắt phần lẻ khi đọc request.
- Tiền là VND nguyên; giá từng dịch vụ 1–999999999. Tổng do server tính. Route web cũ cũng áp dụng công thức mới, không còn phụ thu theo hạng/kích cỡ.
- Mã SQL giữ tên `uid`, `pid`, `gid`, `sid`, `aid`. Mobile dùng `firebasePetId`, `firebaseServiceIds` (chuỗi nguyên gốc), `groomerId` (số SQL); backend tự tạo liên kết, không ép khóa push thành số. Client SQL cũ dùng `petId`, `serviceIds`.

## Tài khoản

| Method | Route | Body / kết quả |
|---|---|---|
| POST | `/appointment-system/api/auth/register` | `username, password, email, name?, phoneNumber?`; luôn tạo customer |
| POST | `/appointment-system/api/auth/login` | `username, password`; username nhận tên tài khoản hoặc email; trả role thật |
| GET | `/appointment-system/api/auth/me` | Thông tin phiên hiện tại, không có password |
| POST | `/appointment-system/api/auth/logout` | Hủy phiên máy chủ |
| POST | `/appointment-system/api/auth/reset-code` | `username`; gửi mã email |
| POST | `/appointment-system/api/auth/reset-password` | `username, code, password` |

Các API mật khẩu ở bảng này dành cho tài khoản SQL cũ. Mobile đăng ký/đăng nhập/reset bằng Firebase SDK; không cần gọi login SQL trước khi đặt lịch. Client không thể tự ghi `firebaseUid` qua register. Nếu email SQL đã tồn tại nhưng chưa có UID, liên kết tự động bị chặn (409), cần quy trình quản trị.

Mật khẩu mới tối thiểu 8 ký tự và tối đa 72 byte UTF-8; lưu BCrypt. Đăng nhập SQL chỉ chấp nhận BCrypt. Khi khởi động ngoài profile online, LegacyDataMigration chuyển mật khẩu cũ chưa băm của tài khoản SQL sang BCrypt. Giá trị trống, bắt đầu bằng ! hoặc $ hay dài hơn 72 byte không tự chuyển đổi. Nếu không đăng nhập được, dùng quy trình đặt lại mật khẩu. Profile online không tự sửa dữ liệu. Ba lần sai khóa 15 phút. Mã reset tồn tại 10 phút, dùng một lần, tối đa 5 lần thử và gửi cách nhau ít nhất 60 giây. Cần cấu hình SMTP để dùng chức năng gửi mã.

### Phiên đăng nhập và giới hạn truy cập

- Sau đăng nhập web/API hoặc đăng ký web thành công, server thay mã phiên. Phiên SQL được đối chiếu với mã tài khoản, quyền và dấu kiểm tra mật khẩu hiện hành trên mỗi yêu cầu được bảo vệ. Đổi quyền hoặc mật khẩu sẽ làm phiên cũ mất hiệu lực ở lần truy cập tiếp theo. Đăng nhập lại sau khi nâng cấp. Tài khoản Firebase sử dụng token và quyền đọc từ RTDB.
- Quyền quản lý được khai báo bằng `@ManagerOnly` trên controller hoặc phương thức. Khi thêm chức năng quản lý, gắn khai báo này và kiểm tra quyền, chủ sở hữu ở nghiệp vụ tương ứng. Không dùng vai trò gửi từ app để phân quyền.
- Mỗi tiến trình có cửa sổ 60 giây. Mặc định `pawpal.rate.ip` là 300 yêu cầu controller/IP, `pawpal.rate.account` là 180 yêu cầu bảo vệ/tài khoản và `pawpal.rate.auth` là 20 yêu cầu xác thực công khai/IP (gồm kiểm tra tên, email, đăng nhập, đăng ký và đặt lại mật khẩu). Khi quá giới hạn, HTTP 429 kèm `Retry-After` tính bằng giây. Khóa tài khoản do sai mật khẩu là cơ chế riêng.
- Có thể cấu hình bằng PAWPAL_RATE_IP, PAWPAL_RATE_ACCOUNT và PAWPAL_RATE_AUTH. Bộ đếm chỉ áp dụng trong từng JVM, đặt lại khi khởi động. IP lấy từ địa chỉ kết nối. Nếu chạy sau proxy cần cấu hình proxy tin cậy và giới hạn chung tại điểm vào. Các lệnh gọi Firebase trực tiếp từ ứng dụng không đi qua giới hạn này.

## Khách hàng

| Method | Route | Body / query |
|---|---|---|
| GET / PUT | `/customer/api/profile` | PUT: `name, phoneNumber, address?, imageURL?` |
| GET / POST | `/customer/api/pets` | POST: `name, type, size, age, breed?, gender?, notes?, imageURL?` |
| PUT / DELETE | `/customer/api/pets/{pid}` | PUT cùng body POST; DELETE xóa mềm, chặn khi còn lịch đang mở |
| GET | `/appointment-system/api/services?q=` | Dịch vụ đang mở, giá/thời lượng, ưu đãi, thành phần gói |
| GET | `/appointment-system/api/groomers?q=&veterinary=` | Nhân viên đang nhận lịch (xếp theo `gid`); tìm tiếng Việt có/không dấu theo tên, chức danh, chuyên môn và mô tả công khai (`q` tối đa 100 ký tự), lọc tùy chọn `veterinary=true\|false`; không lộ địa chỉ/số điện thoại cá nhân |
| GET | `/appointment-system/api/groomers/{gid}` | Hồ sơ giới thiệu công khai của một nhân viên đang nhận lịch (`gid > 0`); trả `400` khi mã sai, `401` khi chưa đăng nhập, `404` khi không tồn tại hoặc đang tạm ngưng nhận lịch |
| POST | `/customer/api/uploads` | Multipart `file` (khách hoặc quản lý); ảnh PNG/JPEG ≤5 MB và ≤20 triệu pixel; trả `imageURL` |
| GET | `/customer/api/notifications` | Danh sách mới nhất trước, `readAt` null là chưa đọc |
| POST | `/customer/api/notifications/{id}/read` | Chỉ đánh dấu thông báo thuộc mình |

`type` chấp nhận `Dog/Cat/Other` hoặc `Chó/Mèo/Khác`; JSON cũng nhận alias `species`. `size` nhận `Small/Medium/Large` hoặc `Nhỏ/Vừa/Lớn`. Tuổi 0–30, tên tối đa 40, giống 40, ghi chú 300 ký tự. Ảnh phải là URL upload, tài nguyên `/assets/` hoặc HTTPS, không lưu URI cục bộ của điện thoại.

## Báo giá và đặt lịch

| Method | Route | Mục đích |
|---|---|---|
| POST | `/Appointment/api/quote` | Body `petId, serviceIds`; trả `items, subtotal, discount, totalPrice, durationMinutes` |
| POST | `/Appointment/api/slots?date=yyyy-MM-dd` | Body `petId, serviceIds, groomerId?`; trả `startTime, groomerId` còn trống |
| POST | `/Appointment/api/availability?date=yyyy-MM-dd` | Cùng body lấy giờ trống; trả `{quote, slots}` từ một snapshot danh mục, dùng cho form mobile |
| POST | `/Appointment/api/appointments` | Gửi yêu cầu đặt lịch |
| GET | `/Appointment/api/appointments` | Lịch của khách đang đăng nhập. Có thể kết hợp `view`, `status`, `q`, `date` và phân trang. |
| GET | `/Appointment/api/appointments/{aid}` | Chi tiết có version |
| PUT | `/Appointment/api/appointments/{aid}` | Sửa một lần, khi pending; gửi booking body và version |
| POST | `/Appointment/api/appointments/{aid}/cancel?version=0` | Hủy lịch theo điều kiện thời gian |

Với Bearer Firebase, body quote/slots/availability/create/edit thay `petId, serviceIds` bằng `firebasePetId, firebaseServiceIds`. Backend đọc dữ liệu chính chủ và danh mục mới nhất từ RTDB cho từng lần báo giá/gửi lịch; không nhận snapshot do client tự khai báo. Hồ sơ cần có số điện thoại hợp lệ trước khi tạo lịch, cùng điều kiện trên form mobile. Phản hồi lịch gồm `firebasePetId`, mỗi `items[]` có `firebaseServiceId`, phục vụ chọn lại khi sửa. API thú cưng/dịch vụ SQL cũ không được dùng để sửa bản liên kết Firebase.

Mobile gọi availability một lần khi đổi thú cưng, dịch vụ, ngày hoặc nhân viên. Khi sửa, gửi thêm editingAid/version để bỏ qua chính lịch đang sửa sau khi xác minh quyền và phiên bản. Các API quote/slots riêng vẫn tương thích. Giờ trống chỉ là kết quả đọc, không giữ chỗ; create/edit tiếp tục đọc mới Firebase và khóa SQL để đối chiếu giá và xung đột.

Ví dụ body đặt lịch sau khi đã xem báo giá:

```json
{
  "firebasePetId": "-FirebasePetKey",
  "firebaseServiceIds": ["-FirebaseServiceKey1", "-FirebaseServiceKey3"],
  "groomerId": null,
  "startTime": "2026-12-01T10:00:00+07:00",
  "expectedTotal": 230000,
  "expectedDuration": 90,
  "expectedDiscount": 0
}
```

`groomerId: null` nghĩa là bất kỳ nhân viên phù hợp. Khi gửi, backend tính lại báo giá; nếu khác giá/thời lượng đã xem thì trả 409 để frontend hiển thị lại. Client không được quyết định user, trạng thái, tổng tiền hoặc snapshot.

Để khớp bước kiểm tra trong `PawPal-Nang-Mat-Ong.html`, frontend gửi thêm `expectedDiscount` từ báo giá khi tạo/sửa lịch. Backend trả 409 nếu ưu đãi thay đổi, kể cả khi tổng tiền cuối cùng vẫn bằng nhau. Trường này tùy chọn để giữ tương thích các client cũ chỉ gửi tổng tiền/thời lượng; không dùng nó để tính tiền. Nếu màn kiểm tra đã hiện một nhân viên dự kiến, gửi `groomerId` nhận từ slot đó để không tự chọn sang nhân viên khác.

- Chỉ đặt cho thú cưng của mình. Chỉ tương lai, giờ bắt đầu cách 30 phút, toàn bộ dịch vụ nằm trong 08:00–18:00.
- Khám thú y tách lịch với chăm sóc khác. Nhân viên phải đang nhận lịch và thuộc loại chuyên môn phù hợp. Dùng `veterinary: true` hoặc chức danh `Bác sĩ thú y`; đây là phân loại khám/chăm sóc, chưa phải hệ thống kỹ năng chi tiết theo từng giống.
- Chặn trùng khoảng thời gian của nhân viên và thú cưng. Lịch kết thúc đúng lúc lịch tiếp theo bắt đầu được phép.
- Khóa các hàng nhân viên theo thứ tự ID trong cùng transaction, rồi kiểm tra lịch bằng locking read trước khi ghi. Cả đặt mới, sửa, phân công và hủy dùng cùng thứ tự khóa. Cách này phù hợp một cửa hàng; cần tối ưu khi mở rộng quy mô.
- Pending quá giờ bắt đầu có trạng thái hiệu lực `expired`; tác vụ định kỳ lưu trạng thái và thông báo trong tối đa khoảng 60 giây.
- Khách hủy pending khi chưa bắt đầu; confirmed cần trước ít nhất 24 giờ. Sửa chỉ một lần khi pending.
- Tên/giá/thời lượng/giảm giá của dịch vụ được chụp vào `appointment_item`. Đổi danh mục không sửa giá lịch đã chốt.

## Quản lý

Form nhân viên chấp nhận số điện thoại tùy chọn: chuỗi rỗng lưu thành null; khi nhập dùng 7–20 ký tự gồm số và dấu định dạng. Ảnh tùy chọn có thể gửi chuỗi rỗng. Giới hạn còn lại: tên/chức danh 50 ký tự, mô tả 255, chuyên môn 500, kinh nghiệm 0–80 năm. API tìm khách hàng (`q`) tìm không phân biệt dấu theo tên hiển thị, username, email và số điện thoại, kể cả tài khoản liên kết Firebase.

| Method | Route | Body / query |
|---|---|---|
| GET / POST | `/maintain/api/services` | GET `q?`; POST ServiceType |
| PUT | `/maintain/api/services/{sid}` | ServiceType đầy đủ |
| POST | `/maintain/api/services/{sid}/active?active=false` | Tạm ngưng/mở dịch vụ |
| GET / POST | `/maintain/api/groomers` | GET trả mảng; POST Groomer |
| PUT / DELETE | `/maintain/api/groomers/{gid}` | PUT Groomer; chặn DELETE nếu có lịch sử |
| POST | `/maintain/api/groomers/{gid}/accepting?accepting=false` | Tạm ngưng/mở nhân viên |
| GET | `/maintain/api/users?q=&archived=false` | Mảng thẻ khách hàng. Dùng `archived=true` để xem hồ sơ lưu trữ. |
| GET | `/maintain/api/users/{uid}` | Chi tiết, `kind` là `contact`, `firebase` hoặc `legacy`, kèm `archivedAt` và `version`. |
| GET | `/maintain/api/users/{uid}/pets` | Hồ sơ thú cưng đang hoạt động, định danh bằng `petKey`. |
| GET | `/maintain/api/users/{uid}/appointments?page=0&size=20` | Lịch riêng của khách, sắp theo `startTime DESC, aid DESC`. Trả `items`, `page`, `size`, `hasNext`. `size` từ 1 đến 50. |
| POST | `/maintain/api/users` | Tạo hồ sơ tại quầy từ `name`, `phoneNumber`, `email`, `address` và `requestId`. |
| PUT | `/maintain/api/users/{uid}` | Cập nhật `name`, `phoneNumber`, `address` kèm `version`. Chỉ hồ sơ tại quầy nhận thêm `email` liên hệ. |
| DELETE | `/maintain/api/users/{uid}` | Lưu trữ hồ sơ. Gọi lại trên hồ sơ đã lưu trữ trả thành công. |
| GET | `/maintain/api/appointments?status=&q=&date=&groomerId=` | Lọc theo trạng thái, từ khóa, ngày và nhân viên |
| GET | `/maintain/api/appointments/capabilities` | Trả `{ "managerRescheduleEnabled": false }` trong `data` |
| GET | `/maintain/api/appointments/{aid}` | Chi tiết |
| GET | `/maintain/api/appointments/{aid}/reschedule-slots?date=2026-12-25&version=7` | Trả mảng giờ trống gồm `startTime` có múi giờ và `groomerId` |
| POST | `/maintain/api/appointments/{aid}/reschedule` | Nhận `{ "startTime": "2026-12-25T09:30:00+07:00", "version": 7 }` và trả lịch với phiên bản mới |
| POST | `/maintain/api/appointments/{aid}/assign` | `{ "groomerId": 2, "version": 0 }` |
| POST | `/maintain/api/appointments/{aid}/status` | `{ "status": "confirmed", "groomerId": 2, "version": 0 }` |
| GET | `/maintain/api/dashboard?period=7` | Tổng quan cùng nguồn báo cáo |
| GET | `/maintain/api/reports?period=7` | `7`, `30`, `all`; hoặc `from=...&to=...` |
| GET | `/maintain/api/reports.csv?period=7` | CSV chi tiết, cùng bộ lọc báo cáo |

Ví dụ báo cáo theo khoảng tùy chọn dùng `GET /maintain/api/reports?from=2026-12-10&to=2026-12-12&summary=true`. CSV tương ứng dùng `GET /maintain/api/reports.csv?from=2026-12-10&to=2026-12-12`. Truyền cả hai mốc theo định dạng `YYYY-MM-DD`. Khoảng tính theo ngày bắt đầu lịch hẹn tại `Asia/Ho_Chi_Minh` và bao gồm hai ngày đã chọn. Thiếu một mốc, ngày sai hoặc khoảng đảo ngược trả HTTP 400. Khi truyền cặp ngày hợp lệ, cặp ngày được ưu tiên hơn `period`.

`uniqueCustomerCount` đếm số UID có ít nhất một lịch hoàn thành trong kỳ, bao gồm trạng thái cũ `finished`. `customerCount` của dashboard đếm tổng hồ sơ khách hàng. `daily[].revenue` lấy tổng tiền đã ghi của các lịch hoàn thành theo ngày hẹn. App tính tỷ trọng mỗi dịch vụ trên tổng `serviceCounts`, trong đó một lịch có thể có nhiều lượt dịch vụ và lịch đã hủy, bị từ chối hoặc hết hạn được loại khỏi thống kê lượt.

Các API khách hàng yêu cầu vai trò quản lý. `uid` là mã SQL của khách. Form tạo yêu cầu ít nhất một trong hai trường email liên hệ hoặc số điện thoại. `requestId` gồm 16–36 ký tự chữ, số, dấu gạch ngang hoặc gạch dưới. Khi thử lại sau mất kết nối, gửi cùng mã và cùng nội dung để nhận lại hồ sơ đã tạo.

Mã lỗi `409` gồm `CUSTOMER_EMAIL_EXISTS` (trả `data.uid` để mở hồ sơ), `CUSTOMER_REQUEST_REUSED`, `CUSTOMER_VERSION_CONFLICT`, `CUSTOMER_ARCHIVED` và `CUSTOMER_OPEN_APPOINTMENTS`. Lưu trữ giữ hồ sơ thú cưng, lịch cũ và báo cáo. Khách đã lưu trữ vẫn xem được lịch cũ. Khi tạo lịch mới, API đặt lịch trả `409 CUSTOMER_ARCHIVED`.

Profile MySQL online dùng chế độ kiểm tra schema. Áp dụng một lần [migration khách hàng](migrations/manager-customers.sql) vào cơ sở dữ liệu đích trước khi chạy backend mới. Các bản ghi hiện hữu bắt đầu ở trạng thái đang hoạt động. Profile phát triển dùng Hibernate schema update.

`date=YYYY-MM-DD` lọc theo ngày bắt đầu ở `Asia/Ho_Chi_Minh`. `groomerId` là số nguyên dương và có thể trỏ đến nhân viên đã tạm ngưng. Các điều kiện `view`, `status`, `q`, `date` và `groomerId` kết hợp trước phân trang. Ngày sai hoặc `groomerId` sai trả `400`. Với `view=today` hoặc `view=agenda`, truyền ngày khác hôm nay sẽ nhận mảng rỗng.

Để xem trang đầu của lịch sắp tới đã phân công cho nhân viên có `gid=7`, gọi `GET /maintain/api/appointments?view=upcoming&groomerId=7&page=0&size=10`. API dùng cùng điều kiện với `upcomingAppointmentCount` trên thẻ nhân viên, gồm lịch có giờ bắt đầu sau thời điểm truy vấn và có trạng thái `pending` hoặc `confirmed` (bao gồm trạng thái cũ `accepted`). Kết quả sắp tăng dần theo `startTime` và `aid`.

Quyền dời lịch mặc định tắt. Đặt `PAWPAL_MANAGER_RESCHEDULE_ENABLED=true` cho tiến trình backend của cửa hàng và khởi động lại để cấp quyền. Hai API dời lịch yêu cầu vai trò quản lý và cấu hình bật. Có thể dời lịch chờ xác nhận hoặc đã xác nhận còn ở tương lai. Giờ mới dùng mốc 30 phút trong khung 08:00–18:00 theo giờ cửa hàng và cần đủ thời lượng cho cả nhân viên đang phụ trách và thú cưng. Dời thành công cập nhật ngày giờ trên lịch và tạo một thông báo cho khách.

API dời lịch trả `400` khi đầu vào sai, `403` khi thiếu quyền, `404` khi không thấy lịch và `409` khi lịch đã đổi phiên bản, không còn đủ điều kiện hoặc giờ mới bị trùng. Giờ trống chỉ phản ánh dữ liệu lúc tra cứu. Backend kiểm tra lại khi lưu.

ServiceType: `serviceName, basicPrice, serviceTime, active, category, veterinary, description, imageURL, packageItems, discountPercent, promotionStart, promotionEnd`. `packageItems` là mảng ID dịch vụ đơn; không lồng gói hoặc chọn gói cùng thành phần trùng. Thời lượng 5–600 phút; ưu đãi 0–99%, bắt buộc khoảng ngày khi >0, làm tròn xuống VND.

Groomer: `name, gender, rank, phoneNumber, address, description, title, experienceYears, specialties, veterinary, acceptingAppointments, imageURL`. `specialties` giữ chuỗi theo frontend hiện tại. `address` là trường riêng; API đọc dữ liệu cũ có thể tách từ dòng `Địa chỉ:` nhưng không trả dòng đó lặp lại trong description. Khi sửa phải dùng ID trên URL; không dùng POST tạo mới để sửa.

`gender` của nhân viên bắt buộc có nội dung, tối đa 20 ký tự; `null`, chuỗi rỗng và chuỗi chỉ có khoảng trắng đều trả HTTP 400 khi thêm hoặc sửa.

Trạng thái: `pending → confirmed/rejected`; `confirmed → completed/cancelled`. Chỉ completed sau giờ kết thúc. Phân công lại pending/confirmed trước giờ bắt đầu; không tính lại giá lịch đã chốt. Mọi thay đổi dùng version mới nhất, trả 409 khi cũ. Dữ liệu web cũ `Accepted/Finished` được đọc thành `confirmed/completed`.

Báo cáo lọc theo ngày bắt đầu lịch ở Việt Nam (từ đầu ngày đến hết ngày), doanh thu chỉ lịch completed; dịch vụ phổ biến loại cancelled/rejected/expired. CSV có từng lịch, escape dấu phẩy/nháy/xuống dòng và xử lý ô có thể bị phần mềm bảng tính hiểu là công thức.

`GET /maintain/api/dashboard` trả `data.petCount` là tổng hồ sơ thú cưng đang hoạt động tại thời điểm tải, dùng cùng quy tắc với danh sách `/maintain/api/pets` khi không có từ khóa. Tổng gồm hồ sơ hợp lệ từ Firebase Realtime Database (`ownerId` khớp UID trên đường dẫn) và hồ sơ MySQL độc lập (`firebaseKey IS NULL`, có chủ nuôi, `type` khác chuỗi rỗng, `deleted` là `false` hoặc `null`). Bản ghi MySQL liên kết phục vụ lịch sử đặt lịch. Tổng dùng cho cả hai chế độ `summary` và không phụ thuộc vào `period`.

Với `PAWPAL_FIREBASE_ENABLED=false`, `petCount` chỉ tính hồ sơ MySQL độc lập. Khi Firebase được bật nhưng bước đọc hồ sơ lỗi hoặc quá thời gian sau khi đã xác thực, Dashboard trả `petCount: null` cùng các số liệu SQL. Giá trị `0` thể hiện tổng đã tính thành công và không có hồ sơ phù hợp.

`daily[].appointments` chỉ đếm lịch còn được tính trong biểu đồ (pending, confirmed, completed), loại cancelled/rejected/expired như HTML Nắng Mật Ong. `totalAppointments` và `statusCounts` vẫn bao gồm các trạng thái để thống kê/xuất CSV đầy đủ.

### Quản lý thú cưng toàn cửa hàng

| Method | Tuyến | Dữ liệu |
| --- | --- | --- |
| GET | `/maintain/api/pets` | `q` tùy chọn, tối đa 100 ký tự. Tìm tên thú cưng hoặc tên chủ nuôi có dấu hoặc không dấu. `page` từ 0 và `size` mặc định 20, giới hạn 1–50. Phản hồi gồm `items`, `page`, `size`, `total`, `hasNext`. |
| GET | `/maintain/api/pets/{petKey}` | Trả `petKey`, `name`, `species`, `ownerName`, `imageURL`, `breed`, `age`, `size`, `gender`, `notes` và `version`. |
| PUT | `/maintain/api/pets/{petKey}` | Nhận `version` từ lần đọc và các trường `name`, `species`, `breed`, `age`, `size`, `gender`, `notes`. Gửi `imageURL` khi đổi ảnh. Trả chi tiết và phiên bản của hồ sơ sau khi lưu. |

Danh sách gồm hồ sơ Firebase tại `pets/{uid}/{petId}` và hồ sơ MySQL độc lập còn hoạt động. Hồ sơ Firebase dùng khóa `firebase:{uid}:{petId}`. Hồ sơ MySQL dùng `sql:{pid}`. App mã hóa `petKey` khi đặt vào URL. Mỗi dòng trả `petKey`, `name`, `species`, `ownerName` và `imageURL`. Backend lọc trước khi chọn trang và sắp xếp theo tên thú cưng đã chuẩn hóa, sau đó theo khóa hồ sơ.

Các tuyến này yêu cầu quyền quản lý. `version` là chuỗi do máy chủ cấp và cần gửi nguyên giá trị khi lưu. `400` báo đầu vào không hợp lệ. `401` yêu cầu đăng nhập và `403` báo thiếu quyền. `404` báo hồ sơ không còn khả dụng. `409` báo hồ sơ đã thay đổi trong lúc chỉnh sửa. Tải lại chi tiết và đối chiếu trước khi lưu lại. Nếu kết nối Firebase gián đoạn (`503`), kiểm tra phiên bản trên máy chủ trước khi gửi lại yêu cầu lưu.

## Đánh giá dịch vụ và phản hồi khách hàng

| Method | Route | Dữ liệu |
| --- | --- | --- |
| GET | `/api/appointments/{aid}/invoice` | Trả `paid`, `canReview` và hóa đơn nếu có. Khi đã đánh giá, `review` chứa số sao, nội dung, ảnh và `reply` nếu cửa hàng đã trả lời. |
| GET | `/api/appointments/{aid}/review` | Trả đánh giá của lịch hoặc `data: null`. Chủ lịch và quản lý có quyền xem. |
| POST | `/api/appointments/{aid}/review` | Chủ lịch gửi `{ stars, content?, imageUrl? }`. `stars` là số nguyên từ 1 đến 5. Nhận xét tối đa 500 ký tự và ảnh tùy chọn phải dùng URL tải ảnh của PawPal. Lịch phải hoàn thành và có hóa đơn `cash` hoặc `transfer`. |
| GET | `/maintain/api/feedback?page=0&paged=true` | Quản lý nhận `{ items, page, hasNext }`, gồm các đánh giá đang chờ theo `createdAt DESC, id DESC`. Mỗi trang tối đa 25 mục, đánh số từ 0. Bỏ `paged` hoặc gửi `paged=false` để nhận mảng như các bản app trước. |
| PUT | `/maintain/api/feedback/{aid}/reply` | Quản lý gửi `{ reply }` với nội dung từ 1 đến 500 ký tự sau khi bỏ khoảng trắng ở hai đầu. Trả đánh giá kèm câu trả lời và thời điểm trả lời. |

`Review.id` là mã lịch `aid`. Mỗi lịch được đánh giá một lần và mỗi đánh giá nhận một câu trả lời. `400` báo dữ liệu hoặc điều kiện đánh giá chưa hợp lệ. `401` báo cần đăng nhập, `403` báo sai vai trò, `404` báo lịch hoặc đánh giá không khả dụng với tài khoản hiện tại. `409` báo đánh giá hoặc câu trả lời đã tồn tại. Đọc lại dữ liệu trước khi thử gửi lại.

## Frontend cần nối tiếp

Giữ đúng `src/api/`, `hooks/`, `context/`, `screens/`, `components/`, `theme/`, `storage/` theo TXT. Nối các route mới trong `authApi`, `appointmentApi`, `petApi`, `serviceApi`, `groomerApi`, `managerApi`; bỏ phân tích HTML trong API mobile. Hook điều phối tải/ghi; screen dùng hook/context. Backend không tự sửa các file frontend.

File TXT mô tả `.js`; frontend đang là TypeScript `.tsx`. Luồng đánh giá và phản hồi có trong ứng dụng mobile qua chi tiết lịch hẹn, hóa đơn và tài khoản quản lý.


## Phân trang, báo cáo tóm tắt và giới hạn Firebase — 12/12/2026

- `GET /Appointment/api/appointments?page=0&size=20` và `GET /maintain/api/appointments?page=0&size=20`: trả `data` là mảng như trước, trang đánh số từ 0; size 1–100, page tối đa 100000. Phải truyền cả page lẫn size. Trang không còn dữ liệu trả mảng rỗng. Tham số status/q giữ nguyên. Không truyền page/size vẫn trả danh sách đầy đủ để không làm mất lịch trên frontend hiện tại; client cần chủ động dùng phân trang khi dữ liệu lớn.
- Truy vấn lọc chủ sở hữu và trạng thái tại SQL, xếp startTime giảm dần rồi aid giảm dần để ổn định trang. Tìm kiếm tiếng Việt không dấu vẫn dùng TextUtil trong các batch SQL tối đa 100 lịch; khi tìm trang sâu hoặc từ khóa ít kết quả vẫn phải quét nhiều batch, chưa phải tìm kiếm full-text tại DB.
- Từ 15/12/2026, tham số tùy chọn `view` nhận `all` (mặc định), `upcoming`, `history`, `today`, `agenda`. `upcoming` lấy lịch pending/confirmed trong tương lai và xếp giờ tăng dần, `history` lấy phần còn lại. `today` lấy mọi trạng thái trong ngày Việt Nam, `agenda` chỉ lấy pending/confirmed/completed trong ngày và xếp giờ tăng dần. Tất cả điều kiện thời gian/quyền/trạng thái được áp dụng trước phân trang, mỗi thứ tự có aid để phân biệt lịch cùng giờ. `q` tiếp tục tìm kiếm tiếng Việt không dấu trước khi chọn trang.
- Với API khách, `date=YYYY-MM-DD` lọc theo giờ bắt đầu của lịch, từ đầu ngày đã chọn đến trước đầu ngày kế tiếp theo `Asia/Ho_Chi_Minh`. Bỏ `date` để xem toàn bộ phạm vi của tab. Ví dụ `GET /Appointment/api/appointments?view=history&status=completed&q=tam&date=2026-12-21&page=0&size=10` tìm dịch vụ “Tắm” trong các lịch đã hoàn thành ngày 21/12 của khách. Cũng có thể nhập tên thú cưng hoặc mã lịch đang hiển thị vào `q`. Ngày sai như `2026-02-30` hoặc `21/12/2026` trả HTTP 400.
- Frontend tải trang 10 lịch trên màn danh sách, trang chủ lấy một lịch gần nhất, dashboard lấy tối đa 10 lịch hôm nay và số đếm đầy đủ từ báo cáo tổng hợp. Màn quản lý ghi rõ số đã tải. Dashboard/biểu đồ dùng summary=true, CSV tải riêng với cùng kỳ báo cáo và Firebase Bearer khi bấm xem/chia sẻ, không xuất từ trang lịch đang hiển thị.
- `GET /maintain/api/reports?period=all&summary=true` và `GET /maintain/api/dashboard?period=7&summary=true`: bỏ trường appointments khỏi response, giữ các số liệu và biểu đồ. Khi summary=false hoặc không truyền, response cũ vẫn có appointments. SQL tổng hợp ngày, trạng thái, doanh thu, lượt dịch vụ và khách có lịch hoàn thành, kể cả dữ liệu trạng thái cũ.
- Danh sách nhân viên đếm lịch sắp tới bằng GROUP BY, không tải toàn bộ lịch. Dashboard đếm khách/lịch chờ bằng SQL.
- Firebase readMany có 8 worker, hàng đợi tối đa 128 tác vụ; quá tải trả 503. Mỗi batch có thời hạn tổng mặc định 8000 ms, cấu hình `pawpal.firebase.read-timeout-ms` (trên môi trường Spring có thể dùng PAWPAL_FIREBASE_READ_TIMEOUT_MS). Timeout hoặc gián đoạn sẽ hủy tác vụ của batch và dọn hàng đợi; không trả dữ liệu quyền/danh mục một phần.
- Giờ trống không giữ chỗ. Tạo/sửa lịch ghi chỉ mục bảo vệ Firebase và đọc dữ liệu Firebase trước khi mở transaction khóa lịch MySQL; transaction ghi có timeout 15 giây. Trong đoạn khóa, server kiểm tra chủ sở hữu, phiên bản, báo giá và trùng lịch bằng snapshot mới lấy của chính request. Không cache danh mục/quyền giữa các request. Hai hệ thống không có transaction phân tán; thay đổi Firebase đang diễn ra đồng thời không thể có cam kết atomic với SQL. Khi ghi SQL thất bại, dọn reservation mới; reservation cũ chỉ gỡ sau khi sửa/hủy SQL commit thành công.
- Từ 15/12/2026, xác minh chữ ký token trước khi tin UID, sau đó kiểm tra thu hồi token song song với đọc role/hồ sơ. Chỉ chấp nhận khi cả hai hoàn tất trong thời hạn; lỗi/timeout không cấp quyền bằng dữ liệu một phần. Hồ sơ SQL khớp dữ liệu Firebase vừa đọc chỉ cần SELECT, không mở giao dịch ghi; hồ sơ hoặc quyền thay đổi vẫn được đồng bộ. Không cache role/token đã xác minh giữa các request.
- Với tài khoản Firebase, nếu cùng người dùng gửi lại yêu cầu tạo lịch cho cùng thú cưng, cùng thời điểm và cùng lựa chọn nhân viên trên một máy khi yêu cầu trước còn chạy, API trả 409. Kiểm tra danh sách lịch trước khi gửi lại. Dấu chặn tạm được xóa khi xử lý xong, kể cả khi lỗi. Các máy khác vẫn kiểm tra trùng lịch bằng khóa MySQL. Khi tạo lịch, backend đọc lịch bận một lần sau khi khóa nhân viên và hồ sơ. Hồ sơ mới được bảo vệ bằng ràng buộc duy nhất trên `pet.firebase_key`.
- Truy vấn lịch bận chỉ lấy ID, khóa Firebase của thú cưng và khoảng thời gian; loại lịch kết thúc và pending đã hết hạn ở SQL. Khi tạo hoặc sửa lịch, backend khóa nhân viên được chọn hoặc nhóm nhân viên đang nhận lịch nếu tự phân công. Sau khi khóa hồ sơ thú cưng, backend đọc lại khung giờ ở mức READ COMMITTED để tránh trùng thú cưng giữa hai nhân viên. Hủy lịch chỉ cần khóa và kiểm tra phiên bản lịch. Một số thao tác quản lý vẫn khóa toàn bộ nhân viên. Báo giá Firebase không mở transaction SQL trong lúc gọi mạng; create/edit dùng lại các entity vừa đồng bộ từ snapshot của chính request để tránh đọc lặp trong đoạn khóa.
