# Quỹ đội cầu lông

Web theo dõi đóng quỹ hằng tháng. Ai có link cũng xem được; chỉ thủ quỹ có mật khẩu admin mới sửa được.

**Link:** https://trinhtunganh.github.io/quy-cau-long/

## Cài đặt một lần

1. **GitHub Pages:** Settings → Pages → Branch `main`, thư mục `/ (root)` → Save.
2. **Máy chủ Azure:** bấm nút dưới, tạo Resource group mới, đặt `adminPassword`, bấm Create.

[![Deploy to Azure](https://aka.ms/deploytoazurebutton)](https://portal.azure.com/#create/Microsoft.Template/uri/https%3A%2F%2Fraw.githubusercontent.com%2Ftrinhtunganh%2Fquy-cau-long%2Fmain%2Fazure%2Fazuredeploy.json)

Nếu tên `quycaulong-tunganh` đã có người dùng, đổi `appName` rồi sửa địa chỉ trong `config.js`.

## Vận hành

- **Đổi mật khẩu:** Function App → Settings → Environment variables → `ADMIN_PASSWORD`. Đổi xong, mọi phiên đăng nhập cũ hết hiệu lực. Không ghi mật khẩu vào repo này.
- **Sửa máy chủ:** sửa trong `azure/`, chạy `./build.sh`, push, rồi Restart Function App.
- Sai mật khẩu 8 lần trong 10 phút thì địa chỉ đó bị chặn tạm.

## Cấu trúc

| File | Vai trò |
| --- | --- |
| `index.html` | Toàn bộ giao diện |
| `config.js` | Địa chỉ máy chủ |
| `azure/` | Azure Functions + Table Storage, không dùng thư viện ngoài |
