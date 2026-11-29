# VISUAL REFERENCE ANALYSIS (Từ 12 ảnh tham khảo UNIQLO)

Tài liệu phân tích trực tiếp các thông số thị giác (layout, container, tỷ lệ cột, khoảng cách, typography, màu sắc, trạng thái tương tác) từ 12 ảnh tham khảo do người dùng cung cấp làm chuẩn triển khai cho giao diện Customer của **VSC_BAPD**.

---

## 1. Bảng phân tích từng ảnh tham khảo

| Ảnh | Trang / Trạng thái | Container Width | Header Height | Số cột & Khoảng cách | Tỷ lệ ảnh | Typography & Căn lề | Nút & Tương tác |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Ảnh 1** | Danh mục (`ÁO KHOÁC Nam`) | `~1280px–1360px` (margin ngang đều ~8%) | `60px`, nền trắng | Subcategory: 1 hàng 6 ô vuông (`140px`, gap `12px`). Product grid: **4 cột**, **KHÔNG có sidebar trái**, gap `2px–4px` | Subcategory `1:1`, Product `3:4` | Title H1 `28–32px` regular/medium căn trái; label danh mục `12px` căn trái/giữa; result count `13px` căn trái | Active subcategory có viền đen `1px solid #111`. Toolbar trên grid: `Sắp xếp theo` + `Bộ lọc` bên phải |
| **Ảnh 2** | Homepage — `Sản Phẩm Được Quan Tâm` | `~1280px–1360px` | — | **4 cột** liền mạch (`gap: 2px`), mũi tên `>` nổi bên phải | `3:4` đồng nhất | Heading `24–28px` regular `#111`; meta `12px` `#666` (`Nữ, XS-XXL`) | Chấm màu tròn `16px` bên trái, icon tim outline `20px` bên phải ngay dưới ảnh |
| **Ảnh 3** | So sánh / Card sản phẩm giảm giá | `~1280px` | `60px` | Lưới card phẳng không viền, không shadow | `3:4` | Tên SP `14px` regular `#111`; giá sale `18px` bold `#D60000`; giá gốc `13px` gạch ngang `#111`; text ưu đãi `12px` `#D60000` | Không có badge đỏ lớn đè lên ảnh; toàn bộ thông tin giảm giá đặt gọn dưới tên SP |
| **Ảnh 4** | Product Detail (phần dưới — Reviews + Sticky Info) | `~1280px–1360px` | `60px` | **2 cột: Trái 60% / Phải 40%**, gap `48px` | — | Tiêu đề SP `22–24px` medium; đánh giá sao `★★★★★ 4.9 (65)` | Right panel sticky: Size ô vuông `44px`, quantity pill `#F4F4F4`, nút **`THÊM VÀO GIỎ HÀNG`** màu đen dạng pill `border-radius: 999px`, nút `THÊM VÀO MỤC YÊU THÍCH` outline pill |
| **Ảnh 5** | Product Detail (phần trên — Gallery 2 cột + Sticky Info) | `~1280px–1360px` | `60px` | Trái 60%: **Gallery 2 cột** (`gap: 2px`), không dùng thumbnail nhỏ. Phải 40%: Info sticky | `3:4` cao, đồng nhất | `Màu sắc: ...` `12–13px` `#666`; `Kích cỡ: ...` `12–13px`; link `Kích cỡ` màu xanh `#0066CC` | Chấm màu tròn `34px` có vòng viền đen mỏng ngoài khi chọn; ô size vuông sắc nét (`border-radius: 0`), active nền đen chữ trắng |
| **Ảnh 6** | Homepage — Collection Banner khuyến mãi | Full-width `100%` | `60px` **trong suốt** đè lên banner | Full-bleed banner + 2-col split banner bên dưới | `16:7` / `~600px` | Chữ trắng trực tiếp trên ảnh, giá sale đỏ `#D60000` + giá gốc gạch ngang trắng | Header trong suốt với chữ/icon trắng + thanh search pill trắng |
| **Ảnh 7** | Homepage — Lưới sản phẩm 4 cột | `~1280px–1360px` | `60px` | **4 cột** sát nhau (`gap: 2px`), nền ảnh studio `#F5F5F5` | `3:4` | Tên SP `14px` `#111`; giá `18px` bold (`#D60000` nếu sale, `#111` nếu thường) | Nhãn nhỏ trắng `"Hàng bán chạy"` góc dưới-trái ảnh (nếu có); chấm màu tròn + tim ngay dưới ảnh |
| **Ảnh 8** | Homepage — `Tìm theo danh mục` | `~1280px–1360px` | — | **6 cột** cân đối, gap `28px 20px` | `1:1` (`~96px`) ảnh sản phẩm nền sạch, không khung xám nặng | Heading `24px` regular; tên danh mục **IN HOA `11.5px`**, tracking `0.03em`, căn giữa | Nút pill lớn căn giữa bên dưới: **`XEM TẤT CẢ DANH MỤC SẢN PHẨM`** (`min-width: 340px`, `height: 48px`, viền `#111`, `border-radius: 999px`) |
| **Ảnh 9** | Homepage — Hero Banner chính | Full-width `100%` | `60px` **trong suốt** | Full-bleed `~75vh–82vh` | Full-bleed `object-fit: cover` | Pill đen nhỏ `TRENDING`, H1 `36–44px` regular/medium trắng, mô tả `15px` trắng | Text nằm gọn góc dưới-trái, tương phản cao nhờ gradient mờ dưới đáy |
| **Ảnh 10** | Search Overlay (full-screen) | Full-width `100%`, nội dung `~1120px` | `60px` nền trắng | Thanh search pill rộng `~720px` căn giữa + **lưới danh mục 6 cột** bên dưới | `1:1` (`~88px`) | Tab `NỮ / NAM / TRẺ EM / EM BÉ` IN HOA `13px`, tab đang chọn gạch chân đen `2px` | Nút `✕` đóng ở góc trên-phải; nhấn `ESC` hoặc click ngoài để đóng |
| **Ảnh 11** | Navbar trong suốt khi cuộn qua nội dung sáng | Full-width `100%` | `60px` sticky | 1 hàng: Logo + Nav trái + Search pill giữa-phải + 4 icon phải | — | Chữ menu trắng `13px` IN HOA trên lớp scrim tối mờ nhẹ ở đỉnh trang | Badge giỏ hàng hình tròn đen `#111` chữ trắng góc trên-phải icon túi |
| **Ảnh 12** | Navbar khi rê chuột / mở Mega Menu | Full-width `100%` | `60px` nền **trắng đặc `#FFFFFF`** | Mega Menu / Search Overlay nền trắng mở rộng ngay dưới navbar, lưới 6 cột danh mục ảnh | `1:1` (`~88px`) | Chữ chuyển đen `#111`, tab đang chọn gạch chân đen `2px`, label danh mục IN HOA `11.5px` | Rê chuột vào navbar/danh mục chuyển nền trắng mượt `200ms`, rê ra đóng menu |

