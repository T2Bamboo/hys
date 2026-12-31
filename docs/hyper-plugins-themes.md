# Checklist chuyển Hyper sang Hys Desktop bằng Rust/Tauri

> Tài liệu này ghi lại giai đoạn chuyển từ Hyper. Xem [Hys Plugins](hys-extensions.md) để dùng `hys.json`, chuyển cấu hình Hys cũ và cài plugin, theme từ GitHub.

**Mục tiêu** — Chạy Hyper như một ứng dụng terminal trong `desktop/`. Mở Hys vào shell, dùng tab, chia pane, profile, phím tắt, plugin và theme theo cách người dùng Hyper đang dùng. Mã nguồn tham chiếu là `hyper/` tại commit `890a332e`. Bản Electron chạy thử trên máy là Hyper 3.4.1.

**Trạng thái trên macOS** — Hys mở trực tiếp vào shell. Rust quản lý PTY, React và xterm hiển thị terminal. Zustand quản lý `ui`, `sessions` và `termGroups`. Plugin cũ có thể gọi `window.store.getState()`, `dispatch()` và `subscribe()`. Xem [store](../desktop/src/store/configure-store.ts) và [lớp tích hợp hook](../desktop/src/plugins/hooks.ts).

**Cách chạy** — Từ thư mục gốc, dùng `bun install`, sau đó `bun run dev`. Chọn **Plugins → Import Hyper Settings & Plugins** để nhập `hyper.json` hoặc phần cấu hình tĩnh trong `.hyper.js`. Hys sao lưu cấu hình hiện tại vào `hyper.before-import.json`. Mỗi lần nhập sẽ cập nhật bản sao này. Chọn **Hys → Settings… → General → Open hys.json** để mở cấu hình Hys. Các lệnh khác nằm trong [README](../desktop/README.md).

**Phạm vi tương thích** — Các gói CommonJS đáng tin cậy chạy trong WebView và có quyền truy cập phiên terminal. Rust cung cấp tệp gói và dependency, tối đa 8 MiB mỗi gói kèm dependency. Sau khi nhập, `useHyperPlugins` cho phép đọc gói đã cài bên Hyper nếu Hys thiếu gói đó. Plugin cần Node đầy đủ, addon native hoặc API Electron ngoài [các API đã hỗ trợ](../desktop/src/plugins/host.ts) vẫn cần port. Tệp cấu hình có logic JavaScript động cần xuất thành JSON trước khi nhập.

**Tiến độ trên máy này** — 77/79 mục đã đạt. Hai mục còn mở nằm ở phần 2 và phần 5.

**Quy tắc đánh dấu** — Ô đã tích ghi nhận ca thử Hys đạt hành vi tương ứng trong mã Hyper tham chiếu. Đợt nghiệm thu này chỉ chạy trên máy macOS 26.2 (25C56) hiện tại. Bỏ qua chạy trực tiếp trên Windows, Linux và máy khác. Mục 5 kiểm tra khởi động lần đầu bằng profile mới. Chỉ xác nhận tương thích toàn bộ một gói sau khi kiểm tra mọi hook mà gói cần.

### Kết quả đã kiểm tra

- [Bộ test tương thích](../desktop/src/tests/compat.test.ts) chạy bằng `bun run test`. Các ca terminal kiểm tra CommonJS, profile, keymap, bảng màu, middleware, ba reducer, thứ tự ghi PTY, đóng pane, hai decorator React lồng nhau, chuyển tab và đóng thông báo. Bộ test toàn workspace đạt 29/29 ca terminal. Đã kiểm tra thứ tự gỡ và áp dụng hiệu ứng khi IPC của theme cũ hoàn tất chậm. Các ca hồi quy gồm sáu module React của host, PTY khi ẩn pane, menu chuột phải, mở thư mục, kiểm tra đích SSH và gắn lệnh với đúng phiên khi nhiều shell mở đồng thời.
- `cargo test --manifest-path desktop/src-tauri/Cargo.toml --bin hys --locked` đạt 9/9, gồm ca ánh xạ vật liệu và tắt hiệu ứng nền macOS. [Bài thử PTY](../desktop/src-tauri/src/terminal.rs) chạy shell thật, đổi kích thước sang 92 cột × 27 hàng, in tiếng Việt rồi thoát. Các ca khác kiểm tra biến môi trường, tham số shell, CWD có khoảng trắng và Unicode, đường dẫn bị xóa, thứ tự gói, bật/tắt, thay đổi cấu hình trong lúc cập nhật, khôi phục sau lỗi đổi thư mục và vòng đời cài/nâng/gỡ bằng npm offline.
- `bun run typecheck` và ESLint cho `desktop/src` đạt. Dùng `bun run build --debug --bundles app` để tạo bản macOS debug.
- Đã thử trên Hys.app với zsh, nhập cấu hình, mở lại ứng dụng, mở cửa sổ thứ hai, tạo tab, chia phải và dưới, đóng pane, tìm kiếm, nhấn Esc để gõ tiếp và nạp lại plugin. Hai theme ở mục 5 hiện trong danh sách plugin.
- Đã chạy trực tiếp hai gói npm và so sánh toàn bộ kết quả `decorateConfig` với bộ nạp Hys bằng `deepStrictEqual`. Đảo thứ tự gói đổi nền từ `rgba(30, 29, 64, 0.8)` sang `#1E1D40`. Hai cách chạy khớp ở cả hai thứ tự.

### Đối chiếu Hyper 3.4.1 với Hys 0.1.13 trên macOS

Hai ứng dụng chạy lần lượt trên macOS 26.2 (25C56) với cấu hình thử riêng, shell `/bin/sh`, cùng thư mục làm việc tạm, Menlo 15 px, chiều cao dòng 1, padding 12 × 14 px và cửa sổ 920 × 560 điểm. Hyper 3.4.1 dùng React 17.0.2. Hys dùng React 19.2.8. Bộ thử riêng ở mục 3.1 dùng mã nguồn Hyper với React 18.2.0. Tỉ lệ hiển thị của Hyper là 2×, của Hys là 1× hoặc 2× tùy thời điểm chụp.

