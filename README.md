# Thu Chi Gia Đình

Sổ thu chi gia đình, chạy trên trình duyệt, ưu tiên điện thoại.

- Tài khoản ngân hàng, ví điện tử, tiền mặt và thẻ tín dụng
- Thu, chi, chuyển khoản; danh mục hai cấp có màu; ngân sách tháng
- Dữ liệu lưu trên máy. Sao lưu và khôi phục bằng file JSON
- Xuất báo cáo tháng ra PDF

```bash
npm install
npm run dev
```

Mở http://localhost:5173. Kiểm tra bằng `npm test`, đóng gói bằng `npm run build`.

Trang công khai, sau khi bật GitHub Pages: https://hoangtuan8911.github.io/ThuChiGiaDinh/

Repo đang riêng tư thì link đó không chạy. Đổi repo thành công khai, vào Settings → Pages và chọn Source là GitHub Actions. Mỗi lần đẩy lên `main`, workflow đăng bản mới.

Icon trong `public/` là icon tạm, thay khi có file chính thức.

Định dạng tiền của app là kiểu Việt: `168.000` (dấu chấm phân cách nghìn). Chủ app đã chốt giữ kiểu này (26/12/2026), không đổi sang `168,000`.

## Nhập chi từ ảnh (Gemini)

Mục Chi có nút **📷 Chọn từ ảnh** (chỉ hiện khi đã cấu hình Supabase, cần đăng nhập Mây). App thu nhỏ ảnh, gửi cho Edge Function `doc-anh` (`supabase/functions/doc-anh/index.ts`), hàm này gọi Gemini `gemini-3.5-flash-lite` rồi trả về số tiền, ngày, giờ, người nhận, nội dung, ứng dụng, danh mục gợi ý. App điền sẵn form, tô vàng các ô AI điền; người dùng xem lại rồi tự bấm Lưu.

- Khóa nằm trong Supabase → Edge Functions → Secrets: `GEMINI_API_KEY` (bắt buộc), `OWNER_NAMES` (tên chủ sổ, cách nhau dấu phẩy; người nhận trùng tên thì form chuyển sang Chuyển). Không đưa khóa hay tên vào repo.
- Deploy lại hàm với `verify_jwt` bật (chỉ người đã đăng nhập gọi được).
- Logic chọn tài khoản theo tên ứng dụng: `src/receipt.ts` (`matchAccount`), có test.

## Phiên bản (đánh số ghi tay)

Mỗi lần đẩy code lên `main` phải tăng phiên bản: sửa nhỏ tăng số cuối (1.1.0 → 1.1.1), thay đổi lớn tăng số giữa (1.1.x → 1.2.0). Sửa 2 chỗ cho khớp: thêm mục mới ở đầu `RELEASES` trong `src/releases.ts` (ngày + các dòng "Có gì mới") và `version` trong `package.json`. Test `src/releases.test.ts` báo lỗi nếu hai chỗ lệch nhau. Đầu trang hiện `v<phiên bản> · <ngày giờ build>`, bấm vào để xem Có gì mới.
