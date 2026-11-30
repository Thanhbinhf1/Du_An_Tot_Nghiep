# Hướng Dẫn Đưa VSC_BAPD Lên Domain & Hosting Chính Thức (Production)

## 1. Cấu trúc triển khai khuyến nghị
- **Khuyến nghị tốt nhất**: 1 VPS Ubuntu (DigitalOcean / Vultr / Vietnix / AZDIGI...) + Nginx + SSL miễn phí (Certbot Let's Encrypt) + PM2 + MongoDB Atlas (có Replica Set hỗ trợ Transaction).
  - Lý do nên dùng VPS thay vì Free Container: thư mục `backend/uploads/` chứa ảnh sản phẩm và Lookbook sẽ được giữ cố định trên ổ đĩa (không bị xóa khi restart container). Nếu dùng Render/Railway, hãy gắn **Persistent Disk** vào `/uploads` hoặc chuyển lưu ảnh lên Cloudinary/S3.

## 2. Cấu hình Biến môi trường
1. Copy `backend/.env.production.example` thành `backend/.env` và điền đầy đủ:
   - `NODE_ENV=production`
   - `DATABASE` (MongoDB Atlas URI)
   - `JWT_SECRET` (tối thiểu 32 ký tự ngẫu nhiên — hệ thống sẽ tự chặn khởi động nếu để yếu)
   - `CLIENT_URL` & `CORS_ORIGINS` (đúng domain HTTPS của Frontend, ví dụ `https://shopcuaban.com`)
   - `SEPAY_API_TOKEN`, `SEPAY_WEBHOOK_SECRET`, `SEPAY_BANK_CODE`, `SEPAY_ACCOUNT_NUMBER`, `SEPAY_ACCOUNT_NAME`
   - `GOOGLE_CLIENT_ID`, `SMTP_*`
2. Copy `frontend/.env.production.example` thành `frontend/.env.production` và điền:
   - `NEXT_PUBLIC_API_URL=https://api.shopcuaban.com/api`

## 3. Build & Khởi chạy (PM2)
```bash
# Backend
cd backend
npm ci
npm run build
pm2 start dist/server.js --name vsc-backend

# Frontend
cd ../frontend
npm ci
npm run build
pm2 start npm --name vsc-frontend -- start
pm2 save
```

## 4. Kiểm tra Health Check sau khi chạy
- Truy cập `https://api.shopcuaban.com/api/health`
- Kết quả chuẩn trả về HTTP `200`:
  ```json
  { "status": "success", "data": { "ok": true, "database": "connected" } }
  ```

## 5. Cấu hình dịch vụ bên thứ 3
1. **SePay (Chuyển khoản VietQR tự động 24/7)**:
   - Vào `my.sepay.vn` → **Webhooks** → Thêm Webhook:
     - URL: `https://api.shopcuaban.com/api/payments/sepay/webhook`
     - Kiểu xác thực: `API Key` trùng với `SEPAY_WEBHOOK_SECRET` trong `backend/.env`.
2. **Google OAuth**:
   - Vào Google Cloud Console → Credentials → OAuth 2.0 Client ID → Thêm `https://shopcuaban.com` vào **Authorized JavaScript origins**.
3. **Bản quyền sản phẩm khi bán thương mại thật**:
   - Thay thế hình ảnh/mô tả sản phẩm mẫu bằng hình ảnh thuộc quyền sở hữu cửa hàng của bạn trong `/admin/products` và `/admin/outfits`.

