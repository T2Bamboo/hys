# Kiến trúc Hys

[Tài liệu Hys](../README.md) · [Desktop](../desktop/README.md) · [CLI](../cli/README.md) · [Kiến trúc plugin](../plugins/architecture.md)

Hys dùng cùng một tệp thực thi cho CLI và Desktop. Khi nhận lệnh quản lý như `hys plugin list`, Rust xử lý lệnh rồi kết thúc. Khi nhận đường dẫn hoặc URL SSH, Hys mở giao diện terminal. [Điểm vào](../../desktop/src-tauri/src/main.rs)

| Thành phần | Trách nhiệm |
| --- | --- |
| [Terminal Rust](../../desktop/src-tauri/src/terminal.rs) | Mở shell qua PTY, chuyển dữ liệu, đổi kích thước và đóng phiên. |
| [Kết nối Tauri](../../desktop/src/runtime/rpc-client.ts) | Chọn profile, xác định thư mục làm việc và kết nối phiên với WebView. |
| [Trạng thái giao diện](../../desktop/src/store/configure-store.ts) | Lưu trạng thái phiên, tab và pane bằng Zustand. |
| [Cấu hình](../../desktop/src/config/config.ts) | Kết hợp thiết lập, theme và profile, nạp lại khi cấu hình thay đổi. |
| [Quản lý plugin](../../desktop/src-tauri/src/extensions/manager.rs) | Xử lý thao tác từ CLI và Settings, kiểm tra gói và lưu phiên bản. |

## Một phiên terminal

1. Khi mở tab hoặc chia pane, WebView chọn profile và yêu cầu Rust xác định thư mục làm việc. [Thứ tự chọn thư mục](../desktop/configuration.md#workspace)
2. Rust tạo PTY và khởi chạy shell. Mỗi phiên có một ID để định tuyến dữ liệu đến đúng pane.
3. xterm hiển thị đầu ra của shell. Khi người dùng gõ, WebView chuyển dữ liệu nhập về PTY. Hys xử lý riêng các lần sửa ký tự khi gõ Telex. [Xử lý bộ gõ](../../desktop/src/runtime/ime.ts)
4. Khi shell thoát, Hys đóng pane tương ứng và chọn phiên còn hoạt động. [Kiểm thử tab và pane](../../desktop/src/tests/terminal.test.ts)

## Phát triển trên macOS

Chạy từ thư mục gốc của repo Hys với Bun và Rust đã cài đặt.

```sh
bun install
bun run dev
```

## Đóng gói trên macOS

| Bản | Lệnh từ gốc repo | Đường dẫn ứng dụng |
| --- | --- | --- |
| Release | `bun run build --bundles app` | `desktop/src-tauri/target/release/bundle/macos/hys.app` |
| Debug | `bun run build --debug --bundles app` | `desktop/src-tauri/target/debug/bundle/macos/hys.app` |

Tauri lấy tên gói từ [cấu hình macOS](../../desktop/src-tauri/tauri.macos.conf.json). Tệp thực thi trong gói cũng dùng tên `hys`. [Cài CLI](../cli/README.md#cài-lệnh-trên-macos)

## Kiểm thử

```sh
bun run typecheck
bun run test
cargo test --manifest-path desktop/src-tauri/Cargo.toml
```

Bộ kiểm thử Bun bao gồm phiên terminal, profile và vòng đời plugin. Các kiểm thử Rust kiểm tra PTY, cấu hình và quản lý gói. [Checklist plugin](../tasks/plugins.md)
