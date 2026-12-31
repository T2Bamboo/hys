# Cài đặt và quản lý plugin

[Plugin Hys](README.md) · [Lệnh CLI](../cli/commands.md) · [Cấu hình](../desktop/configuration.md)

## Cài từ Desktop

1. Mở **Settings → Plugins** hoặc nhấn `⇧⌘U` trên macOS.
2. Nhập `T2Bamboo/hys-plugins` và chọn **Browse repo**. Nếu đã biết ID, nhập thẳng `hys-status` vào ô **Plugin ID**.
3. Chọn **Preview** để kiểm tra tên, phiên bản và commit. Chọn **Install** để cài gói. Script chạy trong WebView và có thể truy cập phiên terminal, vì vậy chỉ cài script từ nguồn bạn tin cậy.
4. Mở **Plugins → status.show**. Khi script đang bật, Hys hiện thông báo “Plugin đang hoạt động”.
5. Cài thêm `hys-midnight` rồi bật **Hys Midnight** trong **Themes**. Nền terminal chuyển sang `#252525` nếu cấu hình cá nhân và profile dùng màu của theme.

Dùng công tắc trong **Scripts** để bật hoặc tắt từng script. Hys chỉ dùng một theme tại một thời điểm. Tắt theme đang dùng để quay lại màu mặc định.

## Cài từ CLI

```sh
hys plugin list T2Bamboo/hys-plugins
hys preview T2Bamboo/hys-plugins --name hys-status
hys plugin add T2Bamboo/hys-plugins --name hys-status
hys plugin add T2Bamboo/hys-plugins --name hys-midnight
hys theme use T2Bamboo/hys-plugins --name hys-midnight
hys plugin list
```

Kiểm tra hai mục trong kết quả cuối. `hys-status` có loại `script`, `hys-midnight` có loại `theme`. Cả hai có `active: true` sau khi chọn theme thành công.

## Chuyển từ nguồn cũ

Hys nhận diện gói bằng cả tên repo và ID. Nếu đổi repo, chạy `hys plugin list` để xem nguồn đã cài rồi tắt script cũ trước khi cài bản mới. Hai bản Hys Status cùng đăng ký `status.show` sẽ xung đột.

Ví dụ, với bản cài từ repo riêng trước đây, chạy `hys plugin disable 2noScript/hys-status`. Nếu đã cài từ danh mục cũ, dùng ID đầy đủ của bản đó với `hys plugin disable`. Chọn theme từ nguồn mới bằng `hys theme use`. Các gói đã ghim giữ nguồn cũ đến khi bạn chuyển chúng.

## Khi gặp lỗi

| Hiện tượng | Cách kiểm tra |
| --- | --- |
| Thiếu ID khi cài | Chạy `hys plugin list T2Bamboo/hys-plugins` và lấy `items[].id` cho `--name`. |
| Nguồn thay đổi giữa lúc xem và cài | Chọn **Preview** lần nữa và đối chiếu commit mới. |
| Màu khác với bản xem trước | Kiểm tra `settings` chung và profile hiện hành. [Thứ tự ưu tiên](api.md#theme) |
| Tệp trong bộ nhớ đệm bị thiếu | Dùng `hys sync --locked` khi có kết nối tới GitHub. [Đồng bộ và khôi phục](../cli/commands.md#đồng-bộ-và-khôi-phục) |
