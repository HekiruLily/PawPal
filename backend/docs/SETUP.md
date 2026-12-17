# Chạy và kiểm tra backend PawPal

## Môi trường

- JDK 17 dùng để phát triển/kiểm thử; bytecode dự án giữ Java 16 như cấu trúc gốc.
- Maven 3.9, MySQL 8, database `pet_shop`.
- Spring Boot chuyển từ parent SNAPSHOT không ổn định sang `2.7.18`; dependency JPA/JUnit/Mockito dùng cùng bộ phiên bản của Boot.

Thiết lập `PAWPAL_DB_URL`, `PAWPAL_DB_USER`, `PAWPAL_DB_PASSWORD`. Không đặt thông tin thật trong source. Mặc định URL là `jdbc:mysql://localhost:3306/pet_shop?connectionTimeZone=Asia/Ho_Chi_Minh`.

```powershell
$env:PAWPAL_DB_USER = 'pawpal'
$env:PAWPAL_DB_PASSWORD = 'mat-khau-local'
$env:JAVA_TOOL_OPTIONS = '-Dfile.encoding=UTF-8 -Dsun.jnu.encoding=UTF-8'
mvn spring-boot:run
```

Các biến tùy chọn: `PAWPAL_MAIL_HOST/PORT/USER/PASSWORD/AUTH/TLS`, `PAWPAL_ALLOWED_ORIGINS` (danh sách origin cách nhau bằng dấu phẩy), `PAWPAL_UPLOAD_DIRECTORY`, `PAWPAL_SECURE_COOKIE` và `PAWPAL_DDL_AUTO`.

App mobile dùng cookie session. Trình duyệt chỉ được gửi cookie từ origin đã cấu hình. Môi trường HTTPS đặt `PAWPAL_SECURE_COOKIE=true`. Ảnh mới lưu ở `uploads/`, trả đường dẫn `/uploads/...`; khi chuyển máy chủ cần mang theo thư mục này. Ảnh web cũ dùng `/g-images/` và `/u-images/` cần chuyển sang thư mục upload mới hoặc cấu hình phục vụ đường dẫn cũ phù hợp máy chủ.

## MySQL trên Docker cho máy phát triển

Chạy các lệnh dưới đây từ thư mục `backend/`. Docker Compose chỉ chạy MySQL; backend Spring chạy trên máy Windows với JDK/Maven. Image MySQL 8.0 giữ cùng dòng phiên bản với backend gốc.

### Chuẩn bị lần đầu trên máy mới

Mở Docker Desktop, chờ Docker Engine sẵn sàng, rồi tạo cấu hình riêng:

```powershell
if (!(Test-Path -LiteralPath '.env')) {
    Copy-Item -LiteralPath '.env.example' -Destination '.env'
}
```

Điền `MYSQL_PASSWORD` và `MYSQL_ROOT_PASSWORD` trong `.env` trước lần khởi tạo container đầu tiên. Không ghi đè `.env` đang dùng với một volume đã có dữ liệu. Trên máy được cấu hình trong lượt này, `.env` đã có mật khẩu riêng được tạo ngẫu nhiên; file được Git bỏ qua.

Mặc định kết nối là `127.0.0.1:3306`, database `pet_shop`, user ứng dụng `pawpal`. Nếu cổng 3306 đã có ứng dụng khác dùng, đổi `MYSQL_PORT` trong `.env`; profile Spring đọc cùng giá trị đó. Không cần cài thêm MySQL Server trực tiếp trên Windows.

### Chạy database và backend

```powershell
docker compose up -d --wait mysql
mvn "-Dspring-boot.run.profiles=docker" spring-boot:run
```

Nếu đã build JAR, có thể dùng lệnh sau thay cho Maven để chạy backend, không chạy hai lệnh cùng lúc trên cổng 8080:

```powershell
java -jar target/appointment_system-0.0.1-SNAPSHOT.jar --spring.profiles.active=docker
```

Profile `docker` trong `src/main/resources/application-docker.properties` đọc `.env` qua Spring Config Import. Spring không tự đọc `.env` nếu chạy profile mặc định. Profile này kết nối qua cổng loopback đã publish, dùng `ddl-auto=update`; Hibernate tạo/cập nhật bảng từ Entity hiện có sau khi MySQL tạo database `pet_shop`. Tài khoản `pawpal` dùng cho backend; tài khoản root chỉ dùng để quản trị cục bộ. URL JDBC của profile này cấu hình trao đổi public key và tắt SSL cho kết nối cục bộ qua loopback.

