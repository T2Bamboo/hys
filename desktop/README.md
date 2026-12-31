# Hys Desktop

Hys opens a terminal using Tauri, a Rust PTY, React, xterm and Zustand. Run these commands from the repository root.

```sh
bun install
bun run dev
```

On macOS, use `⌘T` for a tab, `⌘D` for a split to the right, `⇧⌘D` for a split below and `⌘W` to close the current pane. Choose **Window → Move Tab Left** or **Move Tab Right** to reorder the active tab with its panes. Use `⌘F` to search and `Esc` to return to the shell.

Choose a profile under **Shell** on macOS or **File** on Windows and Linux to open a tab, window or split. Right-click the terminal for editing and shell commands. With `quickEdit` enabled, right-click copies the selection or pastes when the selection is empty.

The desktop executable accepts directory paths and `ssh://user@host:port` URLs. Each opens its own tab. For example, from the repository root after a macOS debug build, run `open -a "$PWD/desktop/src-tauri/target/debug/bundle/macos/Hys.app" "$PWD"` to open the project directory. Hys passes the directory directly to the PTY and sends SSH commands after the new shell produces its first output.

Choose **Plugins → Import Hyper Settings & Plugins** to import `hyper.json` or a static `.hyper.js` object. Hys saves the previous settings as `hyper.before-import.json`. The macOS configuration directory is `~/Library/Application Support/com.2noscript.hys/`.

Use **Hys → Settings…** to edit `hyper.json`. List npm packages in `plugins` and local directories in `localPlugins`. **Plugins → Local Plugins** opens the local directory. After import, Hys also looks for missing packages in Hyper's plugin directory. **Reload Plugins** reloads the code in the current window.

- Pin a version with `name@1.2.0` or Hyper's `name#1.2.0`. Put bare package names in the top-level `disabledPlugins` array to skip npm or local plugins while keeping their order. Remove a name from that array to enable it again.
- Choose **Plugins → Install / Update Plugins** (`⇧⌘U` on macOS) to sync the npm directory with `plugins`. Removing an entry and running the command removes it from the requested packages. An empty list clears the active npm directory. Local plugins live in a separate folder.
- Hys runs npm with `--ignore-scripts`. On macOS it also looks for npm under Homebrew and nvm. Hys checks active modules, keymaps and profiles before switching versions. A failed check leaves the previous npm installation active, including after restart.

Load trusted plugins only. CommonJS plugins run inside the terminal WebView with access to shell input and output. Hys provides selected Hyper and Electron APIs. Native Node modules, arbitrary Node APIs and executable configuration scripts require porting. See the [compatibility checklist](../docs/hyper-plugins-themes.md).

Choose **Hys → Hys Releases…** for manual desktop updates from [2noScript/hys](https://github.com/2noScript/hys/releases).
