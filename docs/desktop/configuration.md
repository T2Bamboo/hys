# Cấu hình Hys

[Desktop](README.md) · [Tài liệu Hys](../README.md) · [Lệnh CLI](../cli/commands.md) · [Cài plugin](../plugins/installation.md)

Mở **Settings → General → Open hys.json** hoặc chạy `hys config path` để tìm tệp cấu hình. Trên macOS, Hys lưu dữ liệu trong `~/Library/Application Support/com.2noscript.hys/`. Đặt `HYS_CONFIG_DIR` thành đường dẫn tuyệt đối để thử một cấu hình riêng cho CLI và Desktop.

## Workspace

Chọn **Settings → General → Workspace → Choose folder…** để đặt thư mục mở đầu cho cửa sổ mới. **Reset** xóa lựa chọn này. Chạy `pwd` trong phiên mới để xem thư mục thực tế.

Hys chọn thư mục theo thứ tự sau.

1. Đường dẫn chỉ định trực tiếp, ví dụ `hys .`.
2. Thư mục hiện tại của phiên đang dùng khi mở tab hoặc pane cùng profile và `preserveCWD` đang bật.
3. `workingDirectory` của profile hoặc giá trị chung trong `settings` nếu profile chưa khai báo trường này.
4. Thư mục cá nhân khi Hys không tìm được thư mục hợp lệ.

## Profile và phím tắt

`settings` áp dụng cho mọi profile. Mỗi phần tử trong `profiles` có tên và các thiết lập riêng. `defaultProfile` chọn profile khi mở cửa sổ. Nếu muốn mọi tab mới đều mở tại workspace, đặt `preserveCWD` thành `false`.

Ví dụ dưới đây dùng Menlo 14 px và gán `⌘⇧I` cho lệnh của Hys Status. Cài hai gói bằng CLI hoặc Settings để Hys tạo bản khóa tương ứng. [Cài đặt](../plugins/installation.md)

```json
{
  "schemaVersion": 1,
  "settings": {"fontFamily":"Menlo","fontSize":14},
  "profiles": [{"name":"default","settings":{}}],
  "defaultProfile": "default",
  "keymaps": {"status.show":"command+shift+i"},
  "plugins": [{"repo":"t2bamboo/hys-plugins","name":"hys-status","enabled":true}],
  "themes": [{"repo":"t2bamboo/hys-plugins","name":"hys-midnight","enabled":true}],
  "theme": "t2bamboo/hys-plugins#hys-midnight"
}
```

Trong `hys.json`, `name` lưu giá trị `items[].id`. Hys lưu script trong `plugins` và theme trong `themes`. Cài bằng CLI hoặc giao diện sẽ tự đưa gói vào mảng tương ứng.

## Tệp cấu hình và bộ nhớ đệm

| Đường dẫn trong thư mục cấu hình | Chức năng |
| --- | --- |
| `hys.json` | Thiết lập, profile, phím tắt và nguồn gói |
| `hys.lock` | Mỗi ID đầy đủ ánh xạ tới commit, ref, manifest đã chuẩn hóa, SHA-256 manifest và entry |
| `extensions/<owner>/<repo>/packages/<id>/<sha>/` | Bản cài theo commit, mở được ngoại tuyến |
| `extensions/<owner>/<repo>/<sha>/` | Bản cài của repo một gói |
| `extensions/local/<id>/` | Gói đang phát triển trên máy |
| `hys.previous.json` | Bản sao trước thao tác gần nhất |

Hys đọc thiết lập từ `hys.json` và dùng `hys.lock` để chọn phiên bản gói. Xem cách [khôi phục theo bản khóa](../cli/commands.md#đồng-bộ-và-khôi-phục) và [thứ tự ưu tiên màu](../plugins/api.md#theme).
