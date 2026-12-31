# API script và theme

[Plugin Hys](README.md) · [Manifest v2](manifest-v2.md) · [Phát triển trên máy](release.md) · [API WebView](../../desktop/src/plugins/api.ts)

## Script

Với `kind: "script"`, đặt mã CommonJS trong `<id>/dist/index.cjs`. Ví dụ sau đăng ký một lệnh và trả về hàm hủy đăng ký khi Hys nạp lại plugin.

```js
exports.activate = hys => {
  return hys.commands.register('status.show', () => {
    hys.notify('Hys Status', 'Plugin đang hoạt động')
  })
}
```

Hys gọi `activate` đồng bộ trong WebView. Hàm có thể trả về một hàm dọn dẹp. `commands.register` yêu cầu tên lệnh có dấu chấm và trả về hàm hủy đăng ký. Tên lệnh dùng chung trong cửa sổ, vì thế tác giả nên đặt tiền tố riêng. Đăng ký trùng làm kích hoạt thất bại. Script chạy trong WebView có thể truy cập phiên terminal. Chỉ cài script từ nguồn bạn tin cậy.

## Theme

Với `kind: "theme"`, đặt bảng màu trong `<id>/theme.json`. Ví dụ sau thay đổi nền, màu chữ, con trỏ và hai màu ANSI.

```json
{
  "backgroundColor": "#252525",
  "foregroundColor": "#c7c7c7",
  "cursorColor": "#fad000",
  "selectionColor": "#45455e",
  "borderColor": "#383838",
  "colors": {"cyan":"#00eeee","green":"#50fa7b"}
}
```

Theme chỉ chứa JSON. Màu dùng HEX 3, 4, 6 hoặc 8 ký tự sau dấu #. Hỗ trợ thêm `cursorAccentColor`, màu ANSI trong [cấu hình mặc định](../../desktop/src/config/defaults.json) và `vibrancy` trên macOS với `dark`, `light`, `sidebar` hoặc `window`. Thứ tự ưu tiên tăng dần là mặc định Hys → theme → settings người dùng → profile. Hys cập nhật xterm trên phiên PTY hiện có.
