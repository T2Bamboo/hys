# Phát triển và phát hành plugin

[Plugin Hys](README.md) · [Manifest v2](manifest-v2.md) · [API](api.md) · [Checklist](../tasks/plugins.md)

## Chuẩn bị mã nguồn

Thư mục `plugins/` ở gốc Hys là một checkout Git riêng. Khi chưa có thư mục này, tải mã nguồn bằng `git clone https://github.com/T2Bamboo/hys-plugins.git plugins`. Chạy `git -C plugins status` để kiểm tra thay đổi trong repo plugin.

## Chạy thử trên máy

Dùng một thư mục cấu hình riêng để thử plugin. Trên macOS, chạy các lệnh dưới đây trong cùng phiên shell.

```sh
export HYS_CONFIG_DIR="$(mktemp -d)"
hys config path
```

Gói cục bộ dùng thư mục `extensions/local/<id>/` chứa `hys-extension.json` và tệp đầu vào. Với Hys Status, tạo thư mục gói từ gốc repo Hys.

```sh
plugin_dir="$HYS_CONFIG_DIR/extensions/local/hys-status"
mkdir -p "$plugin_dir/dist"
cp plugins/hys-status/dist/index.cjs "$plugin_dir/dist/index.cjs"
```

Lưu manifest sau vào `$plugin_dir/hys-extension.json`.

```json
{"apiVersion":1,"kind":"script","name":"Hys Status","version":"1.0.1","entry":"dist/index.cjs"}
```

Xem trước, cài đặt và kiểm tra trạng thái gói.

```sh
hys preview local:hys-status
hys plugin add local:hys-status
hys plugin list
```

Chạy `unset HYS_CONFIG_DIR plugin_dir` khi hoàn tất để CLI dùng lại cấu hình mặc định.

Với repo một gói có `hys-extension.json` ở gốc, bỏ `--name` khi cài từ GitHub. Hys đọc giá trị `kind: "plugin"` của định dạng cũ thành `script`.

## Phát hành từ GitHub

1. Thêm thư mục gói và khai báo `id`, `name`, `kind`, `version` và `entry` trong `items` của `plugin.json`. [Ví dụ](manifest-v2.md)
2. Gộp thư viện vào tệp script. Tăng phiên bản của gói có thay đổi và đẩy cả manifest lẫn entry trong cùng commit.
3. Dùng `hys plugin list OWNER/REPO` và `hys preview OWNER/REPO --name ID` để đối chiếu commit, loại và phiên bản trước khi cài.

## Chọn phiên bản

Bỏ `--ref` khi cài để theo nhánh mặc định trong lần cập nhật sau. Dùng `--ref v1.0.0` để ghim tag của repo. Tác giả có thể đặt tag theo tên gói như `hys-status-v1.0.1`. Để chuyển tag, chạy lại `add` cho ID đó với ref mới. [Cách đồng bộ bản khóa](../cli/commands.md#đồng-bộ-và-khôi-phục)
