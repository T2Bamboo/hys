# Checklist · Plugin và theme

[Danh mục công việc](README.md) · [Kiến trúc](../plugins/architecture.md) · [Cài đặt](../plugins/installation.md)

## Hợp đồng giữa CLI, Rust và WebView

| Tình huống | Hành vi cần đạt |
| --- | --- |
| Cài từ menu | Xem trước nguồn, phiên bản, commit và loại gói. Chỉ nạp mã sau khi người dùng chọn cài |
| Cài từ CLI | Lệnh add, sync hoặc update là yêu cầu tải. In kết quả và mã lỗi phù hợp cho script |
| Mở Hys ngoại tuyến | Đọc hys.json và bản đã khóa. Dùng cấu hình mặc định khi chưa chọn theme |
| Sửa cấu hình ở hai nơi | Khóa ghi theo thư mục Hys, so sánh trạng thái lúc chuẩn bị với trạng thái lúc lưu |
| Thiếu gói hoặc tệp bị thay đổi | Báo chính xác tên gói, giữ shell dùng được, cho phép sửa bằng sync |
| Hoàn tác | Khôi phục cấu hình cùng phiên bản đã khóa trước lần đổi gần nhất |

## Danh mục và phát hành

- [x] Mở **Browse repo** trong Hys.app, chọn Hys Midnight trong danh mục trên GitHub và xem trước màu nền.
- [x] Duyệt danh mục `T2Bamboo/hys-plugins`, cài riêng hai item, đối chiếu từng entry với commit công khai và thử gỡ rồi hoàn tác.
- [x] Chặn mạng cho Hys.app và kiểm tra `status.show` cùng nền Midnight `#252525` từ hai item thuộc cùng repo.
- [x] Thử ID trùng, đường dẫn sai, thiếu tên, loại gói sai và cập nhật một gói độc lập trong kiểm thử Rust.
- [x] Sau khi chuyển repo sang T2Bamboo, thử cài Hys Status và Hys Midnight từ commit `0e9a5a0` bằng CLI và xác nhận cả hai có `active: true` trong cấu hình tạm.

## Kiểm thử trên macOS

- [x] Cấu hình `hys.json`, CLI và ứng dụng cùng dùng một thư mục. Mở thư mục hoặc SSH vẫn đi qua luồng mở terminal.
- [x] Cài plugin, xem trước theme local trong hộp thoại Preview và đổi qua lại giữa Hys Midnight với giao diện đã chuyển trong ứng dụng macOS. PID của shell giữ nguyên.
- [x] Kiểm thử lệnh, hủy đăng ký, nạp lại, kích hoạt lỗi, ưu tiên màu và profile, Telex, tab, pane.
- [x] Mở Hys.app khi chặn mạng cho tiến trình thử. Hộp thoại hiển thị đúng hai nhóm Scripts và Themes. Lệnh `status.show` hiện thông báo và Midnight áp dụng nền `#252525`.

## Đồng bộ và phục hồi

- [x] Kiểm thử phản hồi GitHub mô phỏng với hai gói mẫu. Kiểm tra khóa commit, đọc offline, thay đổi tệp, tải lại, cập nhật, xung đột khi ghi, phục hồi và hoàn tác.
- [x] Kiểm tra GitHub thật bằng `hys preview octocat/Hello-World`. Hys tìm được commit và báo HTTP 404 khi thiếu manifest.
- [x] Cài và cập nhật cả hai repo công khai qua CLI, đối chiếu commit và nội dung với mã nguồn. Khởi động lại CLI và chạy `sync --locked` khi chặn mạng cho tiến trình thử.
- [x] Nâng cấp Hys Status từ `1.0.0` (`plugin`) lên `1.0.1` (`script`), hoàn tác và cài lại theo tag. Kiểm tra cả `hys plugin list` và `hys script list`.

## Còn lại

- [ ] Kiểm tra phản hồi khi GitHub giới hạn yêu cầu.
