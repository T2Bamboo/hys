# Hys Desktop

[Tài liệu Hys](../README.md) · [Cấu hình](configuration.md) · [Mở từ CLI](../cli/README.md) · [Plugin và theme](../plugins/installation.md)

Mỗi pane chạy một phiên shell. Các pane trong cùng tab di chuyển cùng nhau khi bạn chọn **Window → Move Tab Left** hoặc **Move Tab Right**.

## Phím tắt trên macOS

| Thao tác | Phím tắt |
| --- | --- |
| Mở cửa sổ hoặc tab mới | `⌘N` hoặc `⌘T` |
| Chia pane sang phải hoặc xuống dưới | `⌘D` hoặc `⇧⌘D` |
| Chuyển đến pane trước hoặc sau | `⌘[` hoặc `⌘]` |
| Đóng pane hiện tại | `⌘W` |
| Tìm trong terminal và quay lại shell | `⌘F` rồi `Esc` |
| Mở Settings | `⌘,` |
| Quản lý plugin và theme | `⇧⌘U` |

Mở **Settings → Shortcuts** để tra phím tắt. Bạn có thể gán lại lệnh trong trường `keymaps` của `hys.json`. [Phím mặc định trên macOS](../../desktop/src/config/keymaps/darwin.json)

## Thiết lập cửa sổ

- **General** chọn thư mục làm việc, mở tệp cấu hình và nạp lại thiết lập. [Workspace](configuration.md#workspace)
- **Appearance** chỉnh cỡ chữ của cửa sổ hiện tại và xem trước thay đổi. Chọn **Reset** để dùng lại cỡ chữ của cấu hình.
- **Profiles** mở tab hoặc chia pane với profile đã chọn. Trên macOS bạn cũng có thể chọn profile từ menu **Shell**.
- **Plugins** quản lý script và theme. [Hướng dẫn cài đặt](../plugins/installation.md)

Nhấp chuột phải trong terminal để mở menu thao tác. Nếu bật `quickEdit`, nhấp chuột phải sẽ sao chép đoạn đang chọn hoặc dán khi vùng chọn trống.

Để xem các bản phát hành, chọn **Hys → Hys Releases…**. [Hys Releases](https://github.com/T2Bamboo/hys/releases)
