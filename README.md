# Face ID Local — GitHub Pages

Ứng dụng web tĩnh để đăng ký và nhận diện khuôn mặt ngay trong trình duyệt. Không cần backend hoặc tài khoản dịch vụ. Tên và vector khuôn mặt được lưu trong IndexedDB trên trình duyệt/thiết bị đang dùng.

## Đưa lên GitHub Pages
1. Tạo repository mới trên GitHub (ví dụ `face-id-local`).
2. Upload `index.html`, `style.css`, `app.js` vào thư mục gốc repository.
3. Vào **Settings → Pages**.
4. Ở **Build and deployment**, chọn **Deploy from a branch**.
5. Chọn branch `main`, folder `/ (root)`, bấm **Save**.
6. Đợi GitHub Pages triển khai, sau đó mở URL được hiển thị trong trang Pages.

## Sử dụng
1. Mở URL HTTPS bằng Chrome/Edge.
2. Chờ mô hình tải xong (cần Internet ở lần tải trang).
3. Bấm **Bật camera** và cho phép quyền camera.
4. Nhập tên, chọn góc khuôn mặt, xác nhận người đó đã đồng ý.
5. Hướng dẫn người đó nhìn theo góc được chọn rồi bấm **Chụp & lưu**. Lặp lại với các góc khác.
6. Khi camera bật, hệ thống tự đối chiếu khuôn mặt trong thời gian thực.
7. Khi nhiều người cùng xuất hiện, từng khuôn mặt được đánh khung riêng; tab **Chưa có dữ liệu** liệt kê người chưa khớp và tab **Đã nhận diện** liệt kê tên những người khớp.
8. Dùng **Xuất bản sao lưu** để lưu file JSON an toàn.

## Dữ liệu và quyền riêng tư
- Lưu tại IndexedDB của trình duyệt; dữ liệu không tự đồng bộ giữa trình duyệt, máy tính hoặc hồ sơ trình duyệt khác.
- Không lưu ảnh gốc; lưu vector đặc trưng sinh trắc học cùng tên và nhãn góc.
- Mô hình JavaScript được tải từ jsDelivr và trọng số mô hình từ jsDelivr (cần Internet). Hình ảnh camera và vector được xử lý cục bộ sau khi tải mô hình.
- Dữ liệu khuôn mặt là dữ liệu sinh trắc học nhạy cảm. Chỉ đăng ký khi có sự đồng ý rõ ràng; bảo vệ máy tính và bản sao lưu.
- Không dùng để giám sát bí mật, phân loại nhạy cảm, hoặc làm căn cứ duy nhất cho quyết định ảnh hưởng đến quyền/lợi ích của ai đó.

## Giới hạn của bản MVP
- Các nhãn chính diện/trái/phải/lên/xuống do người vận hành chọn; ứng dụng chưa tự kiểm tra hướng đầu có đúng nhãn hay không.
- Ngưỡng so khớp mặc định `DISTANCE_THRESHOLD = 0.50` là giá trị khởi đầu, cần hiệu chỉnh bằng dữ liệu thử nghiệm có sự đồng ý. Tăng ngưỡng làm dễ nhận nhầm hơn; giảm ngưỡng làm tăng khả năng bỏ sót.
- Không có liveness/anti-spoofing; ảnh hoặc video có thể đánh lừa hệ thống.
- Ánh sáng, độ phân giải, kính, khẩu trang, thay đổi ngoại hình và góc chụp ảnh hưởng kết quả.
- Chỉ coi kết quả là gợi ý. Không dùng làm xác minh danh tính pháp lý, kiểm soát truy cập hoặc quyết định quan trọng.
- Nếu thư viện/model CDN thay đổi hoặc bị chặn, ứng dụng có thể không tải được. Để ổn định hơn, có thể tải thư viện và model về repository, nhưng cần lưu ý giới hạn dung lượng GitHub.

## Công nghệ
- face-api.js: phát hiện khuôn mặt, landmark và face descriptor.
- IndexedDB: lưu hồ sơ cục bộ.
- GitHub Pages: hosting static HTTPS.
