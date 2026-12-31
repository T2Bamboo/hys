# Manifest v2 của kho plugin

[Plugin Hys](README.md) · [API](api.md) · [Phát hành](release.md) · [Bộ đọc manifest](../../desktop/src-tauri/src/extensions/catalog.rs)

## Cấu trúc repo

```text
hys-plugins/
├── plugin.json
├── README.md
├── hys-status/
│   ├── README.md
│   └── dist/index.cjs
└── hys-midnight/
    ├── README.md
    └── theme.json
```

Hys dùng mô hình danh mục gồm thông tin tác giả ở cấp repo và danh sách `items` như trong [manifest Script-Frame](https://github.com/Script-Frame/sframe-plugin-character/blob/main/plugin.json). Hys bổ sung phiên bản từng gói để tác giả có thể phát hành một script độc lập với các theme. [Manifest Hys đang dùng](https://github.com/T2Bamboo/hys-plugins/blob/main/plugin.json)

## Ví dụ plugin.json

```json
{
  "manifest_version": 2,
  "id": "2noscript.hys-plugins",
  "name": "Hys Plugins",
  "description": "Scripts and themes for Hys Terminal",
  "version": "1.0.0",
  "kind": "plugins_pack",
  "api_version": 1,
  "repository": "https://github.com/T2Bamboo/hys-plugins",
  "author": {
    "name": "2noScript",
    "github": "2noScript",
    "avatar_url": "https://github.com/2noScript.png"
  },
  "requires": [],
  "items": [
    {
      "id": "hys-status",
      "name": "Hys Status",
      "description": "Show a notification with the status.show command.",
      "kind": "script",
      "version": "1.0.1",
      "entry": "hys-status/dist/index.cjs"
    },
    {
      "id": "hys-midnight",
      "name": "Hys Midnight",
      "description": "Charcoal background with a gold cursor.",
      "kind": "theme",
      "version": "1.0.0",
      "entry": "hys-midnight/theme.json"
    }
  ]
}
```

## Các trường trong manifest

| Trường | Quy ước |
| --- | --- |
| `manifest_version`, `api_version` | Phiên bản cấu trúc danh mục là 2. Phiên bản API mà Hys cung cấp là 1 |
| `kind` ở gốc | `plugins_pack` đánh dấu danh mục. Một danh mục có thể chứa cả hai loại plugin |
| `id`, `name`, `version` ở gốc | ID kho, tên hiển thị và phiên bản SemVer của danh mục |
| `repository`, `author`, `description`, `license` | Thông tin giới thiệu tùy chọn. Hys tải tệp từ repo người dùng đã nhập |
| `items[].id` | Khóa duy nhất trong repo, khớp chính xác `--name`. Dùng chữ thường ASCII, số và dấu gạch ngang, tối đa 100 ký tự, bắt đầu và kết thúc bằng chữ hoặc số |
| `items[].name` | Tên hiển thị, đổi được mà vẫn giữ ID và bản cài |
| `items[].kind` | `script` cung cấp hành vi JavaScript hoặc `theme` cung cấp màu và hiệu ứng nền |
| `items[].version` | Phiên bản SemVer riêng của gói |
| `items[].entry` | Đường dẫn tương đối từ gốc repo. Chấp nhận `<id>/dist/index.cjs` hoặc `<id>/theme.json` theo loại. Có thể đặt cả hai dưới tiền tố `plugins/` |
| `requires` | Bỏ qua trường này hoặc dùng mảng rỗng. API v1 yêu cầu tác giả gộp thư viện vào tệp script |

Ví dụ, thêm theme `ocean` bằng cách tạo `ocean/theme.json` và thêm một đối tượng vào `items`. Tên hiển thị có thể là “Ocean Blue”. ID cài đặt là `ocean`.

```json
{"id":"ocean","name":"Ocean Blue","version":"1.0.0","kind":"theme","entry":"ocean/theme.json"}
```
