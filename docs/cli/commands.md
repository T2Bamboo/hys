# Các nhóm lệnh Hys

[Hys CLI](README.md) · [Cấu hình](../desktop/configuration.md) · [Cài đặt qua Desktop](../plugins/installation.md)

## Mở terminal

```sh
hys .
hys "$HOME"
hys ssh://user@host:2222
```

Mỗi đường dẫn hoặc URL SSH mở trong một tab riêng. Hys truyền đường dẫn trực tiếp cho PTY. Với SSH, Hys chờ shell mới có đầu ra rồi gửi lệnh kết nối.

## Plugin và theme

Dùng `hys script` hoặc `hys theme` để giới hạn thao tác theo loại gói. CLI xuất JSON cho lệnh quản lý, ghi lỗi ra stderr và trả mã 1 khi thất bại.

| Thao tác | Lệnh |
| --- | --- |
| Liệt kê gói của tác giả ở một tag | `hys plugin list T2Bamboo/hys-plugins --ref v1.0.0` |
| Xem trước gói | `hys preview T2Bamboo/hys-plugins --name hys-status` |
| Cài một gói | `hys plugin add T2Bamboo/hys-plugins --name hys-status` |
| Liệt kê gói trên máy | `hys plugin list` |
| Tắt hoặc bật lại script | `hys plugin disable T2Bamboo/hys-plugins --name hys-status` hoặc `enable` |
| Cập nhật đúng một gói | `hys plugin update T2Bamboo/hys-plugins --name hys-midnight` |
| Cập nhật tất cả gói đã cài | `hys plugin update` |
| Gỡ đúng một gói | `hys plugin remove T2Bamboo/hys-plugins --name hys-status` |
| Dùng lại giao diện mặc định | `hys theme use default` |
| Chọn theme đã cài | `hys theme use T2Bamboo/hys-plugins --name hys-midnight` |

Định danh đầy đủ là `owner/repo#id`. Hai tác giả cùng đặt tên `status` có hai bản cài riêng. Cùng một tác giả có thể khóa hai gói tại hai commit khác nhau. `hys plugin remove T2Bamboo/hys-plugins#hys-status` tương đương dùng `--name hys-status`.

## Đồng bộ và khôi phục

| Mục đích | Lệnh |
| --- | --- |
| Đồng bộ các nguồn trong cấu hình | `hys sync` |
| Khôi phục theo bản khóa | `hys sync --locked` |
| Hoàn tác lần thay đổi gần nhất | `hys rollback` |

`hys sync` tận dụng bản khóa khớp ref và tải nguồn mới khi cần. `hys sync --locked` yêu cầu bản khóa phù hợp và chỉ tải lại theo commit đã khóa khi thiếu tệp hoặc sai SHA-256. `hys rollback` khôi phục cấu hình và bản khóa của lần thay đổi gần nhất. [Cách Hys lưu gói](../plugins/architecture.md)
