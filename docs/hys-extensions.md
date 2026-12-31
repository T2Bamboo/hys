# Thiết kế hệ thống plugin Hys

Một tác giả quản lý nhiều script và theme trong một repo GitHub công khai. Người dùng chọn gói bằng `--name`. Hys đọc `items[].kind`, tải riêng tệp đầu vào và lưu phiên bản cho từng gói. Kho đang dùng là [2noScript/hys-plugins](https://github.com/2noScript/hys-plugins).

## 1. Cài đặt và quản lý

```sh
hys plugin list 2noScript/hys-plugins
hys preview 2noScript/hys-plugins --name hys-status
hys plugin add 2noScript/hys-plugins --name hys-status
hys plugin add 2noScript/hys-plugins --name hys-midnight
hys theme use 2noScript/hys-plugins --name hys-midnight
hys plugin list
```

Trong **Settings ⚙ → Plugins** hoặc **Plugins → Manage Plugins & Themes…** (⇧⌘U), nhập `2noScript/hys-plugins`, chọn **Browse repo** rồi **Preview → Install** ở gói muốn dùng. Có thể nhập thẳng ID vào ô **Plugin ID**. Script được bật sau khi cài. Dùng công tắc trong **Scripts**, **Themes** hoặc **Legacy plugins** để bật, tắt từng gói. Bật theme mới sẽ thay thế theme hiện tại. Tắt theme đang dùng để quay lại giao diện mặc định. Thử lệnh **Plugins → status.show** để xem thông báo.

| Thao tác | Lệnh |
| --- | --- |
| Liệt kê gói của tác giả ở một tag | `hys plugin list 2noScript/hys-plugins --ref v1.0.0` |
| Liệt kê gói trên máy | `hys plugin list` |
| Tắt hoặc bật lại script | `hys plugin disable 2noScript/hys-plugins --name hys-status` hoặc `enable` |
| Cập nhật đúng một gói | `hys plugin update 2noScript/hys-plugins --name hys-midnight` |
| Cập nhật tất cả gói đã cài | `hys plugin update` |
| Gỡ đúng một gói | `hys plugin remove 2noScript/hys-plugins --name hys-status` |
| Dùng lại giao diện mặc định | `hys theme use default` |
| Khôi phục theo bản khóa | `hys sync --locked` |
| Hoàn tác lần thay đổi gần nhất | `hys rollback` |

Dùng `hys script` hoặc `hys theme` để giới hạn thao tác theo loại gói. CLI xuất JSON cho lệnh quản lý, ghi lỗi ra stderr và trả mã 1 khi thất bại.

## 2. Repo của tác giả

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

Hys dùng mô hình danh mục gồm thông tin tác giả ở cấp repo và danh sách `items` như trong [manifest Script-Frame](https://github.com/Script-Frame/sframe-plugin-character/blob/main/plugin.json). Hys bổ sung phiên bản từng gói để tác giả có thể phát hành một script độc lập với các theme. [Manifest Hys đang dùng](https://github.com/2noScript/hys-plugins/blob/main/plugin.json)

```json
{
  "manifest_version": 2,
  "id": "2noscript.hys-plugins",
  "name": "Hys Plugins",
  "description": "Scripts and themes for Hys Terminal",
  "version": "1.0.0",
  "kind": "plugins_pack",
  "api_version": 1,
  "repository": "https://github.com/2noScript/hys-plugins",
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

## 3. Kiến trúc và luồng dữ liệu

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

## 4. Cấu hình và lưu trữ

Định danh đầy đủ là `owner/repo#id`. Hai tác giả cùng đặt tên `status` có hai bản cài riêng. Cùng một tác giả có thể khóa hai gói tại hai commit khác nhau. `hys plugin remove 2noScript/hys-plugins#hys-status` tương đương dùng `--name hys-status`.

```json
{
  "schemaVersion": 1,
  "settings": {"fontFamily":"Menlo","fontSize":14},
  "profiles": [{"name":"default","settings":{}}],
  "defaultProfile": "default",
  "keymaps": {"status.show":"command+shift+i"},
  "plugins": [{"repo":"2noscript/hys-plugins","name":"hys-status","enabled":true}],
  "themes": [{"repo":"2noscript/hys-plugins","name":"hys-midnight","enabled":true}],
  "theme": "2noscript/hys-plugins#hys-midnight"
}
```

Trong `hys.json`, `name` lưu giá trị `items[].id`. Hai mảng `plugins` và `themes` giữ cấu trúc tương thích với bản Hys trước. Cài bằng CLI hoặc giao diện sẽ tự đưa gói vào mảng tương ứng.

| Đường dẫn trong thư mục cấu hình | Chức năng |
| --- | --- |
| `hys.json` | Thiết lập, profile, phím tắt và nguồn gói |
| `hys.lock` | Mỗi ID đầy đủ ánh xạ tới commit, ref, manifest đã chuẩn hóa, SHA-256 manifest và entry |
| `extensions/<owner>/<repo>/packages/<id>/<sha>/` | Bản cài theo commit, mở được ngoại tuyến |
| `extensions/<owner>/<repo>/<sha>/` | Bản cài của repo một gói |
| `extensions/local/<id>/` | Gói đang phát triển trên máy |
| `hys.previous.json` | Bản sao trước thao tác gần nhất |

`hys sync` tải nguồn mới và tận dụng bản khóa khớp ref. `hys sync --locked` yêu cầu khóa phù hợp, chỉ tải lại theo commit khi thiếu tệp hoặc sai SHA-256. `update` tra lại nguồn. Bỏ `--ref` để theo nhánh mặc định khi cập nhật. Dùng `--ref v1.0.0` để ghim tag của repo, có thể đặt tag theo tên gói như `hys-status-v1.0.1`. Muốn chuyển tag, chạy lại `add` cho ID đó với ref mới.

## 5. API khi chạy

### Script

```js
exports.activate = hys => {
  return hys.commands.register('status.show', () => {
    hys.notify('Hys Status', 'Plugin đang hoạt động')
  })
}
```

Hys gọi `activate` đồng bộ trong WebView. Hàm có thể trả về một hàm dọn dẹp. `commands.register` yêu cầu tên lệnh có dấu chấm và trả về hàm hủy đăng ký. Tên lệnh dùng chung trong cửa sổ, vì thế tác giả nên đặt tiền tố riêng. Đăng ký trùng làm kích hoạt thất bại. Script chạy trong WebView có thể truy cập phiên terminal. Chỉ cài script từ nguồn bạn tin cậy.

### Theme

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

Theme chỉ chứa JSON. Màu dùng HEX 3, 4, 6 hoặc 8 ký tự sau dấu #. Hỗ trợ thêm `cursorAccentColor`, màu ANSI trong [cấu hình mặc định](../desktop/src/config/defaults.json) và `vibrancy` trên macOS với `dark`, `light`, `sidebar` hoặc `window`. Thứ tự ưu tiên tăng dần là mặc định Hys → theme → settings người dùng → profile → các hook tương thích đang hoạt động. Hys cập nhật xterm trên phiên PTY hiện có.

## 6. Phát triển trên macOS và tương thích

Từ gốc Hys, chạy `bun install` và `bun run build --debug --bundles app`. Tạo liên kết CLI khi cài lần đầu và tải mã nguồn kho plugin khi cần chỉnh sửa.

```sh
mkdir -p "$HOME/.local/bin"
ln -s "$PWD/desktop/src-tauri/target/debug/bundle/macos/Hys.app/Contents/MacOS/hys" "$HOME/.local/bin/hys"
git clone https://github.com/2noScript/hys-plugins.git plugins
hys config path
```

Thư mục `plugins/` là một checkout Git riêng. Dùng `git -C plugins status` để xem thay đổi của kho. Đặt `HYS_CONFIG_DIR` thành đường dẫn tuyệt đối để thử CLI và ứng dụng với cùng một cấu hình riêng. Trên macOS, thư mục mặc định là `~/Library/Application Support/com.2noscript.hys/`.

Repo cũ chứa `hys-extension.json` ở gốc vẫn cài được khi bỏ `--name`. Hys đọc `kind: "plugin"` cũ thành `script`. Một gói local dùng thư mục `extensions/local/<id>` với `hys-extension.json` và tệp entry bên cạnh, cài bằng `hys plugin add local:<id>`. Ví dụ manifest đơn lẻ cho script

```json
{"apiVersion":1,"kind":"script","name":"Hys Status","version":"1.0.1","entry":"dist/index.cjs"}
```

Nếu đã cài Hys Status từ repo riêng, tắt bản đó bằng `hys plugin disable 2noScript/hys-status` trước khi cài bản trong kho chung để tránh trùng lệnh `status.show`. Chọn theme trong kho mới bằng `theme use`. Các gói đã ghim vào repo cũ giữ nguyên nguồn tới khi người dùng chuyển.

### Chuyển từ bản đang dùng

- **Start fresh** ghi lựa chọn dùng cấu hình sạch. Hys chỉ kiểm tra sự tồn tại của `hyper.json` bên trong thư mục Hys khi xét chuyển cấu hình. Hys chạy độc lập với ứng dụng Hyper, `~/.hyper.js` và kho plugin bên ngoài.
- **General → Previous Hys settings → Import** hoặc `hys migrate` dùng khi cấu hình Hys còn mặc định. Hys sao lưu thành `hyper.before-hys.json`, chuyển profile, shell, font, phím tắt và các thiết lập riêng. Những giá trị trùng mặc định được kế thừa để theme có thể cấp màu. Có thể dùng **Undo last change** ngay sau khi chuyển.
- Các gói đã có trong thư mục Hys được khai báo tại `compatibility.plugins`, `compatibility.localPlugins` và `compatibility.disabledPlugins`. Tùy chọn **Sync legacy npm** cài lại danh sách npm của Hys với `--ignore-scripts`. Nếu trước đây chỉ cài trong Hyper, kiểm tra thông báo thiếu gói trước khi đồng bộ. Xóa mục `compatibility` để ngừng nạp toàn bộ gói cũ.
- Khi chuyển, Hys nhận diện `shades-of-purple-hyper` và `hyper-transparent-dynamic` trong `compatibility.themePlugins`. Chọn theme Hys sẽ tạm ngưng những gói trong danh sách này. Dùng `hys theme use default` để khôi phục. Có thể thêm tên các plugin giao diện cũ khác vào danh sách đó.

## 7. Checklist triển khai

### Hợp đồng giữa CLI, Rust và WebView

| Tình huống | Hành vi cần đạt |
| --- | --- |
| Cài từ menu | Xem trước nguồn, phiên bản, commit và loại gói. Chỉ nạp mã sau khi người dùng chọn cài |
| Cài từ CLI | Lệnh add, sync hoặc update là yêu cầu tải. In kết quả và mã lỗi phù hợp cho script |
| Mở Hys ngoại tuyến | Đọc hys.json và bản đã khóa. Dùng cấu hình mặc định khi chưa chọn theme |
| Sửa cấu hình ở hai nơi | Khóa ghi theo thư mục Hys, so sánh trạng thái lúc chuẩn bị với trạng thái lúc lưu |
| Thiếu gói hoặc tệp bị thay đổi | Báo chính xác tên gói, giữ shell dùng được, cho phép sửa bằng sync |
| Hoàn tác | Khôi phục cấu hình cùng phiên bản đã khóa trước lần đổi gần nhất |
| Chuyển bản cũ | Chỉ đọc tệp của phiên bản Hys trước khi chọn chuyển, giữ một bản sao để đối chiếu |

### Kiểm thử trên macOS

- [x] Mở **Browse repo** trong Hys.app, chọn Hys Midnight trong danh mục trên GitHub và xem trước màu nền.

- [x] Duyệt danh mục `2noScript/hys-plugins`, cài riêng hai item, đối chiếu từng entry với commit công khai và thử gỡ rồi hoàn tác.
- [x] Chặn mạng cho Hys.app và kiểm tra `status.show` cùng nền Midnight `#252525` từ hai item thuộc cùng repo.
- [x] Thử ID trùng, đường dẫn sai, thiếu tên, loại gói sai và cập nhật một gói độc lập trong kiểm thử Rust.

- [x] Cấu hình `hys.json`, CLI và ứng dụng cùng dùng một thư mục. Mở thư mục hoặc SSH vẫn đi qua luồng mở terminal.
- [x] Chuyển cấu hình một lần trên bản sao dữ liệu Hys. Đọc được cả hai plugin giao diện phiên bản 1.2.0 từ thư mục ứng dụng.
- [x] Cài plugin, xem trước theme local trong hộp thoại Preview và đổi qua lại giữa Hys Midnight với giao diện đã chuyển trong ứng dụng macOS. PID của shell giữ nguyên.
- [x] Kiểm thử lệnh, hủy đăng ký, nạp lại, kích hoạt lỗi, ưu tiên màu và profile, Telex, tab, pane.
- [x] Kiểm thử phản hồi GitHub mô phỏng với hai gói mẫu. Kiểm tra khóa commit, đọc offline, thay đổi tệp, tải lại, cập nhật, xung đột khi ghi, phục hồi và hoàn tác.
- [x] Kiểm tra GitHub thật bằng `hys preview octocat/Hello-World`. Hys tìm được commit và báo HTTP 404 khi thiếu manifest.
- [x] Cài và cập nhật cả hai repo công khai qua CLI, đối chiếu commit và nội dung với mã nguồn. Khởi động lại CLI và chạy `sync --locked` khi chặn mạng cho tiến trình thử.
- [x] Nâng cấp Hys Status từ `1.0.0` (`plugin`) lên `1.0.1` (`script`), hoàn tác và cài lại theo tag. Kiểm tra cả `hys plugin list` và `hys script list`.
- [x] Mở Hys.app khi chặn mạng cho tiến trình thử. Hộp thoại hiển thị đúng hai nhóm Scripts và Themes. Lệnh `status.show` hiện thông báo và Midnight áp dụng nền `#252525`.
- [ ] Kiểm tra phản hồi khi GitHub giới hạn yêu cầu.

### Mã nguồn

- [Lệnh CLI](../desktop/src-tauri/src/extensions/cli.rs), [quản lý gói và chuyển cấu hình](../desktop/src-tauri/src/extensions/manager.rs), [GitHub](../desktop/src-tauri/src/extensions/github.rs), [danh mục](../desktop/src-tauri/src/extensions/catalog.rs), [manifest](../desktop/src-tauri/src/extensions/package.rs), [lưu trữ](../desktop/src-tauri/src/extensions/store.rs).
- [Giao diện quản lý](../desktop/src/components/settings/plugin-settings.tsx), [cấu hình](../desktop/src/config/config.ts), [API plugin](../desktop/src/plugins/api.ts), [bộ nạp tương thích](../desktop/src/plugins/loader.ts).
- [Kiểm thử Rust](../desktop/src-tauri/src/extensions/tests/native.rs), [kiểm thử WebView và plugin](../desktop/src/tests/runtime.test.ts).
