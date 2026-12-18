# PawPal · Đặt lịch chăm sóc thú cưng

Nhánh [feature/pet-service-management](https://github.com/HekiruLily/PawPal/tree/feature/pet-service-management) chứa app React Native CLI viết bằng TypeScript và backend Spring Boot. Hướng dẫn này dành cho nhóm chạy bản Android debug trên Windows.

**Mỗi thành viên chạy backend và Metro trên máy mình.** Cả nhóm dùng chung MySQL online, Firebase và Cloudinary. Máy của chủ database có thể tắt. Khi dùng cấu hình online, bạn không cần Docker, MySQL local hay bản sao SQL.

| Thành phần | Vai trò |
|---|---|
| `PawPal-develop/` | Mã nguồn app, cấu hình Firebase công khai, giao diện khách hàng và quản lý |
| `backend/` | Xác thực token, phân quyền, báo giá, xếp lịch và báo cáo |
| Firebase Auth và Realtime Database | Đăng nhập trên app, hồ sơ, quyền, thú cưng và dịch vụ |
| MySQL online | Nhân viên, lịch hẹn, thông báo và dữ liệu tại thời điểm đặt |
| Cloudinary | Lưu ảnh thú cưng, dịch vụ và nhân viên |

## 1. Chuẩn bị máy

Cài Git, Node.js từ 22.11.0, JDK 17 và Android Studio. Đặt `JAVA_HOME` trỏ tới JDK 17. Backend có Maven Wrapper, có thể dùng Maven 3.9 nếu đã cài.

Trong Android Studio, mở **SDK Manager** và cài Android SDK Platform 37, Build-Tools 37.0.0, Platform-Tools, Android Emulator và NDK 27.1.12297006 theo [cấu hình Gradle](PawPal-develop/android/build.gradle). Đặt `ANDROID_HOME` trỏ tới thư mục SDK và thêm `%ANDROID_HOME%\platform-tools` vào `Path`. Mở lại PowerShell sau khi thay đổi biến môi trường.

Tạo và bật một máy ảo trong **Device Manager**, hoặc kết nối một điện thoại Android đã bật USB debugging. Chờ thiết bị vào màn hình chính. Kiểm tra trong PowerShell.

```powershell
git --version
node --version
npm.cmd --version
java -version
adb devices
```

Cần có một thiết bị ở trạng thái `device`. Nếu thấy `unauthorized`, mở khóa điện thoại và chấp nhận kết nối USB.

## 2. Tải đúng nhánh

Chạy từ thư mục cha có đường dẫn ngắn, ví dụ `C:\Projects`. Nếu đã có bản sao dự án, xem mục 6.

```powershell
git clone --branch feature/pet-service-management --single-branch https://github.com/HekiruLily/PawPal.git
Set-Location PawPal
```

Các lệnh tiếp theo chạy từ thư mục chứa `Start-PawPal.ps1`. Chỉ vào `PawPal-develop` khi cần chạy lệnh frontend riêng.

## 3. Nhận cấu hình riêng

Liên hệ người phụ trách dự án qua kênh riêng để nhận hai mục sau.

| Cần có | Đặt ở đâu |
|---|---|
| Cấu hình MySQL của nhóm | Lưu thành `backend\.env.mysql-online`, cùng cấp với `pom.xml`. Kiểm tra Windows không thêm đuôi `.txt`. |
| File JSON cho Firebase Admin của project `pawpal-e40a5` | Lưu ngoài thư mục Git, ví dụ `C:\Firebase\pawpal-admin.json`. Nên dùng thông tin xác thực riêng cho từng thành viên. |

Giữ nguyên `PAWPAL_FIREBASE_BOOKING_SCOPE` của nhóm và `PAWPAL_DDL_AUTO=validate`. File [mysql-online.env.example](backend/mysql-online.env.example) chỉ mô tả các trường cần điền. Không đưa mật khẩu, khóa JSON hoặc bản sao database vào Git, app hay ảnh chụp màn hình.

App đã có cấu hình công khai. Thành viên mới không cần tạo lại Firebase, triển khai lại Rules hoặc nhập dữ liệu mẫu. Script sẽ tạo `backend\.env` nếu thiếu và lưu **đường dẫn** đến file JSON khi khởi động.

## 4. Chạy lần đầu

Thay đường dẫn ở dòng đầu bằng vị trí file thật trên máy. Chạy cả ba dòng trong cùng cửa sổ PowerShell.

```powershell
$firebase = 'C:\Firebase\pawpal-admin.json'
.\Start-PawPal.ps1 -Database online -FirebaseCredentialsFile $firebase -CheckOnly
.\Start-PawPal.ps1 -Database online -FirebaseCredentialsFile $firebase -Android
```

`-CheckOnly` kiểm tra một số điều kiện cục bộ và định dạng cấu hình. Bước này chưa kết nối MySQL, xác thực quyền Firebase hay build Android. Lệnh cuối cài thư viện bằng `npm ci`, đóng gói backend, mở Spring Boot và Metro, chuyển tiếp cổng qua ADB rồi cài app. Lần đầu cần Internet để tải thư viện và Gradle.

Nếu PowerShell chặn script đã tải, hãy đọc nội dung và kiểm tra nguồn trước. Với file đã xác minh bị Windows đánh dấu tải từ Internet, có thể dùng `Unblock-File -LiteralPath .\Start-PawPal.ps1` và làm tương tự cho `Stop-PawPal.ps1`. Tuân theo chính sách PowerShell của máy.

## 5. Xác nhận app hoạt động

```powershell
Get-Content .\.pawpal-runtime\backend.log -Tail 20
Get-Content .\.pawpal-runtime\metro.log -Tail 10
adb reverse --list
```

1. Tìm `Started AppointmentSystemApplication` trong log backend. Hai cổng chuyển tiếp là `8080` cho API và `8081` cho Metro.
2. Đăng ký hoặc đăng nhập trên app. Quyền quản lý do quản trị viên cấp tại `roles/{uid}` với giá trị chuỗi `manager`. Tài khoản mới mặc định là khách hàng.
3. Mở **Dịch vụ**, **Thú cưng** rồi **Lịch hẹn**. Nếu có hồ sơ thử, chọn dịch vụ và ngày để kiểm tra báo giá, giờ trống. Dừng ở bước xác nhận nếu chỉ thử kết nối.

**Dữ liệu dùng chung.** Thay đổi giá, nhân viên hay gửi lịch sẽ ảnh hưởng tới các thành viên khác. Dùng hồ sơ thử riêng và hủy lịch thử sau khi kiểm tra.

## 6. Chạy lại, cập nhật và dừng

| Việc cần làm | Lệnh tại thư mục gốc |
|---|---|
| Chạy lại khi thư viện chưa đổi | `.\Start-PawPal.ps1 -Database online -SkipInstall -Android` |
| Chỉ mở backend và Metro | `.\Start-PawPal.ps1 -Database online -SkipInstall` |
| Dừng hai tiến trình do script mở | `.\Stop-PawPal.ps1` |

Khi cập nhật, lưu các thay đổi cá nhân trước. Chạy lệnh dưới đây nếu đã ở đúng nhánh và thư mục làm việc sạch.

```powershell
.\Stop-PawPal.ps1
git status -sb
git pull --ff-only origin feature/pet-service-management
.\Start-PawPal.ps1 -Database online -Android
```

Việc dừng script không tắt MySQL online. Sau khi nâng cấp bảo mật, hãy đăng nhập lại nếu phiên SQL cũ hết hiệu lực.

## 7. Xử lý lỗi thường gặp

| Hiện tượng | Cách kiểm tra |
|---|---|
| Thiếu `.env.mysql-online` hoặc sai project | Kiểm tra tên file, đường dẫn JSON và chạy lại `-CheckOnly`. |
| Cổng 8080 hoặc 8081 đang bận | Chạy script dừng. Nếu vẫn bận, xác định ứng dụng đang chiếm cổng bằng `Get-NetTCPConnection -LocalPort 8080,8081 -State Listen`. |
| App mở nhưng không lấy được lịch | Kiểm tra `backend.log`, `backend-error.log` và `adb reverse --list`. Sau khi khởi động lại máy ảo, chạy `adb reverse tcp:8080 tcp:8080` và `adb reverse tcp:8081 tcp:8081`. |
| Lỗi Metro hoặc cài Android giữa chừng | Xem `.pawpal-runtime\metro-error.log` và `adb devices`. Nếu backend và Metro đang chạy, xem [chạy riêng Android](PawPal-develop/README.md). |
| MySQL báo sai chứng chỉ hoặc thiếu bảng | Đối chiếu cấu hình với người phụ trách. Giữ kiểm tra TLS và `validate`. Không tự đổi schema chung. |
| API trả 401, 403 hoặc 429 | Lần lượt kiểm tra đăng nhập, quyền tài khoản hoặc chờ theo `Retry-After` khi vượt giới hạn. |

## Tài liệu theo công việc

- [Chạy backend riêng, Docker tùy chọn và cấu hình máy chủ](backend/docs/SETUP.md)
- [Frontend Android và kiểm thử giao diện](PawPal-develop/README.md)
- [Firebase, Rules và Emulator](PawPal-develop/FIREBASE_SETUP.md)
- [Các API và phân quyền](backend/docs/API.md)
- [Kết quả kiểm thử và giới hạn từng lần đo](backend/docs/VERIFICATION.md)