| Cấu hình | Một tab | Chia đôi | Trở lại tab đầu trong bố cục hai tab, ba pane |
| --- | --- | --- | --- |
| Shades of Purple và plugin thử | [Hyper](hyper-comparison/purple-hyper-single.png) · [Hys](hyper-comparison/purple-hys-single.png) | [Hyper](hyper-comparison/purple-hyper-split.png) · [Hys](hyper-comparison/purple-hys-split.png) | [Hyper](hyper-comparison/purple-hyper-back.png) · [Hys](hyper-comparison/purple-hys-back.png) |
| Thêm Hyper Transparent Dynamic, alpha 0,8 | [Hyper](hyper-comparison/transparent-hyper-single.png) · [Hys](hyper-comparison/transparent-hys-single.png) | [Hyper](hyper-comparison/transparent-hyper-split.png) · [Hys](hyper-comparison/transparent-hys-split.png) | [Hyper](hyper-comparison/transparent-hyper-back.png) · [Hys](hyper-comparison/transparent-hys-back.png) |
| Tắt plugin thử, giữ Shades of Purple | [Hyper](hyper-comparison/off-hyper-single.png) · [Hys](hyper-comparison/off-hys-single.png) | | |

Các ảnh trên ghi lại nội dung WebView và Electron trước khi sửa lớp phủ tím. Mục 5 ghi lại màu thực tế trên màn hình sau khi macOS ghép các lớp. Trong bản HysChecks dùng để chụp, cửa sổ thử nằm trên cùng. Khi ẩn cửa sổ rồi chia pane, WebKit tạm ngừng vẽ chữ trên canvas. Bộ đệm xterm vẫn có nội dung. Khi hiện cửa sổ, cả hai pane vẽ lại đầy đủ.

- Trên cả 12 trạng thái của ba cấu hình, hai ứng dụng cho cùng giá trị màu, font, padding, con trỏ, vùng chọn `Selection check`, tiêu đề `Hys comparison`, kích thước terminal và phiên đang chọn. [Dữ liệu đo và mẫu hook, action, props](hyper-comparison/observations.json)
- Plugin CommonJS thử `hys-accent` thêm đường kẻ dưới tiêu đề, đổi con trỏ từ `#FAD000` sang `#FFCB6B`, bọc `Terms` và đăng ký `fixture:mark`. Mỗi lần mở với plugin bật, Ctrl+Shift+Y gọi lệnh đúng một lần. Khi mở lại với plugin tắt, số lần gọi là 0 và màu con trỏ trở về `#FAD000`. Hyper bỏ tên khỏi `localPlugins`, Hys dùng `disabledPlugins`.
- Bài thử phím tắt phát sự kiện bàn phím trong renderer khi cửa sổ có focus. ⌘D chia terminal 98 × 27 thành hai pane 47 × 27, focus bên phải. ⌘T mở tab 98 × 27. ⌘1 trở lại pane phải của tab đầu. Ba shell ở mỗi ứng dụng dùng cùng thư mục thử. Khi mất focus ở một lần đo, Hyper nhận `tab:jump:1` nhưng giữ tab thứ hai. Thử lại với cửa sổ có focus cho kết quả khớp.
- Middleware Hys nhận `INIT → TERM_GROUP_REQUEST` trước khi mở shell đầu. Bài thử chặn `TERM_GROUP_REQUEST` xác nhận plugin có thể chặn việc mở shell. Hyper 3.4.1 phát thêm `CONFIG_RELOAD` khi khởi động. Số lần nhận `SESSION_ADD_DATA` và `SESSION_PTY_DATA` phụ thuộc cách PTY chia gói. Dữ liệu lưu tối đa 50 action sau khi gộp tên liên tiếp trùng nhau. Hook ghi theo lần xuất hiện đầu tiên trong renderer. Hyper chạy `decorateConfig` ở tiến trình chính.

### Kiểm tra bổ sung trên macOS

[Bộ test runtime](../desktop/src/tests/runtime.test.ts) dùng IPC giả lập để kiểm tra thứ tự, lỗi và dữ liệu bị cắt giữa các gói. Các thao tác bên dưới đã chạy trên bản Tauri debug có định danh riêng `com.2noscript.hys.checks`, dùng plugin CommonJS thử và shell thật.

