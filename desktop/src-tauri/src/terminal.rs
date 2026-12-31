use crate::extensions;
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    env,
    io::{Read, Write},
    path::PathBuf,
    sync::{Arc, Mutex},
    thread,
};
use tauri::{ipc::Channel, Manager, WebviewWindow};
use uuid::Uuid;

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct Options {
    shell: String,
    shell_args: Option<Vec<String>>,
    cwd: String,
    env: HashMap<String, String>,
    cols: u16,
    rows: u16,
    uid: String,
}

struct Session {
    master: Box<dyn MasterPty + Send>,
    writer: Arc<Mutex<Box<dyn Write + Send>>>,
    child: Box<dyn Child + Send + Sync>,
}

impl Drop for Session {
    fn drop(&mut self) {
        if let Ok(None) = self.child.try_wait() {
            let _ = self.child.kill();
        }
        let _ = self.child.wait();
    }
}

#[derive(Default, Clone)]
struct Sessions(Arc<Mutex<HashMap<(String, String), Session>>>);

// Keep launch requests until the terminal WebView (possibly created by a
// window decorator) has registered its listeners.
#[derive(Default)]
struct OpenRequests {
    pending: Vec<String>,
    #[cfg(target_os = "macos")]
    focused: Option<String>,
}

#[tauri::command]
fn terminal_take_requests(requests: tauri::State<Mutex<OpenRequests>>) -> Vec<String> {
    std::mem::take(&mut requests.lock().unwrap().pending)
}

#[tauri::command]
async fn terminal_directory(path: String) -> Result<PathBuf, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let directory = std::path::absolute(&path).map_err(|e| e.to_string())?;
        if !directory.is_dir() {
            return Err(format!("Not a directory: {path}"));
        }
        Ok(directory)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(target_os = "macos")]
fn open_urls(app: &tauri::AppHandle, urls: Vec<tauri::Url>) {
    use tauri::Emitter;
    let targets = urls.into_iter().filter_map(|url| match url.scheme() {
        "file" => url.to_file_path().ok()?.into_os_string().into_string().ok(),
        "ssh" => Some(url.to_string()),
        _ => None,
    });
    let focused = {
        let state = app.state::<Mutex<OpenRequests>>();
        let mut requests = state.lock().unwrap();
        requests.pending.extend(targets);
        requests.focused.clone()
    };
    // Finder often has focus when the user asks Hys to open a folder.
    let window = focused
        .and_then(|label| app.get_webview_window(&label))
        .or_else(|| app.webview_windows().into_values().next());
    if let Some(window) = window {
        let _ = window.set_focus();
        let _ = app.emit_to(window.label(), "terminal-open-request", ());
    }
}

impl Sessions {
    fn close(&self, owner: &str, uid: &str) {
        let session = self.0.lock().unwrap().remove(&(owner.into(), uid.into()));
        drop(session);
    }

    fn clear(&self, owner: Option<&str>) {
        let mut sessions = self.0.lock().unwrap();
        let removed: Vec<_> = sessions
            .extract_if(|(label, _), _| owner.is_none_or(|name| name == label))
            .collect();
        drop(sessions);
        drop(removed);
    }
}

fn current_dir(pid: u32) -> Option<PathBuf> {
    #[cfg(target_os = "linux")]
    return std::fs::read_link(format!("/proc/{pid}/cwd")).ok();
    #[cfg(target_os = "macos")]
    {
        let output = std::process::Command::new("/usr/sbin/lsof")
            .args(["-a", "-p", &pid.to_string(), "-d", "cwd", "-Fn"])
            .output()
            .ok()?;
        let paths = String::from_utf8(output.stdout).ok()?;
        paths
            .lines()
            .find_map(|line| line.strip_prefix('n').map(PathBuf::from))
    }
    #[cfg(not(any(target_os = "linux", target_os = "macos")))]
    {
        let _ = pid;
        None
    }
}

fn size(cols: u16, rows: u16) -> PtySize {
    PtySize {
        cols: cols.max(2),
        rows: rows.max(1),
        ..Default::default()
    }
}

