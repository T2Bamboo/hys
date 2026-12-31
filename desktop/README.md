# Hys Desktop

Hys opens a terminal using Tauri, a Rust PTY, React, xterm and Zustand. Run these commands from the repository root.

```sh
bun install
bun run dev
```

On macOS, use `⌘T` for a tab, `⌘D` for a split to the right, `⇧⌘D` for a split below and `⌘W` to close the current pane. Choose **Window → Move Tab Left** or **Move Tab Right** to reorder the active tab with its panes. Use `⌘F` to search and `Esc` to return to the shell.

Choose a profile under **Shell** on macOS or **File** on Windows and Linux to open a tab, window or split. Right-click the terminal for editing and shell commands. With `quickEdit` enabled, right-click copies the selection or pastes when the selection is empty.

The desktop executable accepts directory paths and `ssh://user@host:port` URLs. Each opens its own tab. For example, from the repository root after a macOS debug build, run `open -a "$PWD/desktop/src-tauri/target/debug/bundle/macos/Hys.app" "$PWD"` to open the project directory. Hys passes the directory directly to the PTY and sends SSH commands after the new shell produces its first output.

Click the gear or press ⌘, to open **Settings**. In **General → Workspace**, use **Choose folder…** to set the starting directory for new windows or **Reset** to use your home directory. Explicit launch paths and profile-specific folders take priority. Tabs and splits inherit the active directory for the same profile when `preserveCWD` is enabled. Choose **Open hys.json** to edit `hys.json` in `~/Library/Application Support/com.2noscript.hys/`. Select **Plugins → Manage Plugins & Themes…** (⇧⌘U) to preview a public GitHub repository or a local folder. Enter `T2Bamboo/hys-plugins` and choose **Browse repo** to select a script or theme. Preview and install the package. Open **Settings → Plugins** to toggle scripts and themes. Enabling a theme replaces the active one. Scripts execute JavaScript inside the WebView with access to terminal sessions. Install code you trust.

A single [plugin catalog](https://github.com/T2Bamboo/hys-plugins/blob/main/plugin.json) can publish multiple packages. The CLI reads each item’s kind.

```sh
hys plugin list T2Bamboo/hys-plugins
hys plugin add T2Bamboo/hys-plugins --name hys-status
hys plugin add T2Bamboo/hys-plugins --name hys-midnight
hys theme use T2Bamboo/hys-plugins --name hys-midnight
```

The CLI and app share `hys.json` and `hys.lock`. Run `hys config path` to find the profile, `hys sync --locked` to restore pinned versions, or `hys rollback` to undo the last change. See the [CLI setup](../docs/cli/README.md), [plugin examples and API](../docs/plugins/README.md) or [full documentation](../docs/README.md).

Choose **Hys → Hys Releases…** for manual desktop updates from [T2Bamboo/hys](https://github.com/T2Bamboo/hys/releases).
