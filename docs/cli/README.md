# Hys CLI

[Tài liệu Hys](../README.md) · [Mã nguồn CLI](../../desktop/src-tauri/src/extensions/cli.rs) · [Desktop](../desktop/README.md)

| Bạn cần làm gì? | Tài liệu |
| --- | --- |
| Cài lệnh từ Hys.app | [Cài lệnh trên macOS](#cài-lệnh-trên-macos) |
| Mở thư mục hoặc kết nối SSH | [Mở terminal](commands.md#mở-terminal) |
| Xem danh mục, cài đặt và quản lý từng gói | [Lệnh plugin](commands.md#plugin-và-theme) |
| Khôi phục phiên bản đã cài | [Đồng bộ và khôi phục](commands.md#đồng-bộ-và-khôi-phục) |
| Chạy thử với cấu hình riêng | [Phát triển plugin](../plugins/release.md) |

## Cài lệnh trên macOS

Nếu đã có lệnh `hys`, kiểm tra bằng `hys --version`. Khi cài lần đầu từ `/Applications/Hys.app`, tạo liên kết trong thư mục có trên `PATH`.

```sh
mkdir -p "$HOME/.local/bin"
ln -s /Applications/Hys.app/Contents/MacOS/hys "$HOME/.local/bin/hys"
hys --help
```

Với [bản debug](../core/README.md#phát-triển-trên-macos), dùng đường dẫn dưới đây làm nguồn liên kết khi đứng ở gốc repo.

```sh
ln -s "$PWD/desktop/src-tauri/target/debug/bundle/macos/Hys.app/Contents/MacOS/hys" "$HOME/.local/bin/hys"
```

CLI và Desktop dùng chung `hys.json` và `hys.lock`. Lệnh `hys config path` in đường dẫn tới `hys.json`.