fn spawn(
    options: &Options,
    cwd: PathBuf,
) -> Result<(Session, Box<dyn Read + Send>, String), String> {
    let default_shell = if cfg!(windows) {
        env::var("COMSPEC").unwrap_or_else(|_| "cmd.exe".into())
    } else {
        env::var("SHELL").unwrap_or_else(|_| "/bin/sh".into())
    };
    let shell = if options.shell.is_empty() {
        default_shell
    } else {
        options.shell.clone()
    };
    let mut command = CommandBuilder::new(&shell);
    if let Some(args) = &options.shell_args {
        command.args(args);
    } else if !cfg!(windows) {
        command.arg("-l");
    }
    command.cwd(cwd);
    for (key, value) in &options.env {
        command.env(key, value);
    }
    let pty = native_pty_system()
        .openpty(size(options.cols, options.rows))
        .map_err(|e| e.to_string())?;
    let reader = pty.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pty.master.take_writer().map_err(|e| e.to_string())?;
    let child = pty
        .slave
        .spawn_command(command)
        .map_err(|e| e.to_string())?;
    Ok((
        Session {
            master: pty.master,
            writer: Arc::new(Mutex::new(writer)),
            child,
        },
        reader,
        shell,
    ))
}

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "lowercase")]
enum Event {
    Ready {
        uid: String,
        pid: Option<u32>,
        shell: String,
    },
    Data {
        data: Vec<u8>,
    },
    Exit,
}

#[derive(Serialize)]
struct SessionContext {
    uid: String,
    cwd: PathBuf,
    env: HashMap<String, String>,
}

fn resolve_cwd(inherited: Option<PathBuf>, configured: &str, home: PathBuf) -> PathBuf {
    inherited
        .into_iter()
        .chain([PathBuf::from(configured)])
        .find(|path| path.is_absolute() && path.is_dir())
        .unwrap_or(home)
}

// Hyper passes the resolved directory and session ID to decorators before spawning.
#[tauri::command]
async fn terminal_context(
    window: WebviewWindow,
    state: tauri::State<'_, Sessions>,
    inherit_from: Option<String>,
    cwd: String,
) -> Result<SessionContext, String> {
    let pid = inherit_from.and_then(|uid| {
        state
            .0
            .lock()
            .unwrap()
            .get(&(window.label().into(), uid))?
            .child
            .process_id()
    });
    let home = window.path().home_dir().map_err(|e| e.to_string())?;
    let cwd = tauri::async_runtime::spawn_blocking(move || {
        resolve_cwd(pid.and_then(current_dir), &cwd, home)
    })
    .await
    .map_err(|e| e.to_string())?;
    let mut env = HashMap::from([
        ("TERM".into(), "xterm-256color".into()),
        ("COLORTERM".into(), "truecolor".into()),
        ("TERM_PROGRAM".into(), "Hys".into()),
        (
            "TERM_PROGRAM_VERSION".into(),
            env!("CARGO_PKG_VERSION").into(),
        ),
    ]);
    for key in ["PATH", "LANG", "SHELL", "HOME"] {
        if let Ok(value) = env::var(key) {
            env.insert(key.into(), value);
        }
    }
    Ok(SessionContext {
        uid: Uuid::new_v4().to_string(),
        cwd,
        env,
    })
}

#[tauri::command]
fn terminal_open(
    window: WebviewWindow,
    state: tauri::State<Sessions>,
    options: Options,
    events: Channel<Event>,
) -> Result<(), String> {
    let owner = window.label().to_string();
    let uid = Uuid::parse_str(&options.uid)
        .map_err(|e| e.to_string())?
        .to_string();
    let cwd = resolve_cwd(
        None,
        &options.cwd,
        window.path().home_dir().map_err(|e| e.to_string())?,
    );
    let (session, mut reader, shell) = spawn(&options, cwd)?;
    let pid = session.child.process_id();
    let sessions = state.inner().clone();
    {
        let mut active = sessions.0.lock().unwrap();
        let key = (owner.clone(), uid.clone());
        if active.contains_key(&key) {
            return Err("Duplicate session ID".into());
        }
        active.insert(key, session);
    }
    // Send metadata first on the same channel so even a one-line shell cannot outrun the renderer.
    if let Err(error) = events.send(Event::Ready {
        uid: uid.clone(),
        pid,
        shell,
    }) {
        sessions.close(&owner, &uid);
        return Err(error.to_string());
    }
    thread::spawn(move || {
        let mut buf = [0; 16384];
        loop {
            match reader.read(&mut buf) {
                Ok(0) => break,
                Ok(len) => {
                    if events
                        .send(Event::Data {
                            data: buf[..len].to_vec(),
                        })
                        .is_err()
                    {
                        break;
                    }
                }
                Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
                Err(_) => break,
            }
        }
        sessions.close(&owner, &uid);
        let _ = events.send(Event::Exit);
    });
    Ok(())
}

