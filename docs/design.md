# Thiết kế: Ngừng sử dụng phòng (không phải xóa)

## 1. Quyết định
| Câu bỏ ngỏ | Chốt | Lý do |
|---|---|---|
| Xóa hay ngừng? | **Ngừng**: ghi `rooms.retired_at`. Không có thao tác xóa | Kế toán cần tra lịch cũ |
| Lịch sắp tới? | **Giữ nguyên, vẫn hiệu lực**. Chủ lịch được hủy, không được đổi giờ. Hộp xác nhận liệt kê để người ngừng đi báo | Không tự hủy lịch của người khác |
| Đổi giờ ở phòng đã ngừng? | Chặn (409) vì đổi giờ tạo dòng đặt mới | Phòng ngừng không đặt mới |
| Xác nhận? | Gõ đúng tên phòng; server cũng đòi `confirmName` | Gọi API trực tiếp không bỏ qua được |
| Bật lại phòng? | Ngoài phạm vi | Đề không yêu cầu |
| Ai được ngừng? | Ai cũng được (app chưa có đăng nhập) | **Rủi ro còn lại** |

**Bất biến:** thao tác ngừng chỉ ghi đúng 1 cột của 1 dòng trong `rooms`; không INSERT/UPDATE/DELETE gì trên `bookings`.

## 2. Màn hình
- **Phòng họp:** phòng đang dùng có "Đặt phòng này", "Lịch sử", "Ngừng sử dụng". Phòng đã ngừng có nhãn "Đã ngừng", chỉ còn "Lịch sử".
- **Hộp xác nhận (trong thẻ):** nói rõ hậu quả, liệt kê lịch sắp tới, ô gõ tên phòng, nút "Xác nhận ngừng" (khóa đến khi gõ đúng), "Giữ lại".
- **Lịch sử:** mọi dòng lịch của phòng, kể cả đã hủy.
- **Đặt phòng:** chỉ liệt kê phòng đang dùng.
- **Lịch của tôi:** lịch ở phòng đã ngừng có ghi chú, ẩn "Đổi giờ".

## 3. Dữ liệu
- `rooms.retired_at TEXT NULL` (NULL = đang dùng).
- Trigger SQLite: cấm DELETE `rooms`, `bookings`; cấm INSERT lịch vào phòng đã ngừng.

## 4. API
| API | Kết quả |
|---|---|
| `GET /api/rooms` | Chỉ phòng đang dùng |
| `GET /api/rooms?all=1` | Mọi phòng, kèm `retiredAt` |
| `GET /api/rooms/:id/bookings` | Mọi lịch kể cả đã hủy (`cancelledAt`); 404 |
| `PATCH /api/rooms/:id/retire` `{"confirmName"}` | 200; 400 thiếu/sai tên; 404; 409 đã ngừng |
| `DELETE /api/rooms/:id` | Luôn 405 |
| `POST /api/bookings` | thêm: 404 phòng không tồn tại, 409 phòng đã ngừng |
| `PATCH /api/bookings/:id/reschedule` | thêm: 409 phòng đã ngừng |

## 5. Luồng dữ liệu
```mermaid
sequenceDiagram
  actor U as Người quản lý
  participant UI
  participant API
  participant DB
  U->>UI: Bấm "Ngừng sử dụng"
  UI->>API: GET /api/rooms/:id/bookings
  API-->>UI: Lịch của phòng
  UI-->>U: Hậu quả + lịch sắp tới
  U->>UI: Gõ tên phòng, xác nhận
  UI->>API: PATCH /api/rooms/:id/retire {confirmName}
  alt Sai tên / không có / đã ngừng
    API-->>UI: 400 / 404 / 409
  else Hợp lệ
    API->>DB: UPDATE rooms SET retired_at
    API-->>UI: 200
    UI->>API: GET /api/rooms?all=1
  end
```
```mermaid
flowchart TD
  A[Đặt mới / đổi giờ] --> B{rooms.retired_at NULL?}
  B -- Không --> C[409, không ghi gì]
  B -- Có --> D{Trùng giờ?}
  D -- Có --> C
  D -- Không --> E[INSERT bookings]
```
