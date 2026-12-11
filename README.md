# Session05 Ex15 — Ngừng sử dụng phòng

Chạy (Node >= 22.5): `npm ci`, rồi `npm run server` và `npm run dev` (hai cửa sổ), mở http://localhost:5190.
Kiểm: `npm test` (tắt server trước, test dùng cổng 5191 và CSDL tạm).

- Thiết kế: `docs/design.md` · Quy tắc cho agent: `AGENTS.md` (tạo mới vì mã nguồn gốc chưa có)
- Nhật ký: `ai-log.md` · Minh chứng: `evidence/`

## Ba cách phá
| Cách phá | Kết quả |
|---|---|
| Gọi API trực tiếp (DELETE, thiếu/sai xác nhận, ngừng 2 lần) | 405 / 400 / 409 |
| Tải lại trang, khởi động lại server | Phòng vẫn ngừng, lịch còn nguyên |
| Đặt/đổi giờ vào phòng đã ngừng (cả từ tab cũ) | 409, không thêm dòng |

Giới hạn: chưa có đăng nhập nên ai gọi API đúng tên phòng cũng ngừng được; chưa có bật lại phòng; trigger không chặn được người xóa file CSDL hoặc gỡ trigger.
