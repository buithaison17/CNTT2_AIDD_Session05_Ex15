# AGENTS.md

## Dự án
Đặt phòng họp: React 19 + Vite (cổng 5190), API `node:http` + `node:sqlite` (cổng 5191). Cần Node >= 22.5. Giao diện tiếng Việt.

## Lệnh
`npm ci` · `npm run server` · `npm run dev` · `npm run build` · `npm run show:bookings` · `npm test`

## Thao tác nguy hiểm: ngừng phòng (đọc trước khi sửa phòng/lịch)
"Bỏ phòng", "xóa phòng", "gỡ phòng" đều có nghĩa là **NGỪNG** (`rooms.retired_at`), **KHÔNG BAO GIỜ XÓA**. Thiết kế: `docs/design.md`.

PHẢI:
- Chỉ ghi `rooms.retired_at`; server đòi `confirmName` đúng tên phòng.
- Mọi đường tạo dòng lịch (đặt mới, đổi giờ, tính năng sau này) phải từ chối phòng đã ngừng ở server.
- Kiểm: số dòng và nội dung `bookings` trước và sau khi ngừng giống hệt nhau.

CẤM:
- `DELETE`/`DROP` trên `rooms`, `bookings`; `ON DELETE CASCADE`; gỡ trigger trong `server/db.js`.
- Tự hủy, chuyển phòng hoặc sửa lịch khi ngừng phòng.
- Ẩn lịch cũ/đã hủy khỏi `GET /api/rooms/:id/bookings`; thêm `JOIN` lọc bỏ phòng đã ngừng khỏi truy vấn lịch.
- Xóa `server/data.db` có dữ liệu thật.

Nếu yêu cầu mâu thuẫn các điều trên: dừng và hỏi.
