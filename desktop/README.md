# Hys Desktop

Hys opens a terminal using Tauri, a Rust PTY, React, xterm and Zustand. Run these commands from the repository root.

```sh
bun install
bun run dev
```

On macOS, use `⌘T` for a tab, `⌘D` for a split to the right, `⇧⌘D` for a split below and `⌘W` to close the current pane. Choose **Window → Move Tab Left** or **Move Tab Right** to reorder the active tab with its panes. Use `⌘F` to search and `Esc` to return to the shell.

Choose a profile under **Shell** on macOS or **File** on Windows and Linux to open a tab, window or split. Right-click the terminal for editing and shell commands. With `quickEdit` enabled, right-click copies the selection or pastes when the selection is empty.

The desktop executable accepts directory paths and `ssh://user@host:port` URLs. Each opens its own tab. For example, from the repository root after a macOS debug build, run `open -a "$PWD/desktop/src-tauri/target/debug/bundle/macos/Hys.app" "$PWD"` to open the project directory. Hys passes the directory directly to the PTY and sends SSH commands after the new shell produces its first output.

Click the gear or press ⌘, to open **Settings**. In **General**, choose **Open hys.json** to edit `hys.json` in `~/Library/Application Support/com.2noscript.hys/`. Select **Plugins → Manage Plugins & Themes…** (⇧⌘U) to preview a public GitHub repository or a local folder. Enter `2noScript/hys-plugins` and choose **Browse repo** to select a script or theme. Preview and install the package. Open **Settings → Plugins** to toggle scripts, themes and imported plugins. Enabling a theme replaces the active one. Scripts execute JavaScript inside the WebView with access to terminal sessions. Install code you trust.

A single [plugin catalog](https://github.com/2noScript/hys-plugins/blob/main/plugin.json) can publish multiple packages. The CLI reads each item’s kind.

```sh
hys plugin list 2noScript/hys-plugins
hys plugin add 2noScript/hys-plugins --name hys-status
hys plugin add 2noScript/hys-plugins --name hys-midnight
hys theme use 2noScript/hys-plugins --name hys-midnight
```

The CLI and app share `hys.json` and `hys.lock`. Run `hys config path` to find the profile, `hys sync --locked` to restore pinned versions, or `hys rollback` to undo the last change. See the [CLI setup, plugin examples and API](../docs/hys-extensions.md).

On first launch with a previous Hys profile, choose **General → Previous Hys settings → Import** or **Start fresh**. Migration backs up Hys's own `hyper.json` to `hyper.before-hys.json`. The optional compatibility adapter uses packages in Hys's `plugins/node_modules` and `plugins/local`. Manage those lists under `compatibility` in `hys.json`. **Sync legacy npm** runs npm with `--ignore-scripts`.

Choose **Hys → Hys Releases…** for manual desktop updates from [2noScript/hys](https://github.com/2noScript/hys/releases).