Để khởi tạo **cấu trúc bảng trống**, không cần xin file `.sql`. Dữ liệu người dùng, thú cưng, dịch vụ, nhân viên và lịch hẹn của nhóm cần được nhập/import riêng. Cấu hình này không tự tạo dữ liệu demo hay tài khoản manager.

```powershell
docker compose ps
docker compose logs --tail 50 mysql
docker compose exec mysql mysql -u pawpal -p pet_shop
```

Lệnh cuối hỏi mật khẩu ứng dụng trong `.env`; tại MySQL prompt có thể chạy `SHOW TABLES;` và `SELECT VERSION();`. Nếu đã đổi user hoặc tên database trong `.env`, sửa tương ứng trong lệnh.

### Lưu dữ liệu và dừng

Named volume `pawpal-local_mysql-data` giữ dữ liệu tại `/var/lib/mysql`, kể cả khi container được tạo lại. Dừng bằng `docker compose stop mysql`; chạy lại bằng lệnh `up` ở trên. `docker compose down` gỡ container/network và giữ named volume. Không thêm tùy chọn xóa volume nếu còn cần dữ liệu.

Các biến `MYSQL_DATABASE`, `MYSQL_USER` và mật khẩu chỉ khởi tạo database/user khi volume còn trống. Đổi mật khẩu trong `.env` sau đó không tự đổi mật khẩu đã lưu trong MySQL; phải cập nhật tài khoản MySQL tương ứng. Đổi `MYSQL_PORT` không làm thay đổi dữ liệu trong volume.

Docker MySQL này phục vụ backend Spring. Luồng mobile hiện kết nối qua Firebase ID token như mục dưới; thú cưng/dịch vụ vẫn lấy từ Firebase, lịch và snapshot lưu trong MySQL.

### Kết quả cấu hình trên máy ngày 24/11/2026

- Container `pawpal-local-mysql-1` chạy MySQL **8.0.46**, trạng thái healthy; chỉ publish `127.0.0.1:3306`.
- MySQL tạo database `pet_shop`, charset `utf8mb4`, timezone `+07:00`.
- Backend build thành công, khởi động với profile `docker` và kết nối bằng user ứng dụng từ `.env`.
- Trước khi chạy backend: 0 bảng. Sau khi Hibernate khởi tạo: 9 bảng (`appointment`, `appointment_item`, `groomer`, `notification`, `password_reset`, `pet`, `service_package_item`, `service_type`, `user`) và 7 khóa ngoại.
- Trang `http://127.0.0.1:8080/appointment-system` trả HTTP 200 trong lượt chạy kiểm tra. Tiến trình backend kiểm tra được dừng sau đó; container MySQL được giữ chạy để tiếp tục phát triển.
- Dữ liệu MySQL nằm trong named volume `pawpal-local_mysql-data`; file mật khẩu `.env` không được Git theo dõi.