| Ca thử | Kết quả quan sát |
| --- | --- |
| Khởi động cửa sổ | Thứ tự `decorateWindowClass → decorateBrowserOptions → onWindowClass → onWindow → onApp → onRendererWindow`. Plugin đổi UID, tiêu đề và kích thước thành 850 × 500. Thuộc tính lạ hiện cảnh báo. |
| Cài và nâng phiên bản | Dùng npm với registry thử trên loopback và PATH mặc định của Finder. Nhấn ⇧⌘U để cài `hys-probe-theme@1.0.0` (nền xanh dương), rồi nâng lên 2.0.0 (nền xanh lá). Cả hai gói có `postinstall` cố ý trả lỗi để kiểm tra `--ignore-scripts`. |
| Bản cập nhật lỗi | Bản 3.0.0 ném lỗi trong `decorateConfig`. Thông báo ghi tên gói, tên hook và `v3 rejected`. Menu vẫn hiện 2.0.0 sau khi thoát và mở lại. Kiểm tra trên đĩa thấy bản 2.0.0 đang dùng và bản 1.0.0 trong `plugins/.previous`. |
| Tạo cửa sổ từ plugin | Trong `bun run dev`, plugin đặt UID `Hys ✓ & #` bằng cách sửa đối tượng gốc rồi trả về một bản sao có UID khác. `onWindowClass` nhận UID gốc. Sau khi hook sửa UID, `onWindow` vẫn nhận UID gốc như Hyper. Cửa sổ thứ hai nhận UID riêng. Cả hai báo 842 × 512 và có focus khi mở. |
| Mở mặc định | Với plugin chỉ có hook sau khi mở, Tauri báo cửa sổ 1020 × 680 đang hiển thị và có focus. Nạp lại giữ nguyên UID và một phiên shell. |
| PTY và Vim | Plugin thử gửi lệnh qua `Session.write` vào `/bin/sh` trên bản dev, chạy Vim với cấu hình riêng, chia pane bên phải rồi thoát Vim. Sự kiện `VimResized` ghi lại mức thay đổi từ 89 × 23 tới 42 × 23, khớp với `stty size`. Khi đóng cả hai cửa sổ qua API plugin, bản dev thoát thành công. `ps` xác nhận ba PID shell và PID Vim đã kết thúc. |
| Luồng dữ liệu | Bài thử Rust nhận ngay dòng đầu chứa ANSI, tiếng Việt và emoji, gửi hai dòng trong một lần ghi, đổi sang 112 × 31, so khớp 256 KiB đầu ra rồi gửi Ctrl+C trong lúc shell chờ đọc. Bài thử IPC cắt dữ liệu thành gói ba byte qua ranh giới ANSI và UTF-8 rồi so khớp kết quả ghép. |
| Nạp lại 10 lần | 11 lần khởi tạo renderer tính cả lần mở đầu, 10 lần `onRendererUnload`, 10 lần `onUnload`. Lệnh qua `Terms.registerCommands` và RPC mỗi lần nhấn tăng đúng một lượt. Cửa sổ giữ kích thước và UID. |
| Hai cửa sổ | Mục do `decorateMenu` thêm vào menu Plugins gọi đúng cửa sổ đang chọn. Hai cửa sổ có PID riêng. Ctrl+D thoát shell mới, shell đầu tiếp tục chạy. |
| Tạo phiên | `decorateSessionOptions` nhận UID và CWD đã tính. Plugin chọn `/bin/sh`, tham số và `/private/tmp`. Shell in `ENV=Hys-env CWD=/private/tmp`. Khi đường dẫn shell sai, cả cửa sổ đầu và pane mới đều mở được `/bin/zsh` trong thư mục này. |
| I/O | Shell xuất 65 dòng ngay khi mở. Hai cửa sổ đều giữ dòng `line-0`. Plugin kế thừa Session nhận dữ liệu có tiền tố UUID, ghi đúng pane, mỗi pane đóng phát một sự kiện thoát. Test IPC ghép lại được UTF-8, emoji, ANSI và 64 KiB khi chia gói 3 byte. |
| React, Zustand và xterm | Kiểm tra `onDecorated`, `onCursorMove`, props của nhóm lồng nhau, kéo vạch chia tới 35/65, Ctrl+C, tìm kiếm và Esc. Ký tự gõ vào pane thứ ba đến đúng phiên đang focus. |
| Sắp xếp tab | **Window → Move Tab Left** đưa tab chứa hai pane từ vị trí 2 về 1. Khi đóng pane đang chọn, tab giữ vị trí 1 và focus chuyển sang pane còn lại. ⌘9 chọn tab cuối đúng theo thứ tự mới. |
| Đổi theme | Bảng màu mảng và object cùng khớp đủ 16 màu xterm. Đã kiểm tra nền trong suốt, chữ, con trỏ, vùng chọn, font Monaco và Menlo. Đổi 12 → 16 → 14 → 12 px, số cột và hàng của xterm khớp state. PID, CWD, dòng đầu lịch sử, ký tự đang gõ, focus và hai pane được giữ qua các lần đổi. |
| CSS và phục hồi | Các selector ở mục 3.2 nhận CSS trong `#hyper`. Cả hai bản truyền `termCSS` tới StyleSheet, component gốc chỉ dùng `borderColor`. Khi decorator Header ném lỗi, Hys hiện thông báo, dùng header gốc và nạp được decorator đã sửa ở lần reload kế tiếp. |

**Khác biệt cần lưu ý** — Mỗi WebView có một đối tượng `app` riêng. `getWindows()` trả về cửa sổ của WebView đó. Khi có hook tạo cửa sổ, Hys dùng WebView ẩn để chạy `decorateWindowClass` và `decorateBrowserOptions` trước khi [Rust tạo cửa sổ terminal](../desktop/src-tauri/src/terminal.rs). WebView ẩn thoát sau khi tạo thành công. Cửa sổ mới nạp lại module, nên biến nội bộ do decorator đặt trong WebView trước có phạm vi riêng. Hys chuyển UID và các tùy chọn được hỗ trợ sang cửa sổ mới. Các cửa sổ tiếp theo chạy decorator ở cửa sổ gửi yêu cầu. `decorateBrowserOptions` áp dụng tiêu đề, kích thước, chế độ luôn ở trên và khả năng đổi kích thước. `decorateEnv` nhận các biến terminal, PATH, LANG, SHELL, HOME và biến cấu hình. Rust quản lý môi trường còn lại của tiến trình. Phục hồi plugin lỗi khi nạp lại dùng bản còn hoạt động trong bộ nhớ.

## Tổng quan

| Mốc | Kết quả phải kiểm tra | Điều kiện chuyển tiếp |
| --- | --- | --- |
| 0 | Bộ ca thử trên Hyper gốc | Có kết quả chuẩn cho plugin, theme và terminal |
| 1 | Hys mở shell bằng Rust | Nhập, xuất, đổi kích thước và thoát đúng |
| 2 | Giao diện và cấu hình Hyper | Tab, pane, profile, lệnh và phím tắt hoạt động |
| 3 | Plugin và theme cũ | Gói gốc chạy được, có thể đổi và nạp lại |
| 4 | API mở rộng | Đối chiếu 40 tên đã khai báo và các hook gọi thêm lúc chạy |
| 5 | Bản đóng gói | Chạy bản đóng gói ngoài workspace với profile mới trên máy Mac hiện tại |

## 0. Chốt hành vi Hyper trước khi chuyển

