# PawPal · Cài đặt và vận hành backend

Nếu cần chạy cả app Android, xem [hướng dẫn từ thư mục gốc](../../README.md). Hướng dẫn này dành cho người muốn chạy riêng Spring Boot hoặc quản lý cấu hình. Mở PowerShell tại `backend`, nơi có `pom.xml`.

## Chọn môi trường

| Profile | Dữ liệu | Cấu hình | Hibernate |
|---|---|---|---|
| `online` | MySQL chung của nhóm trên Enzonic | `.env` và `.env.mysql-online` | `validate` theo cấu hình nhóm |
| `docker` | MySQL riêng trên máy | `.env` và `docker-compose.yml` | `update` |

Chọn profile rõ ràng khi chạy. Hai database độc lập. Chuyển profile không sao chép hay đồng bộ dữ liệu. Cùng một Firebase có thể phục vụ cả hai, vì vậy phải tách phạm vi khóa đặt lịch theo database.

## 1. Chạy riêng backend với MySQL online

Cần JDK 17 và kết nối Internet. Kiểm tra Java và Maven Wrapper trước khi chạy.

```powershell
java -version
.\mvnw.cmd -version
```

Nếu đã cài Maven, có thể thay `.\mvnw.cmd` bằng `mvn.cmd`. Trên máy Windows có đường dẫn chứa dấu tiếng Việt, đặt mã hóa UTF-8 trong cửa sổ đang dùng.

```powershell
$env:JAVA_TOOL_OPTIONS = "$env:JAVA_TOOL_OPTIONS -Dfile.encoding=UTF-8 -Dsun.jnu.encoding=UTF-8"
if (!(Test-Path -LiteralPath .env)) { Copy-Item .env.example .env }
```

1. Nhận `.env.mysql-online` từ người phụ trách database qua kênh riêng. Đặt file cạnh `pom.xml`. Kiểm tra bằng `Get-ChildItem -Force -Name .env*` để thấy tên file mà không in nội dung.
2. Mở `.env`, giữ project ID và URL Realtime Database đã có trong mẫu. Cập nhật hai dòng bên dưới. Thay đường dẫn ví dụ bằng đường dẫn thật, dùng dấu `/` trong file cấu hình.
3. Nếu đã dùng launcher ở thư mục gốc, kiểm tra cấu hình hiện có trước khi sửa. Không ghi đè file của máy đang dùng.

```dotenv
PAWPAL_FIREBASE_ENABLED=true
PAWPAL_FIREBASE_CREDENTIALS_FILE=C:/Firebase/pawpal-admin.json
```

Chạy backend tại địa chỉ loopback của máy.

```powershell
.\mvnw.cmd "-Dspring-boot.run.profiles=online" "-Dspring-boot.run.arguments=--server.address=127.0.0.1" spring-boot:run
```

Đợi log xuất hiện `Started AppointmentSystemApplication`. Mở PowerShell khác và kiểm tra API yêu cầu đăng nhập.

```powershell
curl.exe -i http://127.0.0.1:8080/maintain/api/groomers
```

HTTP 401 là kết quả dự kiến khi chưa gửi token. Để kiểm tra đầy đủ Firebase và MySQL, đăng nhập trên app và mở **Lịch hẹn**. Nhấn Ctrl+C ở cửa sổ chạy Maven để dừng backend. Nếu đã mở bằng launcher, chạy `.\Stop-PawPal.ps1` từ thư mục gốc.

## 2. Cấu hình MySQL cho nhóm

Người phụ trách có thể tạo cấu hình từ [mysql-online.env.example](../mysql-online.env.example) trên máy chưa có file kết nối. Với database đã hoạt động, cấp lại cấu hình hiện có và giữ cùng scope.