---

## 2. Danh sách điểm sai khác cần sửa ngay trên giao diện hiện tại

1. **Header & Search Overlay:**
   - Bỏ chữ `"Cửa hàng"` thừa và bỏ mũi tên `v` cạnh `Nữ`, `Nam` trên desktop; viết **IN HOA** gọn gàng `NỮ`, `NAM`, `TRẺ EM`, `EM BÉ` đúng tỷ lệ ảnh 1, 9, 10, 11, 12.
   - Nâng cấp Search thành **Full-width White Search Overlay** (giống Ảnh 10 & 12): có thanh tìm kiếm rộng `720px` căn giữa, gợi ý kết quả tìm kiếm thật từ `/api/products`, và lưới 6 cột danh mục bằng ảnh ngay bên dưới khi chưa gõ từ khóa, kèm nút `✕` góc phải và phím `ESC`.
2. **Homepage:**
   - Hero Banner full-bleed cao thoáng (`~76vh`), tiêu đề sạch sẽ hơn, không bọc khung thừa.
   - Mục `Tìm theo danh mục`: bỏ nền xám dày bao quanh từng ô danh mục, chữ danh mục **IN HOA `11.5px`** căn giữa, thêm nút pill lớn căn giữa **`XEM TẤT CẢ DANH MỤC SẢN PHẨM`** (giống Ảnh 8).
   - Product Rail / Grid: ảnh liền mạch sắc nét (`border-radius: 0`, `gap: 4px` trên desktop), bỏ khung card/shadow.
3. **Product Card:**
   - Bỏ badge đỏ bo tròn `-20%` đè lên góc trên ảnh (giống Ảnh 3, 7, 11 — để ảnh sản phẩm 100% sạch sẽ!).
   - Thu gọn typography về đúng chuẩn thanh lịch: tên sản phẩm `14px` regular/medium `#111`, giá bán `18px` bold (`#D60000` khi giảm giá + giá gốc gạch ngang `13px` + dòng đỏ `12px` `"Ưu đãi có giới hạn"`).
   - Giữ đúng thứ tự bắt buộc: Ảnh (`3:4`) → Chấm màu tròn + Icon Wishlist tim → Nhóm & Size (`12px` `#666`) → Tên sản phẩm (`14px`) → Giá hiện tại & Giá gốc gạch ngang → Nhãn ưu đãi.
4. **Trang Danh mục (`/categories/[slug]`):**
   - **BỎ sidebar bộ lọc bên trái** (giống Ảnh 1 `ÁO KHOÁC Nam` — không làm hẹp lưới sản phẩm!).
   - Subcategory hiển thị 1 hàng ô vuông đồng nhất (`140px × 140px`) với viền đen cho mục đang chọn.
   - Toolbar 1 hàng gọn trên lưới sản phẩm: `Kết quả: X sản phẩm` bên trái, `Sắp xếp theo` + `Bộ lọc` (mở Drawer) bên phải.
   - Lưới sản phẩm **4 cột rộng thoáng** trên desktop!
5. **Trang Chi tiết sản phẩm (`/product/[id]`):**
   - Tinh chỉnh Size Selector về **ô vuông sắc nét (`border-radius: 0`, `44×44px`)**, nút **`THÊM VÀO GIỎ HÀNG`** dạng **pill đen (`border-radius: 999px`)**, nút **`THÊM VÀO MỤC YÊU THÍCH`** dạng **pill viền mảnh (`border-radius: 999px`)**, tồn kho dạng text gọn nhẹ (`12px`, không pill xanh cồng kềnh), bỏ nút zoom tròn đen đè cố định lên từng ảnh (chỉ hiện nhẹ khi hover).