- [x] Đối chiếu `hyper/app/`, `hyper/lib/` và `hyper/PLUGINS.md` với [Rust entry point](../desktop/src-tauri/src/main.rs), [React entry point](../desktop/src/main.tsx), [khởi động terminal](../desktop/src/app/start-terminal.ts) và [cấu hình Tauri](../desktop/src-tauri/tauri.conf.json).
- [x] Lập danh sách 40 tên từ `hyper/app/plugins/extensions.ts` ở mục 4.
- [x] Chạy Hyper gốc với thư mục cấu hình thử riêng. Ghi phiên bản hệ điều hành, shell, font, kích thước cửa sổ và tỉ lệ màn hình.
- [x] Lập danh sách gói thực tế từ `plugins` và `localPlugins` của người dùng. Ghi tên, phiên bản hoặc commit, nguồn, thứ tự, dependency và các API Electron/Node được gọi. Cấu hình mặc định trong repo có hai danh sách trống.
- [x] Lưu ảnh chuẩn cho hai theme, một tab thường, hai pane, bảng 16 màu ANSI, vùng chọn và con trỏ. Lưu chuỗi hook, action, props và cấu hình sau khi chạy plugin. Dùng dữ liệu thử thay cho thông tin đăng nhập.
- [x] Thử sớm một theme `decorateConfig`, một plugin bọc React và một plugin gọi Electron trên Tauri. Ghi rõ API còn thiếu trước khi chọn runtime đóng gói.

## 1. Thay Electron main bằng Rust/Tauri

| Mã nguồn Hyper | Mã nguồn Hys | Vai trò |
| --- | --- | --- |
| `app/index.ts`, `app/ui/window.ts` | `desktop/src-tauri/src/main.rs`, `desktop/src/app/menu.ts` | Vòng đời ứng dụng, cửa sổ, menu và phím tắt |
| `app/session.ts`, `node-pty` | `desktop/src-tauri/src/terminal.rs` | Rust sở hữu PTY, shell, PID và tài nguyên của phiên |
| `app/rpc.ts`, `lib/utils/rpc.ts` | Tauri commands, channel và [RPC client](../desktop/src/runtime/rpc-client.ts) | Giữ tên sự kiện và dữ liệu mà plugin quan sát |
| `app/config.ts`, `app/plugins.ts` | `desktop/src-tauri/src/extensions.rs`, `desktop/src/config/config.ts` | Cấu hình, thứ tự gói, vòng đời và phục hồi |
| `lib/components/`, `lib/store/`, `lib/utils/plugins.ts` | [components](../desktop/src/components/), [store](../desktop/src/store/), [decorators](../desktop/src/plugins/decorators.tsx) | React, xterm, Zustand và decorator đồng bộ |

- [x] Mở terminal mặc định qua [main.tsx](../desktop/src/main.tsx), [app.tsx](../desktop/src/app/app.tsx) và [main.rs](../desktop/src-tauri/src/main.rs).
- [x] Dùng định danh, thư mục dữ liệu và cấu hình cập nhật riêng của Hys. Kiểm tra cả đường dẫn updater trong Rust và React.
- [x] Tạo PTY bằng Rust, thử `portable-pty` trước. Hỗ trợ shell mặc định, shell tùy chọn, tham số, thư mục làm việc, biến môi trường và shell dự phòng khi cấu hình lỗi.
- [x] Tạo một mã phiên cho từng PTY, gắn phiên với cửa sổ sở hữu. Ánh xạ `new`, `data`, `resize`, `exit` và sự kiện `session add/data/exit` theo `hyper/app/ui/window.ts`.
- [x] Đăng ký luồng nhận trước khi shell xuất ký tự đầu. Kiểm thử Unicode tiếng Việt, emoji, ANSI bị cắt giữa hai gói, dán nhiều dòng, luồng xuất lớn, Ctrl+C và thay đổi kích thước.
- [x] Kiểm tra đóng pane, đóng cửa sổ, shell tự thoát và thoát ứng dụng. Xử lý đúng một lần cho mỗi phiên.
- [x] **Nghiệm thu** — Mở `bun run dev`, gõ lệnh trong shell thật, chạy trình soạn thảo toàn màn hình, đổi kích thước rồi thoát. Kiểm tra tiến trình con đã được thu hồi.

