# Plugin Hys

[Tài liệu Hys](../README.md) · [CLI](../cli/README.md) · [Kho plugin](https://github.com/T2Bamboo/hys-plugins) · [Checklist](../tasks/plugins.md)

Một tác giả quản lý nhiều script và theme trong một repo GitHub công khai. Người dùng chọn gói bằng `--name`. Hys đọc `items[].kind`, tải riêng tệp đầu vào và lưu phiên bản cho từng gói.

| Công việc | Đọc trước |
| --- | --- |
| Cài Hys Status và áp dụng Hys Midnight | [Cài đặt và quản lý](installation.md) |
| Tắt, cập nhật hoặc gỡ riêng một gói | [Lệnh plugin và theme](../cli/commands.md#plugin-và-theme) |
| Tổ chức repo và khai báo từng gói | [Manifest v2](manifest-v2.md) |
| Đăng ký lệnh hoặc định nghĩa màu | [API script](api.md#script) · [Theme](api.md#theme) |
| Chạy thử trên máy và phát hành | [Phát triển và phát hành](release.md) |
| Tìm hiểu cách Hys tải, xác minh và hoàn tác | [Kiến trúc](architecture.md) · [Tệp cấu hình](../desktop/configuration.md#tệp-cấu-hình-và-bộ-nhớ-đệm) |

## Xem danh mục

```sh
hys plugin list T2Bamboo/hys-plugins
```

Trong kết quả, tìm `catalog.items`. Giá trị `id` dùng với `--name`, còn `kind` cho biết gói là script hay theme. Hys Status là script đăng ký lệnh `status.show`. Hys Midnight là theme đổi bảng màu của terminal.