| Trường | Cách dùng |
|---|---|
| `PAWPAL_DB_URL` | URL JDBC gồm hostname, cổng và database. Giữ `sslMode=VERIFY_IDENTITY`, `connectionTimeZone=Asia/Ho_Chi_Minh` và `forceConnectionTimeZoneToSession=true`. |
| `PAWPAL_DB_USER`, `PAWPAL_DB_PASSWORD` | Thông tin đăng nhập MySQL do quản trị viên cấp riêng. Tách mật khẩu khỏi URL. |
| `PAWPAL_DDL_AUTO` | Dùng `validate` cho database chung đã có bảng. Nếu thiếu cột, kiểm tra phiên bản schema và sao lưu trước khi quản trị viên cập nhật. |
| `PAWPAL_DB_POOL_SIZE` | Mặc định 3 kết nối mỗi backend. Để chạy đồng thời 3 lượt ghi như bản đo, đặt `PAWPAL_DB_POOL_SIZE=6` trong `backend/.env.mysql-online` rồi khởi động lại. Mỗi backend khi đó giữ 3 kết nối thông thường và 3 kết nối ghi. Kiểm tra tổng hạn mức của tất cả máy trước khi tăng. MySQL online cần hỗ trợ `GET_LOCK` và `RELEASE_ALL_LOCKS` trên cùng phiên, kết nối trực tiếp tới cùng máy chủ ghi. |
| `PAWPAL_DB_POOL_TIMEOUT_MS` | Mặc định 12000 ms để lấy kết nối từ pool. Toàn bộ yêu cầu HTTP có thể kéo dài hơn. |
| `PAWPAL_FIREBASE_BOOKING_SCOPE` | Cùng giá trị cho các máy dùng chung MySQL. Mỗi database độc lập cần giá trị riêng, dài 1–64 ký tự gồm chữ Latin, số hoặc dấu gạch ngang. |

Nếu đổi nhà cung cấp, sao lưu và chuyển dữ liệu, kiểm tra số bản ghi, khóa ngoại, chỉ mục và múi giờ trước khi chuyển kết nối của cả nhóm. Khởi động lại backend sau khi thay cấu hình. Khi chuyển sang database khác, kiểm tra lịch đang mở và khóa Firebase trước khi cho phép ghi. Không chạy đồng thời hai database độc lập với cùng scope.

## 3. Firebase và quyền truy cập

App gửi Firebase ID token. Backend kiểm tra token và trạng thái thu hồi, đọc quyền từ `roles/{uid}` và liên kết tài khoản bằng Firebase UID. Email trùng tài khoản SQL chưa liên kết sẽ trả 409 để quản trị viên kiểm tra. Không tự gộp tài khoản theo email.

- Mỗi thành viên cần thông tin xác thực Firebase Admin hợp lệ cho `pawpal-e40a5`, lưu bên ngoài repository. Người quản trị cấp quyền cần thiết và thu hồi khi thành viên rời nhóm. Không đưa JSON vào app, Git hay nhật ký.
- Hồ sơ, thú cưng và dịch vụ lấy từ Firebase. Khi tạo hoặc sửa lịch, backend kiểm tra giá, thời lượng, quyền sở hữu và lưu thông tin tại thời điểm đặt vào MySQL. Khi nhận 409, tải lại lịch hoặc báo giá trước khi gửi tiếp.
- Backend bảo vệ thú cưng có lịch bằng `petBookings/{uid}/{petId}`. Khi hủy hoặc kết thúc lịch, khóa được dọn sau khi MySQL xác nhận giao dịch. Nếu mất mạng, giữ khóa để đối soát. Không xóa thủ công khóa của lịch đang mở.
- Sau 60 giây đầu và mặc định mỗi 5 phút, các máy dùng ETag và If-Match tại `backendLeases/booking/{scope}` để chọn máy đối soát. Máy được chọn đọc `petBookings`, lọc theo scope và truy vấn SQL theo lô tối đa 250 khóa. Chỉ dọn khóa mồ côi sau thời gian chờ 10 phút. Giữ quyền ghi hai nhánh này cho máy chủ.
- Để thử Firebase Emulator riêng, dùng project `demo-pawpal`, database URL `http://127.0.0.1:9000` và `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`. Gỡ biến Emulator khi về project thật. Xem [hướng dẫn Firebase](../../PawPal-develop/FIREBASE_SETUP.md).

