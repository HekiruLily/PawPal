# PawPal — bản đầy đủ cho nhóm

Nhánh `feature/pet-service-management` chứa frontend React Native CLI/TypeScript và backend Spring/MySQL trong cùng repository. Giữ cấu trúc workspace: `PawPal-develop/` là frontend, `backend/` là backend. Chi tiết Firebase và các luồng đã kiểm tra xem [FIREBASE_SETUP.md](PawPal-develop/FIREBASE_SETUP.md); backend xem tài liệu trong `backend/`.

## Tải và chạy trên Windows

```powershell
git clone --branch feature/pet-service-management https://github.com/HekiruLily/PawPal.git
cd PawPal
```

Nên đặt tại đường dẫn ngắn, không dấu như `C:\Projects\PawPal`. Cần Node.js >=22.11, JDK 17, Android Studio với Android SDK; mở giả lập hoặc kết nối điện thoại USB trước khi chạy Android. Lần đầu cần Internet để tải dependency. Chế độ MySQL online không cần Docker.

Frontend đã có cấu hình Firebase công khai của project `pawpal-e40a5`; nhóm dùng chung project này, không tạo lại. Backend cần khóa Firebase Admin JSON được chủ project cấp riêng qua kênh bảo mật, lưu ngoài repository. Không đưa khóa vào Git hoặc app. Nếu chưa được cấp khóa thì chưa chạy được đầy đủ luồng backend.

Nhận file `backend/.env.mysql-online` từ chủ database qua kênh riêng rồi đặt đúng thư mục. File chứa mật khẩu và booking scope dùng chung, được Git bỏ qua. Không lấy mẫu placeholder thay cho file cấu hình thật của nhóm, không tạo database hoặc import SQL lại trên từng máy.

```powershell
powershell -ExecutionPolicy Bypass -File .\Start-PawPal.ps1 -Database online -FirebaseCredentialsFile "C:\Firebase\admin.json" -Android
```

Script dùng profile `online` mặc định: đọc kết nối MySQL chung, cài frontend bằng `npm ci`, build backend, mở backend trên máy và Metro, cài/chạy Android. Firebase Admin được đọc từ đường dẫn riêng và ghi đường dẫn vào `backend/.env`, không sao chép khóa vào repo. Lần sau dùng `-Android -SkipInstall` và không cần nhập lại đường dẫn khóa. Log nằm trong `.pawpal-runtime/`; cổng 8080 và 8081 cần khả dụng.

Kiểm tra điều kiện trước khi chạy bằng `-Database online -CheckOnly -FirebaseCredentialsFile "C:\Firebase\admin.json"`. Dừng backend và Metro bằng `Stop-PawPal.ps1`; database online vẫn hoạt động. Muốn dùng database Docker local độc lập, chọn `-Database docker` và giữ đúng `.env`/volume cũ. Hướng dẫn chạy backend thủ công hoặc đổi kết nối nằm trong [SETUP.md](backend/docs/SETUP.md).

## Dữ liệu và tài khoản

Firebase Auth và Realtime Database dùng chung cho đăng nhập, thú cưng và dịch vụ. Tự đăng ký tài khoản trong app; quyền manager phải do người quản trị project cấp trong Rules/roles, client không tự cấp quyền. Không phát hành mật khẩu tài khoản thử trong repository.

MySQL của nhóm đã chuyển từ Docker sang server Enzonic chung. Backend vẫn chạy trên từng máy, kết nối MySQL bằng TLS có xác thực chứng chỉ và hostname; Hibernate dùng `validate` để không tự thay đổi schema dùng chung. Máy chủ sở hữu không cần luôn bật để giữ database hoạt động. Các thành viên thấy cùng lịch/nhân viên/dữ liệu SQL khi dùng cùng file cấu hình; mọi thao tác ghi đều tác động dữ liệu nhóm.

`PAWPAL_FIREBASE_BOOKING_SCOPE` đi kèm file `.env.mysql-online` phải giống nhau trên mọi backend cùng database. Launcher không tạo lại scope ở chế độ online. Docker cũ là bản dữ liệu độc lập, không tự đồng bộ các thay đổi cloud về máy.

Không đưa `.env`, khóa Admin, dữ liệu database, build cache hoặc `node_modules` lên Git. Frontend đã cấu hình Cloudinary unsigned upload dùng chung. Chỉ chọn ảnh được phép chia sẻ vì ứng dụng lưu đường dẫn ảnh công khai. Cấu hình Firebase hiện tại trỏ cloud thật; thao tác app sẽ ảnh hưởng dữ liệu của project nhóm.

## Kiểm tra

```powershell
cd PawPal-develop
npm ci
npx tsc --noEmit
npm test -- --runInBand
cd ../backend
.\mvnw.cmd verify
```

Ngày 15/12/2026, backend có 112 bài kiểm tra đạt, frontend có 65, Rules Emulator có 13 và Auth Emulator có 9 tình huống đạt. Rules đã triển khai lên Firebase thật. Đã kiểm tra các luồng khách hàng/quản lý trên APK debug Pixel 7 với MySQL online và Firebase thật, xem phạm vi và giới hạn trong VERIFICATION.md. Đã nhập và đối chiếu đủ 9 bảng/97 dòng của bản Docker ban đầu, 7 khóa ngoại và toàn bộ index. Chưa thử tải mới/cài toàn bộ trên máy thành viên khác. Hướng dẫn hiện tại dành cho Windows/Android, build iOS cần macOS. Cập nhật cả backend và frontend để dùng tham số sửa lịch và API availability gộp báo giá/giờ trống. Giai đoạn 4 giữ nguyên 52 đường dẫn và phương thức HTTP. Xem [kết quả kiểm thử](backend/docs/VERIFICATION.md) để phân biệt kiểm tra tự động, API thật và thao tác trên Android.

Hai bổ sung updatedAt và thành phần gói đã được kiểm tra trên Firebase cloud + MySQL Docker thật ngày 11/12/2026; xem mục 13 trong PawPal-develop/FIREBASE_SETUP.md.

Kết quả kiểm thử backend/MySQL online và các bài đo Docker trước đây nằm trong [VERIFICATION.md](backend/docs/VERIFICATION.md). Không dùng số hiệu năng Docker để suy ra tốc độ cloud; độ trễ mạng tới MySQL online ảnh hưởng thời gian mỗi API.