**Cập nhật ứng dụng** — Hys dùng `com.2noscript.hys`, lưu cấu hình qua `app_config_dir()` và mở [trang phát hành Hys](https://github.com/2noScript/hys/releases) từ menu hoặc thông báo. Bản này cập nhật thủ công. Bài thử kiểm tra thông báo cũ với `canInstall: true` vẫn đưa người dùng tới trang phát hành Hys.

## 2. Chuyển giao diện, cấu hình và thao tác

- [x] Tái sử dụng cấu trúc `Hyper → Header/Tabs → Terms → TermGroup/SplitPane → Term` và các props, ref, lớp CSS mà plugin đang dùng. Giữ thông báo bản quyền MIT của Hyper khi chuyển mã.
- [x] Dùng Zustand cho `ui`, `sessions`, `termGroups`. Giữ thứ tự `thunk → plugins.middleware → thunk → writeMiddleware → effects`. Kiểm tra `SESSION_ADD_DATA` và `SESSION_PTY_DATA` theo `hyper/lib/actions/sessions.ts`.
- [x] Tạo, đổi, sắp xếp và đóng tab. Chia ngang, chia dọc, kéo thanh chia, chuyển focus và đóng từng pane. Kiểm tra hai cửa sổ cùng mở với các shell độc lập.
- [x] Nhập bản sao `hyper.json` gồm `config`, `profiles`, `defaultProfile`, `keymaps`, `plugins`, `localPlugins`. Kiểm tra thứ tự cấu hình mặc định → người dùng → profile → decorator → bổ sung màu còn thiếu.
- [x] Kiểm tra `preserveCWD` khi tạo pane cùng profile và khi chuyển profile. Thử cả thư mục chứa dấu cách, Unicode và đường dẫn đã bị xóa.
- [ ] Đối chiếu menu, tìm kiếm, sao chép/dán, chọn chữ, liên kết, phím tắt macOS, lệnh mở thư mục và SSH với Hyper gốc.
- [x] **Nghiệm thu** — Dùng cùng cấu hình để mở hai tab với ba pane. So sánh shell, CWD, kích thước, focus, tiêu đề và phím tắt sau từng thao tác.

### Đối chiếu thao tác terminal

| Hạng mục | Kết quả trên HysChecks macOS 26.2 |
| --- | --- |
| Thư mục | Gửi thư mục qua `open -a` khi khởi động tạo đúng một tab. Gửi tiếp khi ứng dụng đang chạy và gọi RPC `open file` mở thêm mỗi lần một tab. Kiểm tra bằng `$PWD` trong ba shell, gồm tên có dấu tiếng Việt, khoảng trắng, `&` và `%`. Rust đặt CWD trực tiếp khi tạo PTY. |
| SSH | [Bộ phân tích URL](../desktop/src/runtime/ssh-url.ts) vượt qua 12 nhóm kiểm thử từ `hyper/test/unit/ssh-url.test.ts`. Khởi động với một thư mục và hai URL SSH cho ba tab. Shell thử ghi lại đúng một lệnh cho mỗi đích, gồm IPv6 và cổng tùy chỉnh. Bài thử dừng ở dữ liệu ghi vào PTY. Đã thử riêng trường hợp các PTY trả dữ liệu sai thứ tự bằng IPC giả lập. |
| Menu | Gọi callback của mẫu menu qua `decorateMenu`. **Shell → dev:VN → New Tab** mở đúng profile và thư mục, **Window → Select Tab → 1** quay lại tab đầu. Kiểm tra qua IPC giả lập cho thấy menu chuột phải hiện Copy khi có vùng chọn, luôn có Paste và Split Right, giải phóng menu sau khi đóng. |
| Gõ tiếng Việt | Dùng bộ gõ Telex đơn giản của macOS trong bản Hys thử với zsh. Gõ `tieengs vieetj xin chaof dduowngf` cho kết quả `tiếng việt xin chào đường`. Đã thử Backspace và hai phím mũi tên khi sửa giữa dòng. Bài kiểm thử WebKit mô phỏng thay thế từ khi thêm dấu và gắn lại pane. |
| Chọn, sao chép và dán | Chọn `Selection check` bằng xterm, sự kiện copy đưa đúng chuỗi vào `DataTransfer`. Phát sự kiện paste với hai dòng có tiếng Việt và đối chiếu đầu vào shell. Ca này dùng clipboard giả lập trong WebView. |
| Tìm kiếm | Phát ⌘F, Enter hai lần, ⇧Enter rồi Esc trong WebView. Focus lần lượt vào ô tìm và về textarea của xterm. Vùng chọn đi từ dòng 1 sang 3 rồi trở về 1. |
| Liên kết | Đặt `webLinksActivationKey` thành `meta`. Sự kiện chuột trên URL trong xterm phát 0 yêu cầu khi nhấp thường và 1 yêu cầu `open external` đúng URL khi ⌘+nhấp. Plugin thử ghi nhận RPC trước khi gọi trình duyệt. |
| Phím tắt | So sánh từng khóa và giá trị trong `hyper/app/keymaps` và `desktop/src/config/keymaps` cho kết quả trùng 40/40 trên macOS, 41/41 trên Windows và 41/41 trên Linux. |

Còn kiểm tra menu và clipboard hệ thống bằng thao tác trực tiếp, trình duyệt nhận liên kết, macOS chuyển URL SSH. Hys hỗ trợ mở thư mục và nhận URL SSH qua tham số khởi động. Việc đăng ký Hys làm ứng dụng SSH mặc định theo `defaultSSHApp` còn thiếu.

## 3. Giữ cơ chế plugin và theme

### 3.1 Nạp và quản lý plugin

**Đối chiếu `hyper-pane@2.1.5` trên macOS** — Phía React 18.2.0 chạy decorator, hàm truyền props và reducer nhóm terminal của Hyper `890a332e` trong jsdom với component Term và Terms tối giản. Phía React 19.2.8 chạy cùng mã gói npm trong WebView Tauri, dùng xterm và Zustand. Bài thử phát sự kiện phím trong WebView và gọi lệnh tương ứng ở bộ thử React 18.

- Cả 8 trạng thái khớp về số và nhãn pane, phiên đang chọn, chuỗi action đổi focus, kích thước nhóm gốc và trạng thái phóng to. Các bước gồm mở shell, chia dọc, Ctrl+Alt+1, Ctrl+Alt+→, ⌘Enter để phóng to, khôi phục, phóng to lần nữa và chia thêm pane. Bước cuối kiểm tra middleware tự khôi phục bố cục để hiện đủ ba pane.
- Khi phóng to pane thứ hai, middleware của gói ghi dữ liệu cho pane thứ nhất đã tháo khỏi DOM. Gửi một dòng thử qua `session data` rồi khôi phục bố cục cho hai dòng ở bản cũ và một dòng sau khi sửa [đường ghi PTY](../desktop/src/store/configure-store.ts).
- Với decorator thử trả về một hàm từ callback ref, [lớp bọc React](../desktop/src/plugins/decorators.tsx) chuyển đủ 7 lần tháo component thành `onDecorated(null)` như Hyper. React 19 trước đó gọi hàm trả về 7 lần.

- [x] Rust quản lý danh sách, phiên bản, bật/tắt, thứ tự và cập nhật gói. Tách gói người dùng khỏi dependencies dùng để build Hys.
- [x] Nạp gói CommonJS gốc và dependency từ thư mục plugin qua Rust. Chạy `decorateConfig` và `onWindow` bằng [bộ nạp WebView](../desktop/src/plugins/loader.ts).
- [x] Chạy decorator React, reducer và middleware đồng bộ trong WebView. Tạo cầu nối cho `react`, `react-dom`, `hyper/component`, `hyper/notify`, `hyper/Notification` và `hyper/decorate`. Kiểm tra React 18 của Hyper với React 19 của Hys bằng gói thật.
- [x] Kiểm kê `require('electron')`, `@electron/remote`, `window.require`, addon native và các lớp kế thừa. Với từng API, tái hiện hành vi cần dùng qua Rust hoặc ghi rõ gói đang bị chặn. Một tiến trình Node riêng chỉ giải quyết phần JavaScript phía ứng dụng.
- [x] Phía cấu hình nạp `migrated-hyper3-config` trước nếu có, tiếp đến gói cài rồi gói local còn lại. Renderer nạp gói cài rồi gói local. Kiểm tra thứ tự với `hyper/app/plugins.ts` và `hyper/lib/utils/plugins.ts`.
- [x] Thử cài, nâng phiên bản, gỡ, bật/tắt và nạp lại plugin local. Nạp lại 10 lần, mỗi lệnh chỉ chạy một lần. Khi cập nhật lỗi, phục hồi phiên bản trước và ghi tên gói cùng hook lỗi.
- [x] Kiểm tra plugin có nhiều hook. Nếu một hook bắt buộc bị thiếu, ghi **tương thích một phần** cho cả gói.

#### Cài, tắt và gỡ gói

Trong `hyper.json`, mảng `plugins` nhận tên npm, `name@version` hoặc `@scope/name#version`. Mảng `localPlugins` chỉ định thư mục con trong `plugins/local`. Hys lấy lần xuất hiện đầu tiên của mỗi tên trong từng mảng. Để tắt tạm, thêm tên gói vào `disabledPlugins` ở cấp gốc. Bỏ tên khỏi mảng này để bật lại. Để gỡ gói npm, xóa mục trong `plugins` rồi chọn **Plugins → Install / Update Plugins**. Hys đồng bộ thủ công qua lệnh này. Lịch cập nhật `autoUpdatePlugins` của Hyper còn thiếu.

[Rust](../desktop/src-tauri/src/extensions.rs) cài vào thư mục tạm. [WebView](../desktop/src/config/config.ts) thử nạp các gói đang bật, kiểm tra `decorateKeymaps` và chạy `decorateConfig` cho từng profile. Rust kiểm tra lại cấu hình và cửa sổ yêu cầu trước khi đổi thư mục. Lỗi ở các bước này giữ bản đang dùng. Nếu quá trình bị ngắt giữa hai lần đổi tên, lần đọc tiếp theo khôi phục `plugins/.previous`. Các hook vòng đời và render chạy sau khi đổi bản, nên lỗi ở bước đó được báo riêng. Mã cấp module chạy trong WebView khi kiểm tra gói.

#### API Node và Electron đã đối chiếu

Đối chiếu với `hyper/app/plugins.ts`, `hyper/lib/utils/plugins.ts` và `hyper/app/ui/window.ts`. [Cầu nối Hys](../desktop/src/plugins/host.ts) cung cấp các module dưới đây cho gói CommonJS. Hai theme thực tế ở mục 5 dùng `decorateConfig`. Riêng `hyper-transparent-dynamic` còn dùng `parse-color` → `color-convert` và `onWindow` → `setVibrancy('dark')`.

| API | Hành vi trong Hys | Giới hạn đã xác định |
| --- | --- | --- |
| `require('electron')` | `app`, `shell.openExternal` qua Tauri, `clipboard` qua WebView | Clipboard bất đồng bộ. Plugin cần IPC của Electron hoặc clipboard đồng bộ cần port. |
| `@electron/remote` | `getCurrentWindow()`, `app`, `require` cho module do Hys cung cấp | Đối tượng cửa sổ và danh sách phiên thuộc WebView hiện tại. |
| `window.require` | Dùng chung React, React DOM, `hyper/*` đã khai báo, `events`, Electron và remote với loader | Đường dẫn tuyệt đối, cache Node và module hệ thống như `fs` chưa hỗ trợ. Dùng `require` trong gói để đọc dependency và tệp tương đối. |
| Addon native | Loader báo tên tệp khi gói yêu cầu `.node` | Gói thử `native` dừng ở `binding.node`. Plugin gọi trực tiếp `node-pty` cần chuyển qua API phiên của Hys. |
| Lớp kế thừa | Gói thử `legacy` tạo lớp kế thừa `hyper/component` và nhận đúng `React.PureComponent` | Plugin kế thừa `BrowserWindow` hoặc thay lớp native trước khi tạo cửa sổ cần port. |

### 3.2 Theme trên terminal thật

- [x] Nạp theme gốc trên terminal, cho hai plugin sửa màu nền rồi đổi thứ tự trong bài thử đối chiếu với mã gốc của hai gói.
- [x] So sánh bảng màu dạng mảng và object, 16 màu ANSI, màu sáng `light*` sang `bright*`, nền trong suốt, màu chữ, vùng chọn, kiểu và màu con trỏ.
- [x] Kiểm tra font UI, font terminal, độ đậm, khoảng cách chữ, chiều cao dòng và padding. Khi đổi font, tính lại số hàng/cột và báo kích thước cho PTY.
- [x] Kiểm tra `css` trong phạm vi `#hyper`, các selector `.tabs_nav`, `.tab_tab`, `.tab_active`, `.term_wrapper` và `.splitpane_divider`. Đối chiếu `termCSS` với kết quả thực tế của `hyper/lib/components/style-sheet.tsx` và tùy chọn xterm.
- [x] Áp dụng, hủy, đổi và gỡ theme ngay khi shell đang chạy. So sánh PID, CWD, lịch sử cuộn, nội dung đang gõ, focus và bố cục pane trước và sau.
- [x] **Nghiệm thu** — Plugin đổi giao diện và đăng ký lệnh trong cùng một gói. Bật, tắt và mở lại Hys cho kết quả tương ứng với Hyper. Lưu ảnh đối chiếu và cấu hình đã tính.

## 4. Checklist tương thích 40 hook

Cả 40 hook đạt các ca thử bên dưới trên Hys cho macOS. Đối chiếu dựa trên mã Hyper tại `890a332e`. Kết quả chạy các gói npm trên máy Mac hiện tại nằm ở mục 5.

### Vòng đời và cửa sổ

- [x] `onApp` — kiểm tra lúc khởi động và sau cập nhật plugin trong từng WebView.
- [x] `onWindowClass` — đối chiếu thời điểm nhận cửa sổ vừa tạo.
- [x] `decorateWindowClass` — chạy trước khi Rust tạo cửa sổ terminal, giữ thay đổi trực tiếp vào UID của đối tượng gốc và gán lại UID sau `onWindowClass`. Kiểm tra trên cửa sổ đầu và cửa sổ mở thêm.
- [x] `onWindow` — nhận đúng cửa sổ, phiên và RPC.
- [x] `onRendererWindow` — khởi tạo đúng một lần mỗi lần nạp renderer.
- [x] `onUnload` — dọn listener và tài nguyên khi thay gói.
- [x] `decorateBrowserOptions` — đối chiếu thuộc tính cửa sổ và báo thuộc tính thiếu.

### Cấu hình, lệnh và phiên shell

- [x] `decorateConfig` — truyền kết quả plugin trước cho plugin sau theo từng profile.
- [x] `decorateKeymaps` — thử phím đơn, danh sách phím và `:prefix` với số 9 là `last`.
- [x] `decorateMenu` — thêm mục menu và gọi callback đúng cửa sổ.
- [x] `decorateEnv` — xác nhận biến thử nghiệm trong shell con.
- [x] `decorateSessionOptions` — kiểm tra CWD, shell và tham số trước khi mở PTY.
- [x] `decorateSessionClass` — thử plugin kế thừa Session, bọc thao tác ghi và nhận sự kiện thoát.

### Middleware và reducer

- [x] `middleware` — kiểm tra plugin sửa, chặn và chuyển tiếp action.
- [x] `reduceUI` — plugin nhận state sau reducer UI gốc.
- [x] `reduceSessions` — đối chiếu state khi tạo, cập nhật và đóng phiên.
- [x] `reduceTermGroups` — đối chiếu cây pane sau khi chia và gộp.

### Component và props

- [x] `decorateTerm` — bọc xterm và chuyển tiếp callback con trỏ.
- [x] `decorateHyper` — bọc component gốc bằng hai plugin đúng thứ tự.
- [x] `decorateHyperTerm` — Hyper khai báo tên cũ và gọi `decorateHyper`. Hys ưu tiên `decorateHyper` khi gói có cả hai, hỗ trợ thêm `decorateHyperTerm` khi gói chỉ có tên cũ.
- [x] `decorateHeader` — thay đổi header và kiểm tra điều khiển cửa sổ.
- [x] `decorateTerms` — nhận instance qua `onDecorated` và đăng ký lệnh.
- [x] `decorateTab` — thay tiêu đề một tab và kiểm tra thao tác đóng.
- [x] `decorateNotification` — thay nội dung một thông báo.
- [x] `decorateNotifications` — bọc danh sách thông báo.
- [x] `decorateTabs` — chỉnh thanh tab và kiểm tra chuyển tab.
- [x] `decorateTermGroup` — nhận đúng nhóm sau khi chia pane.
- [x] `decorateSplitPane` — bọc thanh chia và kiểm tra kéo thay đổi kích thước.
- [x] `getTermProps` — kiểm tra UID, props cha và props đầu ra.
- [x] `getTabProps` — sửa props của từng tab.
- [x] `getTabsProps` — sửa props của thanh tab.
- [x] `getTermGroupProps` — kiểm tra UID và props nhóm lồng nhau.

### Kết nối plugin Hyper với Zustand

- [x] `mapHyperTermState` — đối chiếu alias `mapHyperState` và props gốc.
- [x] `mapTermsState` — cập nhật đúng phiên đang focus.
- [x] `mapHeaderState` — phản ánh tiêu đề và tab đang chọn.
- [x] `mapNotificationsState` — đồng bộ danh sách thông báo.
- [x] `mapHyperTermDispatch` — đối chiếu alias `mapHyperDispatch` và action phát ra.
- [x] `mapTermsDispatch` — gọi lệnh trên đúng phiên.
- [x] `mapHeaderDispatch` — chuyển và đóng tab đúng một lần.
- [x] `mapNotificationsDispatch` — đóng đúng thông báo.

### Kiểm tra thêm ngoài 40 tên

- [x] Đối chiếu `onRendererUnload`, `decorateSearchBox`, `decorateStyleSheet`, `mapHyperState` và `mapHyperDispatch` tại nơi gọi. Thử cả trường hợp gói chỉ export một tên ngoài danh sách và trường hợp đi kèm hook đã khai báo.
- [x] Plugin bọc component phát sinh lỗi phải có đường phục hồi UI. Xác nhận phiên shell vẫn hoạt động sau khi vô hiệu hóa plugin lỗi.

## 5. Nghiệm thu bản đóng gói

Đã clone Hys vào thư mục tạm, áp dụng các thay đổi đang làm và cài lại dependency bằng `bun install --frozen-lockfile`. Checkout này không chứa thư mục nguồn `hyper/`. TypeScript, ESLint phần terminal, 30 bài thử frontend, 8 bài thử Rust và `bun run build --debug --bundles app` đều đạt. Bản HysChecks để chụp ảnh dùng riêng một lệnh lấy ảnh WebView trong bản sao thử. Bản Hys.app được build lại từ mã nguồn chính.

- [x] Chạy kiểm tra TypeScript, test giao diện, test Rust và build Tauri từ checkout Hys độc lập. Xác nhận đường dẫn runtime không phụ thuộc thư mục `hyper/` trên máy phát triển.
- [x] Trên máy Mac hiện tại, chạy bản đóng gói ngoài workspace bằng profile mới, kiểm tra cấu hình khởi tạo, mở lại với đường dẫn tiếng Việt và chạy chung các gói npm.
- [ ] So sánh từng gói thực tế với Hyper gốc bằng mẫu bên dưới. Mọi gói và hook bắt buộc phải đạt trước khi xác nhận tương thích.
- [x] Thử nâng cấp và quay lại phiên bản trước với bản sao cấu hình, kiểm tra plugin, theme và profile sau khi mở lại.

**Khởi động lần đầu trên máy hiện tại** — Đưa gói debug `HysFirstLaunch.app` ra thư mục tạm, dùng định danh thử riêng và đặt `PATH` chỉ gồm các thư mục hệ thống. Ứng dụng tạo `hyper.json` trùng từng byte với [cấu hình mặc định](../desktop/src/config/defaults.json). Zsh chạy tương tác trong PTY 140 × 44, nhận `TERM_PROGRAM=Hys` và `TERM=xterm-256color`. Mở lần hai với đối số tương đối `Kiểm tra` cho đúng thư mục. Profile giữ nguyên sau khi thoát.

Trên cùng bản đóng gói, chạy chung hai theme và `hyper-pane` từ bản sao thư mục npm. Giá trị cấu hình nền `rgba(30, 29, 64, 0.8)` và con trỏ `#FAD000` khớp trong cả 5 trạng thái. Hai nhãn pane hiện sau khi chia, chuyển thành ký hiệu phóng to, rồi trở lại khi khôi phục. Nạp lại plugin giữ nguyên UID của phiên đang chọn và cả hai nhãn.

**Màu nền trên màn hình** — Khi macOS bật hiệu ứng `dark`, Hys để nền WebView trong suốt để hiện lớp AppKit. Khi tắt hiệu ứng, Hys dùng lại màu nền trong cấu hình. Đã chạy `shades-of-purple-hyper` rồi `hyper-transparent-dynamic`, cùng phiên bản 1.2.0, và đo vùng trống 58 × 36 pixel ở mỗi cửa sổ trên cùng màn Dell P2422H. Cả Hyper 3.4.1 và Hys cho `#252525` khi đặt trên nền xám tối (sRGB 10%) và `#858585` trên nền xám sáng (sRGB 88%). Các mã trên là giá trị pixel theo profile màu của màn Dell.

**Hiệu ứng nền AppKit** — Dùng bản sao HysChecks có thêm bộ đo `NSVisualEffectView` mỗi 200 ms. Cửa sổ thử nằm trên cùng. Với `hyper-transparent-dynamic@1.2.0`, khi mở, nạp lại và bật lại gói, AppKit ghi nhận một lớp `Dark` kích thước 1020 × 680 điểm, kiểu hòa trộn `BehindWindow`. Khi tắt gói, lớp này biến mất và màu nền trở về `#1E1D40`. Phiên shell giữ cùng UID trong cả 8 lần đo.

[Phần xử lý trong Rust](../desktop/src-tauri/src/extensions.rs) chuyển `sidebar` thành vật liệu 7 và `window` thành 12. Trước khi sửa, cả hai đều thành 2 (`Dark`). Đã đo được 0 lớp sau từng lệnh gọi với chuỗi rỗng và `null`. [Quy ước setVibrancy của Electron](https://www.electronjs.org/docs/latest/api/base-window#winsetvibrancytype-macos)

**Nâng cấp và khôi phục trên macOS** — Thay gói debug `HysChecks.app` tại cùng đường dẫn theo thứ tự `0.1.13 → 0.1.14 → 0.1.13`. Bản thử `0.1.14` dùng mã đã sửa và số phiên bản đặt riêng khi build. Cả ba lần mở dùng chung bản sao cấu hình trong `com.2noscript.hys.checks`.

Cả ba lần đều chọn `work` (17 px), đọc được `personal` (13 px), áp dụng nền `#1E1D40` và con trỏ `#FAD000` của Shades of Purple, chạy đủ 8 bước của `hyper-pane`. Đối chiếu 18 tệp cấu hình và plugin sau từng lần cho kết quả giống từng byte với bản sao ban đầu. Sau khi quay lại bản cũ, dòng thử trong pane ẩn lại xuất hiện hai lần khi khôi phục bố cục.

| Gói và phiên bản | Hệ điều hành | Thao tác | Hyper gốc | Hys | Kết luận | Bằng chứng |
| --- | --- | --- | --- | --- | --- | --- |
| 1. `shades-of-purple-hyper@1.2.0` (npm) | macOS | `decorateConfig` | Hyper 3.4.1, nền tím và con trỏ vàng | Nền tím, con trỏ vàng | Đạt ca màu | `#1E1D40`, `#FAD000` |
| 2. `hyper-transparent-dynamic@1.2.0` (npm) | macOS | `decorateConfig`, `onWindow` | Hyper 3.4.1, alpha 0,8 | Nền xám thay đổi theo nội dung phía sau | Khớp màu nền trên hai mẫu sáng và tối, đạt ca vòng đời lớp AppKit | `parse-color`, `color-convert`, `setVibrancy("dark")` |
| 3. `hyper-pane@2.1.5` (npm) | macOS | Chia pane, đổi focus, phóng to, khôi phục | Mã Hyper với React 18.2.0 trong jsdom | WebView React 19.2.8 | Đạt 8 trạng thái đã thử | Xem mục 3.1 |
| Plugin React thử nghiệm | macOS | Bọc tab và thông báo | Đối chiếu mã | Đạt khi render React | Đã kiểm tra thêm Header và Terms trên WebView | Đúng tiêu đề, tab đang chọn và callback đóng |
| Plugin phiên shell thử nghiệm | macOS | Tạo phiên, nhập, thoát | Đối chiếu mã | Đạt ca PTY | Tương thích một phần | Đã thử lớp Session, API node-pty trực tiếp còn thiếu |

**Mốc hoàn tất** — Người dùng mở Hys, nhập cấu hình Hyper, cài đúng các gói đang dùng và thực hiện lại công việc hằng ngày. Ghi kết luận theo phiên bản Hyper, danh sách gói và hệ điều hành đã kiểm tra.