#[tauri::command]
async fn terminal_write(
    window: WebviewWindow,
    state: tauri::State<'_, Sessions>,
    uid: String,
    data: String,
) -> Result<(), String> {
    let writer = state
        .0
        .lock()
        .unwrap()
        .get(&(window.label().into(), uid))
        .ok_or("Session closed")?
        .writer
        .clone();
    tauri::async_runtime::spawn_blocking(move || {
        writer
            .lock()
            .unwrap()
            .write_all(data.as_bytes())
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn terminal_resize(
    window: WebviewWindow,
    state: tauri::State<Sessions>,
    uid: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    let sessions = state.0.lock().unwrap();
    let session = sessions
        .get(&(window.label().into(), uid))
        .ok_or("Session closed")?;
    session
        .master
        .resize(size(cols, rows))
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn terminal_close(window: WebviewWindow, state: tauri::State<Sessions>, uid: String) {
    state.close(window.label(), &uid);
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct WindowOptions {
    title: String,
    width: f64,
    height: f64,
    resizable: bool,
    always_on_top: bool,
}

#[tauri::command]
fn terminal_window_defaults(app: tauri::AppHandle) -> WindowOptions {
    let config = &app.config().app.windows[0];
    WindowOptions {
        title: config.title.clone(),
        width: config.width,
        height: config.height,
        resizable: config.resizable,
        always_on_top: config.always_on_top,
    }
}

#[tauri::command]
async fn terminal_window(
    window: WebviewWindow,
    profile: Option<String>,
    uid: String,
    options: WindowOptions,
    replace_launcher: bool,
    warnings: Vec<String>,
) -> Result<(), String> {
    let app = window.app_handle();
    let mut config = app.config().app.windows[0].clone();
    // The native label is unique even if a plugin assigns a constant Hyper UID.
    config.label = format!("terminal-{}", Uuid::new_v4());
    config.visible = true;
    config.title = options.title;
    config.width = options.width;
    config.height = options.height;
    config.resizable = options.resizable;
    config.always_on_top = options.always_on_top;
    let mut url = tauri::Url::parse("https://localhost/index.html").unwrap();
    url.query_pairs_mut().append_pair("uid", &uid);
    if let Some(profile) = profile {
        url.query_pairs_mut().append_pair("profile", &profile);
    }
    for warning in warnings {
        url.query_pairs_mut().append_pair("windowWarning", &warning);
    }
    config.url = tauri::WebviewUrl::App(url.as_str()["https://localhost/".len()..].into());
    let terminal = tauri::WebviewWindowBuilder::from_config(app, &config)
        .and_then(|builder| builder.build())
        .map_err(|e| e.to_string())?;
    if replace_launcher && window.label() == "main" {
        let _ = window.destroy();
    }
    let _ = terminal.set_focus();
    Ok(())
}

pub fn run() {
    // The first WebView either becomes the terminal or prepares plugin options
    // for a dedicated native window.
    let mut context = tauri::generate_context!();
    context.config_mut().app.windows[0].visible = false;
    let requests = OpenRequests {
        pending: env::args()
            .skip(1)
            .filter(|arg| !arg.is_empty() && !arg.starts_with('-'))
            .collect(),
        ..Default::default()
    };
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(Sessions::default())
        .manage(Mutex::new(requests))
        .on_page_load(|view, payload| {
            if matches!(payload.event(), tauri::webview::PageLoadEvent::Started) {
                view.state::<Sessions>().clear(Some(view.label()));
                // A full reload replaces the plugin host but keeps the native window.
                #[cfg(target_os = "macos")]
                let _ = view.window().set_effects(None);
            }
        })
        .on_window_event(|window, event| {
            #[cfg(target_os = "macos")]
            match event {
                tauri::WindowEvent::Focused(true) => {
                    let state = window.state::<Mutex<OpenRequests>>();
                    state.lock().unwrap().focused = Some(window.label().into());
                }
                tauri::WindowEvent::CloseRequested { api, .. }
                    if window.webview_windows().len() == 1 =>
                {
                    // Keep the last WebView alive until the event loop exits. WebKit
                    // can still have pending layout callbacks during window teardown.
                    api.prevent_close();
                    window.app_handle().exit(0);
                }
                _ => {}
            }
            if matches!(event, tauri::WindowEvent::Destroyed) {
                window.state::<Sessions>().clear(Some(window.label()));
            }
        })
        .invoke_handler(tauri::generate_handler![
            terminal_take_requests,
            terminal_directory,
            terminal_context,
            terminal_open,
            terminal_write,
            terminal_resize,
            terminal_close,
            terminal_window_defaults,
            terminal_window,
            extensions::hys_config,
            extensions::open_config,
            extensions::extension_action,
            extensions::recover_extensions,
            extensions::vibrancy,
            extensions::install_plugins,
            extensions::finish_plugin_install
        ])
        .build(context)
        .expect("Failed to build Hys")
        .run(|app, event| match event {
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Opened { urls } => open_urls(app, urls),
            tauri::RunEvent::Exit => app.state::<Sessions>().clear(None),
            _ => {}
        });
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    #[test]
    fn inherited_directory_with_unicode_and_spaces_can_disappear() {
        let home = env::temp_dir();
        let folder = home.join(format!("Hys thử {}", Uuid::new_v4()));
        std::fs::create_dir(&folder).unwrap();
        assert_eq!(resolve_cwd(Some(folder.clone()), "/", home.clone()), folder);
        std::fs::remove_dir(&folder).unwrap();
        assert_eq!(
            resolve_cwd(Some(folder.clone()), "/", home.clone()),
            PathBuf::from("/")
        );
        assert_eq!(
            resolve_cwd(None, folder.to_str().unwrap(), home.clone()),
            home
        );
    }

    #[test]
    fn configured_shell_receives_arguments_directory_and_decorated_environment() {
        let folder = env::temp_dir().canonicalize().unwrap();
        let options = Options {
            shell: "/bin/sh".into(),
            shell_args: Some(vec!["-c".into(), "pwd; echo HYS:$HYS_TEST".into()]),
            env: HashMap::from([("HYS_TEST".into(), "plugin-value".into())]),
            cols: 80,
            rows: 24,
            ..Default::default()
        };
        let (mut session, mut reader, _) = spawn(&options, folder.clone()).unwrap();
        let mut bytes = Vec::new();
        let _ = reader.read_to_end(&mut bytes);
        let output = String::from_utf8(bytes).unwrap();
        assert!(output.contains(folder.to_str().unwrap()), "{output}");
        assert!(output.contains("HYS:plugin-value"), "{output}");
        assert!(session.child.wait().unwrap().success());
    }

    #[test]
    fn pty_stream_handles_paste_large_output_and_interrupt() {
        use std::{sync::mpsc, time::Duration};

        let script = r#"
            printf '\033[32mTiếng Việt 🌿\033[0m\n'
            stty -echo
            printf 'READY\n'
            read -r first
            read -r second
            printf '%s|%s\n' "$first" "$second"
            stty size
            printf '%262144s' '' | tr ' ' x
            trap 'printf "INTERRUPTED\n"; exit 0' INT
            printf 'WAITING\n'
            read -r unused
        "#;
        let options = Options {
            shell: "/bin/sh".into(),
            shell_args: Some(vec!["-c".into(), script.into()]),
            cols: 80,
            rows: 24,
            ..Default::default()
        };
        let (mut session, mut reader, _) = spawn(&options, env::temp_dir()).unwrap();
        let (tx, rx) = mpsc::channel();
        let pump = thread::spawn(move || {
            let mut buf = [0; 16384];
            while let Ok(len) = reader.read(&mut buf) {
                if len == 0 || tx.send(buf[..len].to_vec()).is_err() {
                    break;
                }
            }
        });
        let read_until = |marker: &[u8]| {
            let mut output = Vec::new();
            while !output.ends_with(marker) {
                output.extend(rx.recv_timeout(Duration::from_secs(5)).unwrap());
            }
            String::from_utf8(output).unwrap()
        };
        assert_eq!(
            read_until(b"READY\r\n"),
            "\x1b[32mTiếng Việt 🌿\x1b[0m\r\nREADY\r\n"
        );
        session.master.resize(size(112, 31)).unwrap();
        session
            .writer
            .lock()
            .unwrap()
            .write_all("dòng một\ndòng hai 🌿\n".as_bytes())
            .unwrap();
        let output = read_until(b"WAITING\r\n");
        let bulk = output
            .strip_prefix("dòng một|dòng hai 🌿\r\n31 112\r\n")
            .and_then(|s| s.strip_suffix("WAITING\r\n"))
            .expect("paste, resize and completion marker");
        assert_eq!(bulk.len(), 262144);
        assert!(bulk.bytes().all(|byte| byte == b'x'));
        session.writer.lock().unwrap().write_all(b"\x03").unwrap();
        read_until(b"INTERRUPTED\r\n");
        pump.join().unwrap();
        assert!(session.child.wait().unwrap().success());
    }

    #[test]
    fn interactive_shell_round_trip() {
        let options = Options {
            shell: "/bin/sh".into(),
            shell_args: Some(vec![]),
            cols: 80,
            rows: 24,
            ..Default::default()
        };
        let (mut session, mut reader, _) = spawn(&options, env::temp_dir()).unwrap();
        session.master.resize(size(92, 27)).unwrap();
        session
            .writer
            .lock()
            .unwrap()
            .write_all("stty size; printf 'Hys %s\\n' 'Tiếng Việt'; exit\n".as_bytes())
            .unwrap();
        let mut data = Vec::new();
        let _ = reader.read_to_end(&mut data);
        let output = String::from_utf8_lossy(&data);
        assert!(output.contains("27 92"), "{output}");
        assert!(output.contains("Hys Tiếng Việt"), "{output}");
        assert!(session.child.wait().unwrap().success());
    }
}