## 4. MySQL Docker tùy chọn

Chỉ dùng khi cần dữ liệu SQL riêng. Bật Docker Desktop. Với máy mới chưa có `backend/.env` hoặc volume MySQL cũ, cách đơn giản nhất là chạy từ thư mục gốc.

```powershell
.\Start-PawPal.ps1 -Database docker -FirebaseCredentialsFile 'C:\Firebase\pawpal-admin.json' -Android
```

Nếu đã có `.env`, kiểm tra `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_ROOT_PASSWORD`, `MYSQL_PORT` và scope riêng của Docker. Nếu đã có volume, giữ đúng mật khẩu ban đầu. Đổi giá trị trong file không tự đổi tài khoản bên trong volume.

Để chạy thủ công sau khi cấu hình, quay về `backend` và dùng các lệnh sau.

```powershell
docker compose up -d --wait mysql
docker compose ps
.\mvnw.cmd "-Dspring-boot.run.profiles=docker" "-Dspring-boot.run.arguments=--server.address=127.0.0.1" spring-boot:run
```

Docker chỉ chạy MySQL. Spring chạy trên máy và khởi tạo bảng khi kết nối database trống. Dữ liệu nằm trong volume `pawpal-local_mysql-data`. Sau khi dừng Spring, dùng `docker compose stop mysql` để giữ dữ liệu. Nếu không khởi động được, xem `docker compose logs --tail 50 mysql`.

## 5. Kiểm thử và đóng gói

Từ `backend`, chạy lệnh sau khi dừng tiến trình đang sử dụng trực tiếp JAR trong `target`.

```powershell
.\mvnw.cmd package
```

Lệnh này chạy kiểm thử rồi tạo JAR. Bộ kiểm thử dùng H2 và mô phỏng dịch vụ ngoài. Launcher mặc định bỏ qua bước test khi khởi động. Xem [kết quả kiểm thử](VERIFICATION.md) để biết phạm vi đã chạy trên cloud.

Để chạy bản đã đóng gói bằng profile online, giữ nguyên hai file cấu hình ở thư mục làm việc và chạy từ `backend`.

```powershell
java -jar .\target\appointment_system-0.0.1-SNAPSHOT.jar --spring.profiles.active=online --server.address=127.0.0.1
```

## 6. Vận hành và bảo mật

- Sau cập nhật giai đoạn 6, đăng nhập lại nếu phiên SQL cũ trả 401. Tài khoản SQL dùng BCrypt. Chỉ môi trường ngoài profile online chạy chuyển đổi dữ liệu cũ khi khởi động. Sao lưu trước khi nâng cấp database cũ. Rà soát email trùng, đơn vị giá và múi giờ trong dữ liệu nhập.
- Đặt lại mật khẩu SQL qua email cần cấu hình SMTP bằng các biến `PAWPAL_MAIL_*`. Mobile sử dụng Firebase Auth. Xem [API và giới hạn truy cập](API.md).
- Launcher dùng HTTP trên loopback cho máy phát triển. Nếu triển khai lên máy chủ truy cập từ bên ngoài, cần cấu hình HTTPS, `PAWPAL_SECURE_COOKIE=true`, `PAWPAL_ALLOWED_ORIGINS` đúng miền web và giới hạn yêu cầu chung khi có nhiều tiến trình. App cần được build với địa chỉ API phù hợp.
- Lỗi 503 khi lấy kết nối có thể liên quan mạng, chứng chỉ, dịch vụ MySQL đang ngủ hoặc pool đã đầy. Kiểm tra log cục bộ, đối chiếu hostname và giới hạn kết nối trước khi tăng pool. Không gửi log chứa thông tin đăng nhập.
