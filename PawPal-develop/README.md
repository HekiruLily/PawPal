# PawPal · Ứng dụng Android

Ứng dụng dùng React Native CLI và TypeScript. Lần đầu cài cả dự án trên Windows, làm theo [hướng dẫn chung](../README.md). Các lệnh bên dưới chỉ dùng khi muốn chạy riêng app hoặc cài lại app sau khi backend đã khởi động.

## Cài app khi backend và Metro đang chạy

Mở PowerShell tại `PawPal-develop`. Bật một máy ảo hoặc kết nối một điện thoại đã cho phép USB debugging.

```powershell
adb devices
adb reverse tcp:8080 tcp:8080
adb reverse tcp:8081 tcp:8081
npm.cmd run android -- --no-packager
```

Hai lệnh `adb reverse` cần chạy lại khi thiết bị vừa kết nối lại. Cổng 8080 phục vụ API, cổng 8081 phục vụ Metro. Nếu dùng script `Start-PawPal.ps1 -Android`, script đã làm các bước này.

## Khi chỉ có backend đang chạy

Từ `PawPal-develop`, mở một cửa sổ PowerShell riêng để cài thư viện và chạy Metro. Bỏ qua `npm.cmd ci` nếu đã cài đúng phiên bản theo `package-lock.json`.

```powershell
npm.cmd ci
npm.cmd start -- --host 127.0.0.1 --max-workers 1
```

Giữ cửa sổ này mở và chạy các lệnh cài app ở mục trên trong cửa sổ khác. Nhấn Ctrl+C để dừng Metro nếu đã mở thủ công.

## Kiểm tra trước khi gửi code

```powershell
npx.cmd tsc --noEmit
npm.cmd run lint
npm.cmd test -- --runInBand
```

- Đăng nhập bằng tài khoản Firebase của bạn. Mở **Thú cưng** và **Dịch vụ** để kiểm tra dữ liệu của app. Mở **Lịch hẹn** để kiểm tra thêm kết nối backend.
- Xem [Firebase và kiểm thử Rules](FIREBASE_SETUP.md) khi thay đổi dữ liệu hoặc phân quyền. Dùng Firebase Emulator khi thử Rules cục bộ.
- Cấu hình Firebase Admin và MySQL chỉ thuộc backend. Giữ khóa riêng, mật khẩu và Cloudinary API Secret ngoài thư mục app.
- Các lệnh trên dành cho Android. Dự án iOS nằm tại `ios/` và cần macOS cùng Xcode để build.
