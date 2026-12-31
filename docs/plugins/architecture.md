# Kiến trúc plugin

[Plugin Hys](README.md) · [Kiến trúc Hys](../core/README.md) · [Manifest v2](manifest-v2.md) · [Checklist](../tasks/plugins.md)

CLI và hộp thoại Settings dùng chung bộ quản lý gói viết bằng Rust. Mỗi lần cài, Hys chọn một mục từ danh mục và đọc tệp đầu vào tại cùng commit với `plugin.json`.

## Luồng dữ liệu

```mermaid
flowchart TD
    CLI["CLI hys plugin"] --> Manager["Rust · quản lý gói"]
    UI["Plugins · Browse repo"] -->|Tauri IPC| Manager
    Manager --> Source["GitHub · chốt repo và commit"]
    Source --> Catalog["plugin.json · kiểm tra cấu trúc và ID"]
    Catalog -->|list| UIList["Danh sách cho CLI hoặc WebView"]
    Catalog -->|add / update| Pick["Chọn items theo ID"]
    Pick --> Entry["Đọc đúng entry cùng commit"]
    Entry --> Verify["Kiểm tra loại, kích thước, phiên bản, SHA-256"]
    Verify -->|preview| Preview["Tên, phiên bản, commit, màu mẫu"]
    Verify -->|install| Cache["Thư mục tạm rồi cache theo ID và commit"]
    Cache --> State["hys.json và hys.lock"]
    State --> Snapshot["Đọc cấu hình và xác thực cache"]
    Snapshot -->|script| Runtime["WebView · activate và đăng ký lệnh"]
    Snapshot -->|theme| Colors["Hợp nhất màu vào profile và xterm"]
    Runtime -->|lỗi kích hoạt| Recovery["Khôi phục nếu revision còn khớp"]
    Recovery --> State
```

1. **Tra cứu**. Rust chuẩn hóa `owner/repo` hoặc URL GitHub, chốt nhánh mặc định, tag hoặc SHA thành một commit. Lệnh liệt kê chỉ đọc danh mục. [GitHub Commits API](https://docs.github.com/en/rest/commits/commits#list-commits)
2. **Chọn gói**. Kiểm tra phiên bản API, ID trùng, đường dẫn và SemVer. Khi `--name` trỏ đến ID thiếu hoặc khi loại thay đổi trong lúc cập nhật, thao tác dừng trước khi thay bản đang dùng.
3. **Tải và xem trước**. Dùng GitHub Contents API lấy entry cùng commit, giới hạn 1 MiB mỗi tệp UTF-8. Preview đọc nội dung và màu mẫu. Khi nhấn Install, giao diện gửi thêm `--expect` kèm commit đã xem để phát hiện nguồn thay đổi. [GitHub Contents API](https://docs.github.com/en/rest/repos/contents#get-repository-content)
4. **Lưu**. Rust tạo manifest chuẩn hóa cho gói đã chọn và băm manifest này cùng tệp entry. Ghi vào thư mục tạm, kiểm tra lại rồi đổi tên. Khóa ghi theo thư mục cấu hình, kiểm tra trạng thái cũ trước khi công bố. Nhật ký `.hys-transaction` giúp phục hồi cặp tệp khi lần ghi bị gián đoạn.
5. **Kích hoạt**. Cửa sổ Hys đọc lại cấu hình cục bộ khoảng 2,5 giây một lần. Mỗi gói có ID riêng, một phiên bản hoạt động và bản khóa riêng. Một theme được chọn tại một thời điểm.
6. **Hoàn tác**. Khi kích hoạt script lỗi, WebView dọn lệnh mới và yêu cầu Rust phục hồi nếu bản sao khớp lần thay đổi script vừa xảy ra. `hys rollback` phục hồi cặp tệp trước lần thay đổi gần nhất, kiểm tra phiên bản để tránh ghi đè chỉnh sửa mới hơn.

## Cấu hình và lưu trữ

Mỗi gói có khóa `owner/repo#id`. Hys lưu commit và mã băm của từng gói trong `hys.lock`. Hai gói cùng repo có thể ở hai commit khác nhau. [Ví dụ cấu hình và đường dẫn lưu trữ](../desktop/configuration.md#tệp-cấu-hình-và-bộ-nhớ-đệm)

## Mã nguồn

- [Lệnh CLI](../../desktop/src-tauri/src/extensions/cli.rs), [quản lý gói](../../desktop/src-tauri/src/extensions/manager.rs), [GitHub](../../desktop/src-tauri/src/extensions/github.rs), [danh mục](../../desktop/src-tauri/src/extensions/catalog.rs), [manifest](../../desktop/src-tauri/src/extensions/package.rs), [lưu trữ](../../desktop/src-tauri/src/extensions/store.rs).
- [Giao diện quản lý](../../desktop/src/components/settings/plugin-settings.tsx), [cấu hình](../../desktop/src/config/config.ts), [API plugin](../../desktop/src/plugins/api.ts).
- [Kiểm thử Rust](../../desktop/src-tauri/src/extensions/tests/native.rs), [kiểm thử WebView và plugin](../../desktop/src/tests/runtime.test.ts).
