# Quỹ đội cầu lông

Web theo dõi đóng quỹ hằng tháng. Ai có link cũng xem được; chỉ thủ quỹ có mật khẩu admin mới sửa được.

**Link:** https://trinhtunganh.github.io/quy-cau-long/

## Cài máy chủ một lần (Google, miễn phí)

1. Tạo một Google Sheet mới, mở **Extensions → Apps Script**, dán toàn bộ `Code.gs`, lưu.
2. **Project Settings (bánh răng) → Script Properties**: thêm `ADMIN_PASSWORD`, tối thiểu 8 ký tự.
3. Chọn hàm `caiDat`, bấm **Run**, cho phép script truy cập đúng bảng tính này.
4. **Deploy → New deployment → Web app**: Execute as **Me**, Who has access **Anyone**. Chép địa chỉ `/exec` vào `config.js`.

## Vận hành

- **Đổi mật khẩu:** sửa `ADMIN_PASSWORD` trong Script Properties. Mọi phiên đăng nhập cũ hết hiệu lực. Không ghi mật khẩu vào repo này.
- **Sửa `Code.gs`:** dán bản mới vào Apps Script rồi **Deploy → Manage deployments → Edit → New version** để giữ nguyên địa chỉ.
- Không sửa tay các trang dữ liệu trong Sheet.

## Cấu trúc

| File | Vai trò |
| --- | --- |
| `index.html` | Toàn bộ giao diện |
| `config.js` | Địa chỉ máy chủ |
| `Code.gs` | Máy chủ Google Apps Script |