Tài liệu: [image MySQL](https://hub.docker.com/_/mysql), [Docker volumes](https://docs.docker.com/engine/storage/volumes/), [Spring Config Import](https://docs.spring.io/spring-boot/docs/2.7.18/reference/html/features.html#features.external-config.files.importing).

## Kết nối Firebase với MySQL — 25/11/2026

Firebase Auth là danh tính của mobile. Thú cưng, hồ sơ liên hệ và danh mục dịch vụ có nguồn chính ở RTDB. Spring xác minh ID token bằng Firebase Admin (`checkRevoked=true`), đọc role từ `/roles/{uid}` mỗi yêu cầu, liên kết UID với `user.firebase_uid`, rồi dùng nghiệp vụ đặt lịch hiện có để lưu MySQL. Cookie cũ không được dùng thay token của mobile.

Trong `.env` của backend (đã được Git bỏ qua), đặt `PAWPAL_FIREBASE_ENABLED=true`, project ID và database URL tương ứng, cùng `PAWPAL_FIREBASE_CREDENTIALS_FILE` là đường dẫn tuyệt đối tới service-account JSON **bên ngoài mã nguồn**. Có thể dùng `GOOGLE_APPLICATION_CREDENTIALS`/ADC thay cho đường dẫn này. Không đưa file JSON vào frontend, Git hoặc báo cáo. Chạy profile `docker` để Spring đọc `.env`; không cần thêm service account vào app React Native.

Tài khoản SQL mới được tạo theo Firebase UID, không có mật khẩu đăng nhập SQL. Nếu email đã tồn tại trong dữ liệu SQL nhưng chưa có UID, backend trả 409; quản trị viên cần xác minh và gắn UID vào tài khoản đúng. Không tự nhập hai tài khoản dựa trên email. Người dùng chỉ mang token customer không thể dùng cookie manager để nâng quyền.

Các form quote/slots/create/edit của mobile gửi `firebasePetId` và `firebaseServiceIds`. Backend tự đọc `pets/{uid}/{petId}` và `services/{serviceId}`, tạo/cập nhật bản liên kết SQL theo khóa duy nhất; client không gửi giá làm nguồn tin cậy. Khi tạo/sửa lịch, backend đọc lại giá, thời lượng, ưu đãi và trạng thái dịch vụ; báo giá cũ trả 409. Bản ghi lịch giữ snapshot, bao gồm `firebaseServiceId` cho từng item, `firebasePetId` trong phản hồi để chọn lại đúng khi sửa. Bản liên kết SQL không được chỉnh qua API catalog SQL cũ.

Backend ghi khóa `petBookings/{uid}/{petId}/spring_{uuid}` trước khi đọc thú cưng và lưu lịch. Rules hiện có chặn xóa hồ sơ khi khóa tồn tại. Nếu transaction SQL thất bại, backend dọn khóa; nếu hủy/kết thúc lịch thành công thì dọn sau commit. Nếu Firebase mất mạng khi dọn, khóa được giữ để an toàn. Tác vụ định kỳ thử lại, giữ khóa của lịch mở và chỉ xóa reservation mồ côi do backend tạo khi đã quá 10 phút. Không giả định MySQL và RTDB có một transaction chung.

Các máy dùng chung MySQL cần cùng giá trị `PAWPAL_FIREBASE_BOOKING_SCOPE` và các database riêng cần scope riêng. Tác vụ thử sau 60 giây đầu, sau đó mặc định 5 phút/lần. Firebase Admin dùng ETag và If-Match tại `backendLeases/booking/{scope}` để chọn một máy mỗi chu kỳ. Giữ nhánh này riêng cho máy chủ. Không cấp quyền ghi cho app. Nếu máy giữ quyền bị tắt, máy khác có thể tiếp quản sau khi hết hạn. Máy thắng đọc nhánh `petBookings`, lọc khóa thuộc scope và đối chiếu MySQL theo lô tối đa 250 khóa. Khi mất kết nối, giữ khóa để thử lại.

MySQL dùng `ddl-auto=update` bổ sung cột liên kết, không xóa/import lại database. Cần sao lưu trước khi cập nhật database có dữ liệu. Trên máy này đã sao lưu tại `../_pawpal_audit_tmp/firebase-bridge-before.sql`; khóa riêng nằm ngoài workspace và chỉ đường dẫn được lưu trong `.env`.

Lượt kiểm tra toàn bộ tiếp theo bổ sung mở rộng `groomer.phone_number` lên 20 ký tự bằng migration idempotent để nhận định dạng quốc tế giống form mobile. Chuỗi số điện thoại/ảnh trống được chuẩn hóa thành null; không bắt buộc nhập hai trường này khi thêm nhân viên. Có bản sao lưu riêng `../_pawpal_audit_tmp/recheck-all-before.sql` trước lượt sửa.

Trên Windows, dừng backend trước khi đóng gói lại nếu nó chạy trực tiếp từ JAR trong `target/`; file đang mở có thể bị khóa hoặc bị ghi lại không hoàn chỉnh. Lượt nghiệm thu hiện chạy bản sao JAR riêng trong `_pawpal_audit_tmp/` để việc build không đụng tiến trình đang phục vụ.

Kiểm tra cục bộ với Firebase Auth/Database Emulator: đặt project `demo-pawpal`, URL database `http://127.0.0.1:9000`, `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`. Backend chỉ chấp nhận chế độ token không ký của Emulator khi project bắt đầu bằng `demo-`, Auth/Database đều ở loopback; không dùng biến Emulator với project thật. Rules vẫn triển khai theo file frontend.

Tài liệu chính thức: [Admin setup](https://firebase.google.com/docs/admin/setup), [Verify ID tokens](https://firebase.google.com/docs/auth/admin/verify-id-tokens), [Database REST authentication](https://firebase.google.com/docs/database/rest/auth).

## Dữ liệu SQL cũ

Trước lần chạy đầu trên database có dữ liệu, tạo bản sao lưu. Mặc định Hibernate `update` bổ sung các cột/bảng mới: snapshot lịch, thông báo, reset mật khẩu, thành phần gói, thông tin hồ sơ, version và trạng thái danh mục.

`LegacyDataMigration` chạy idempotent sau khi schema sẵn sàng: mở rộng cột password/phone_number cũ trên MySQL để lưu BCrypt và số điện thoại, khởi tạo version còn null, mã lịch, tên thú cưng và snapshot dịch vụ từ giá/tổng/thời lượng cũ. Không quy đổi giá cũ sang VND và không thay tổng đã lưu. Dữ liệu giá cũ từng dùng ký hiệu `$` phải được nhóm rà soát đơn vị trước khi đưa vào báo cáo VND; backend không tự đoán tỷ giá. Các mốc thời gian cũ cũng cần kiểm tra nếu máy chủ trước đây chạy GMT+8.

Email có ràng buộc duy nhất cho đăng nhập bằng email. Database cũ cần xử lý email trùng trước khi nâng cấp.

Các tên `Accepted/Finished` được chuẩn hóa khi đọc và dùng trong nghiệp vụ. Mật khẩu cũ nâng lên BCrypt sau lần đăng nhập đúng. Không ghi đè danh mục bằng dữ liệu demo và không tự tạo tài khoản quản lý chung; dùng tài khoản quản lý hiện hữu hoặc tạo bản ghi quản lý qua quy trình quản trị database.

## Kiểm thử

```powershell
$env:JAVA_TOOL_OPTIONS = '-Dfile.encoding=UTF-8 -Dsun.jnu.encoding=UTF-8'
mvn test
mvn -DskipTests package
```

Test dùng H2 ở MySQL mode riêng biệt, không kết nối MySQL hoặc SMTP thật. Phủ các luồng đăng nhập → quote → đặt lịch, nhiều dịch vụ/snapshot, quyền sở hữu, xung đột gói/khám, giờ làm, thay giá, version, hủy/hoàn thành, doanh thu/CSV và hai thread tranh cùng slot. H2 kiểm tra cơ chế transaction/locking trong bộ test; vẫn cần nghiệm thu MySQL thực tế và app mobile trước khi triển khai.


## MySQL online, backend vẫn chạy trên máy — 12/12/2026

Có hai profile riêng; Firebase Auth/Realtime Database giữ nguyên:

- `docker`: đọc `.env`, dùng MySQL tại 127.0.0.1. Profile và dữ liệu Docker giữ nguyên.
- `online`: đọc cấu hình Firebase chung từ `.env`, sau đó đọc kết nối MySQL từ `.env.mysql-online`. File thứ hai được Git bỏ qua và bắt buộc phải có khi bật profile online, để tránh âm thầm dùng nhầm database.

### Chuẩn bị kết nối

Nhóm đã có database chung ở phần trạng thái bên dưới. Thành viên dùng mục **Cấu hình cho thành viên trong nhóm**, không tạo database hoặc import SQL lại. Các bước khởi tạo sau chỉ dành cho chủ sở hữu khi chuyển sang một database mới.

1. Tạo một MySQL database trên gói Free trong tài khoản cloud của nhóm. Enzonic hiện công bố MySQL 8.4, 3 GB/database, không cần thẻ; database ngủ khi không có kết nối trong 5 phút. Xác nhận vẫn là Free trên console trước khi tạo: https://enzonic.com/cloud/databases . Không chọn PostgreSQL/TiDB/MariaDB thay cho MySQL của dự án.
2. Tại `backend/`, sao chép mẫu:

```powershell
Copy-Item mysql-online.env.example .env.mysql-online
```

3. Điền hostname, port, tên database, username/password được cấp. URL phải là `jdbc:mysql://...`, không dùng nguyên chuỗi `mysql://user:password@...`. Giữ `sslMode=VERIFY_IDENTITY` và `forceConnectionTimeZoneToSession=true` như mẫu: server online có múi giờ mặc định khác Docker nên session JDBC phải dùng `Asia/Ho_Chi_Minh` để đọc/ghi và tổng hợp ngày đúng. Không tắt kiểm tra chứng chỉ để xử lý lỗi TLS. Password để ở `PAWPAL_DB_PASSWORD`, không nhúng vào URL/log/source.
4. Tạo `PAWPAL_FIREBASE_BOOKING_SCOPE` một lần cho database cloud, ví dụ `[guid]::NewGuid().ToString('N')`. Mọi backend dùng chung database cloud phải dùng cùng giá trị. Khi đổi sang một database độc lập khác, tạo scope mới; không đổi scope khi chỉ đổi mật khẩu/hostname của cùng database.
5. Import schema/dữ liệu trước khi khởi động với `validate`. Chỉ import vào database trống đã kiểm tra; không ghi đè database có dữ liệu của nhóm. Bản export SQL chứa dữ liệu riêng và phải được giữ ngoài Git (`backend/.mysql-backups/` hoặc thư mục sao lưu riêng).

### Chuyển qua lại

Dừng tiến trình backend cũ trước để tránh trùng cổng 8080. Các lệnh sau chạy từ `backend/`; chúng chỉ khởi động backend cục bộ, không deploy backend lên cloud:

```powershell
# Dùng MySQL online, không cần Docker để kết nối database
mvn "-Dspring-boot.run.profiles=online" spring-boot:run

# Quay lại dữ liệu MySQL Docker cũ
# Cần Docker Desktop đang chạy
docker compose up -d --wait mysql
mvn "-Dspring-boot.run.profiles=docker" spring-boot:run
```

Với JAR đã build, thay lệnh Maven bằng `java -jar target/appointment_system-0.0.1-SNAPSHOT.jar --spring.profiles.active=online` hoặc `docker`. Không dùng đồng thời cả hai profile. Dữ liệu cloud phát sinh sau khi chuyển không tự xuất hiện trong Docker cũ; phải sao lưu và chuyển lại có kiểm soát nếu muốn quay về local. Khi dùng chung Firebase, tránh chạy đồng thời backend Docker cũ và backend cloud cho các bản ghi lịch đã sao chép, vì các bản ghi cũ vẫn có chỉ mục bảo vệ Firebase tương ứng.

Đổi nhà cung cấp hoặc mật khẩu chỉ cần sửa `.env.mysql-online` rồi khởi động lại backend. Chuyển profile không tự đồng bộ dữ liệu giữa Docker và cloud; đây là hai database độc lập. Nhóm vẫn dùng Firebase Auth/Realtime Database hiện tại.

### Cấu hình cho thành viên trong nhóm

Sau khi chủ sở hữu nhập và kiểm tra dữ liệu cloud thành công, thành viên nhận file `.env.mysql-online` qua kênh riêng. Mọi máy dùng cùng database và cùng `PAWPAL_FIREBASE_BOOKING_SCOPE`; không tạo lại scope trên từng máy. Không đưa file này, chuỗi kết nối có mật khẩu hoặc bản export SQL lên Git.

Mỗi máy vẫn cần JDK 17/Maven và cấu hình Firebase Admin hợp lệ trong `backend/.env`. Đường dẫn `PAWPAL_FIREBASE_CREDENTIALS_FILE` phải trỏ tới file riêng trên máy đó, không sao chép nguyên đường dẫn máy khác. Không cần cài/chạy Docker khi dùng profile `online`. Chạy lệnh Maven trong phần trên từ `backend/`; backend phục vụ ở máy thành viên, dữ liệu SQL nằm trên server chung. Máy chủ sở hữu không cần luôn bật để giữ database hoạt động; mỗi thành viên vẫn bật backend riêng khi thử ứng dụng.

Launcher ở thư mục gốc đã hỗ trợ `-Database online` (mặc định) và `-Database docker`. Lệnh sau chạy từ thư mục gốc có `PawPal-develop/` và `backend/`:

```powershell
# Kiểm tra cấu hình; không khởi động dịch vụ
.\Start-PawPal.ps1 -Database online -CheckOnly -FirebaseCredentialsFile 'C:\Firebase\admin.json'

# Cài dependency/build, chạy backend local + Metro + Android
.\Start-PawPal.ps1 -Database online -FirebaseCredentialsFile 'C:\Firebase\admin.json' -Android

# Những lần sau, giữ file cấu hình và bỏ qua npm ci
.\Start-PawPal.ps1 -Database online -SkipInstall -Android
```

Launcher chỉ tạo scope/mật khẩu local ở chế độ Docker. Với online, nó dùng nguyên scope của file được cấp và dừng rõ ràng nếu thiếu cấu hình; không âm thầm chuyển sang database local. `Stop-PawPal.ps1` chỉ dừng tiến trình local được launcher ghi nhận, không dừng/xóa database online.

File cần cấp riêng cho thành viên là `backend/.env.mysql-online`; file `.env.mysql-connection` chỉ phục vụ nhập cấu hình ban đầu trên máy chủ sở hữu. Không đưa khóa Firebase Admin vào hai file này. Đổi MySQL sau này chỉ sửa file kết nối riêng rồi khởi động lại backend, không sửa React Native hoặc Java source.

Với profile online, `PAWPAL_DB_POOL_SIZE` mặc định là 3. `PAWPAL_DB_POOL_TIMEOUT_MS` mặc định là 12000 ms cho bước lấy kết nối từ pool, không phải thời hạn của cả yêu cầu HTTP. Khi không mở được transaction do mất kết nối, API trả 503. Mỗi backend có pool riêng và tổng số kết nối tăng theo số máy đang chạy. Gói Free có thể ngủ khi nhàn rỗi và lần kết nối đầu có thể chậm. Chủ sở hữu có thể xem/sửa dữ liệu trên console Enzonic, tab **Tables** hoặc **SQL editor**; thay đổi sẽ ảnh hưởng database dùng chung.

### Trạng thái thực tế ngày 12/12/2026

Đã tạo dịch vụ Enzonic `pawpal-shared-mysql`, hostname `pawpal-shared-mysql-1nekg4.db.enzonic.com`, port `3306`, database `main`. Đăng nhập thật trả MySQL `8.4.13`; TLS xác thực hostname/chứng chỉ, cipher `TLS_AES_128_GCM_SHA256`.

Đã sao lưu rồi nhập 9 bảng, 97 dòng, gồm 13 lịch, 13 item lịch, 3 nhân viên, 45 thông báo, 11 bản liên kết thú cưng, 6 dịch vụ, 4 thành phần gói và 2 tài khoản; bảng reset mật khẩu trống. SHA-256 từng bảng khớp khi so sánh cùng UTC; 7 khóa ngoại và toàn bộ index khớp. Backup riêng ở `backend/.mysql-backups/`, không nằm trong Git. Dữ liệu/volume Docker cũ được giữ, container MySQL local đã dừng.

Backend khởi động thành công với profile `online`, `ddl-auto=validate`, phục vụ ở `127.0.0.1:8080`. Cột nhận lịch của nhân viên dùng mapping Boolean theo dialect và `ColumnDefault` riêng, tránh lỗi validate do nhúng default vào tên kiểu. Không chuyển luồng thú cưng/dịch vụ từ Firebase sang MySQL.

91 test backend đạt. Kiểm tra MySQL/Firebase cloud thật gồm báo cáo/phân trang/quyền, quote/slots, tranh slot, tạo/sửa/xác nhận/hủy lịch, CSV, đối chiếu timestamp/giá/version SQL và CRUD nhân viên. Sau test có thêm 3 lịch QA đã hủy; dữ liệu gốc của cả 9 bảng vẫn khớp checksum. Docker Desktop đã tắt, backend vẫn chạy online. Profile online giới hạn chờ khóa SQL 5 giây để trả 409 khi bận; độ trễ mạng vẫn có thể khiến API chậm. Xem `VERIFICATION.md` để phân biệt test H2, cloud và UI chưa kiểm tra lại.
