mod catalog;
pub mod cli;
mod github;
mod manager;
mod package;
mod store;

use package::*;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use store::State;
type Result<T, E = String> = std::result::Result<T, E>;
fn io_error(error: std::io::Error) -> String {
    error.to_string()
}

use std::{
    collections::{BTreeMap, HashSet},
    fs,
    path::{Path, PathBuf},
    process::Command,
    sync::Mutex,
    time::Instant,
};
use tauri_plugin_opener::OpenerExt;

static INSTALL: Mutex<()> = Mutex::new(());
// Reads and the two renames share this lock. npm runs outside it.
static PENDING: Mutex<Option<PendingInstall>> = Mutex::new(None);

struct PendingInstall {
    owner: String,
    id: String,
    staging: PathBuf,
    settings: Value,
    created: Instant,
}

impl Drop for PendingInstall {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.staging);
    }
}

#[derive(Serialize)]
pub struct Candidate {
    id: String,
    config: Config,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    path: PathBuf,
    settings: Value,
    packages: Vec<Package>,
    extensions: Vec<manager::Item>,
    legacy: Vec<manager::LegacyItem>,
    theme: Value,
    revision: String,
    migration_available: bool,
    compatibility: bool,
}

#[derive(Serialize)]
struct Package {
    name: String,
    local: bool,
    native: bool,
    files: BTreeMap<String, String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

fn directory() -> Result<PathBuf> {
    if let Some(value) = std::env::var_os("HYS_CONFIG_DIR") {
        let root = PathBuf::from(value);
        if !root.is_absolute() {
            return Err("HYS_CONFIG_DIR must be an absolute path".into());
        }
        return Ok(root);
    }
    let identifier = "com.2noscript.hys";
    Ok(dirs::config_dir()
        .ok_or("Cannot locate application support directory")?
        .join(identifier))
}

fn settings(root: &Path) -> Result<Value> {
    Ok(store::read(root)?.config)
}

fn package_spec(spec: &str) -> Result<(&str, String), String> {
    let split = spec
        .char_indices()
        .find(|(i, c)| *i > 0 && matches!(c, '@' | '#'));
    let (name, version) = match split {
        Some((i, _)) => (&spec[..i], &spec[i + 1..]),
        None => (spec, "latest"),
    };
    let valid = |s: &str| {
        !s.is_empty()
            && !s.starts_with(['.', '-'])
            && s.bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
    };
    let valid_name = match name.strip_prefix('@') {
        Some(scoped) => scoped
            .split_once('/')
            .is_some_and(|(scope, id)| valid(scope) && valid(id)),
        None => valid(name),
    };
    if !valid_name
        || version.is_empty()
        || !version
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b".^~*+-".contains(&b))
    {
        return Err(format!("Invalid plugin name or version: {spec}"));
    }
    Ok((name, format!("{name}@{version}")))
}

fn sources(
    root: &Path,
    dir: &Path,
    files: &mut BTreeMap<String, String>,
    budget: &mut usize,
) -> Result<(), String> {
    for item in fs::read_dir(dir).map_err(|e| e.to_string())? {
        let item = item.map_err(|e| e.to_string())?;
        let path = item.path();
        let kind = item.file_type().map_err(|e| e.to_string())?;
        if kind.is_symlink() || item.file_name().to_string_lossy().starts_with('.') {
            continue;
        }
        if kind.is_dir() {
            if item.file_name() != "node_modules" {
                sources(root, &path, files, budget)?;
            }
        } else if matches!(
            path.extension().and_then(|x| x.to_str()),
            Some("js" | "cjs" | "json" | "css")
        ) {
            let size = item.metadata().map_err(|e| e.to_string())?.len() as usize;
            *budget = budget.checked_sub(size).ok_or("Plugin exceeds 8 MiB")?;
            let id = path
                .strip_prefix(root)
                .unwrap()
                .to_string_lossy()
                .replace('\\', "/");
            files.insert(id, fs::read_to_string(path).map_err(|e| e.to_string())?);
        }
    }
    Ok(())
}

#[cfg(target_os = "macos")]
// Hyper themes such as hyper-transparent-dynamic still request AppKit's old color materials.
#[allow(deprecated)]
fn vibrancy_effect(style: Option<&str>) -> Result<Option<tauri::window::Effect>, String> {
    use tauri::window::Effect;
    let effect = match style {
        None | Some("") => return Ok(None),
        Some("titlebar") => Effect::Titlebar,
        Some("selection") => Effect::Selection,
        Some("menu") => Effect::Menu,
        Some("popover") => Effect::Popover,
        Some("sidebar") => Effect::Sidebar,
        Some("header") => Effect::HeaderView,
        Some("sheet") => Effect::Sheet,
        Some("window") => Effect::WindowBackground,
        Some("hud") => Effect::HudWindow,
        Some("fullscreen-ui") => Effect::FullScreenUI,
        Some("tooltip") => Effect::Tooltip,
        Some("content") => Effect::ContentBackground,
        Some("under-window") => Effect::UnderWindowBackground,
        Some("under-page") => Effect::UnderPageBackground,
        Some("appearance-based") => Effect::AppearanceBased,
        Some("light") => Effect::Light,
        Some("dark") => Effect::Dark,
        Some("medium-light") => Effect::MediumLight,
        Some("ultra-dark") => Effect::UltraDark,
        Some(name) => return Err(format!("Unsupported vibrancy material: {name}")),
    };
    Ok(Some(effect))
}

#[tauri::command]
pub fn vibrancy(window: tauri::WebviewWindow, style: Option<String>) -> Result<bool, String> {
    #[cfg(target_os = "macos")]
    {
        use tauri::window::EffectsBuilder;
        let effects = vibrancy_effect(style.as_deref())?
            .map(|effect| EffectsBuilder::new().effect(effect).build());
        let active = effects.is_some();
        window.set_effects(effects).map_err(|e| e.to_string())?;
        Ok(active)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (window, style);
        Ok(false)
    }
}

// Include declared CommonJS dependencies, including packages hoisted by npm.
fn package_files(path: &Path, modules: &Path) -> Result<BTreeMap<String, String>, String> {
    let mut files = BTreeMap::new();
    let mut budget = 8 * 1024 * 1024;
    let mut queue = vec![(path.to_owned(), String::new())];
    let mut visited = HashSet::new();
    while let Some((directory, prefix)) = queue.pop() {
        if !visited.insert(prefix.clone()) {
            continue;
        }
        let mut package = BTreeMap::new();
        sources(&directory, &directory, &mut package, &mut budget)?;
        if let Some(manifest) = package.get("package.json") {
            let metadata: Value = serde_json::from_str(manifest).map_err(|e| e.to_string())?;
            if let Some(deps) = metadata["dependencies"].as_object() {
                for name in deps.keys() {
                    package_spec(name)?;
                    let nested = directory.join("node_modules").join(name);
                    if nested.is_dir() {
                        queue.push((nested, format!("{prefix}node_modules/{name}/")));
                    } else if modules.join(name).is_dir() {
                        queue.push((modules.join(name), format!("node_modules/{name}/")));
                    }
                }
            }
        }
        files.extend(
            package
                .into_iter()
                .map(|(key, value)| (format!("{prefix}{key}"), value)),
        );
    }
    Ok(files)
}

fn package_list(settings: &Value, key: &str) -> Result<Vec<(String, String)>, String> {
    let mut seen = HashSet::new();
    let mut list = Vec::new();
    let Some(value) = settings.get(key) else {
        return Ok(list);
    };
    let entries = value
        .as_array()
        .ok_or_else(|| format!("{key} must be an array"))?;
    for entry in entries {
        let spec = entry
            .as_str()
            .ok_or_else(|| format!("Expected a package name in {key}"))?;
        let (name, version) = package_spec(spec)?;
        if seen.insert(name) {
            list.push((name.to_owned(), version));
        }
    }
    Ok(list)
}

fn read_config(root: &Path, settings: Value, modules: &Path) -> Result<Config, String> {
    let disabled: HashSet<_> = package_list(&settings, "disabledPlugins")?
        .into_iter()
        .map(|(name, _)| name)
        .collect();
    let mut packages = Vec::new();
    let local_dir = root.join("plugins/local");
    for (key, folder, local) in [
        ("plugins", modules, false),
        ("localPlugins", local_dir.as_path(), true),
    ] {
        for (name, _) in package_list(&settings, key)? {
            if disabled.contains(name.as_str()) {
                continue;
            }
            let path = folder.join(&name);
            let dependencies = modules;
            // Keep failed packages in order so the renderer can reuse the previous
            // instance while still applying changes to other plugins.
            let (files, error) = match package_files(&path, dependencies) {
                Ok(files) => (files, None),
                Err(error) => (BTreeMap::new(), Some(error)),
            };
            packages.push(Package {
                name,
                local,
                native: false,
                files,
                error,
            });
        }
    }
    Ok(Config {
        path: root.join("hys.json"),
        settings,
        packages,
        extensions: vec![],
        legacy: vec![],
        theme: Value::Null,
        revision: String::new(),
        migration_available: false,
        compatibility: false,
    })
}

fn active_modules(dir: &Path) -> Result<PathBuf, String> {
    let live = dir.join("node_modules");
    let backup = dir.join(".previous");
    // A process exit between renames must not leave every plugin missing.
    if !live.exists() && backup.is_dir() {
        fs::rename(&backup, &live).map_err(|e| format!("Restore {}: {e}", backup.display()))?;
    }
    Ok(live)
}

#[tauri::command]
pub async fn hys_config() -> Result<Config> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = directory()?;
        let _guard = PENDING.lock().map_err(|e| e.to_string())?;
        manager::snapshot(
            &root,
            &store::read(&root)?,
            &active_modules(&root.join("plugins"))?,
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn recover_extensions(revision: String) -> Result<bool> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = directory()?;
        manager::recover(&root, &revision)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn extension_action(args: Vec<String>) -> Result<Value> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = directory()?;
        manager::execute(&root, &args, &github::Github::new()?)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn open_config(app: tauri::AppHandle, folder: bool) -> Result<(), String> {
    let root = directory()?;
    if !root.join("hys.json").exists() {
        store::read(&root)?;
    }
    let path = root.join(if folder {
        "extensions/local"
    } else {
        "hys.json"
    });
    app.opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(|e| e.to_string())
}

fn npm_command() -> Command {
    #[cfg(not(target_os = "macos"))]
    return Command::new(if cfg!(windows) { "npm.cmd" } else { "npm" });
    #[cfg(target_os = "macos")]
    {
        let mut command = Command::new("npm");
        // Finder launches do not inherit the interactive shell's nvm PATH.
        let mut paths: Vec<_> =
            std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()).collect();
        paths.extend([
            PathBuf::from("/opt/homebrew/bin"),
            PathBuf::from("/usr/local/bin"),
        ]);
        if let Some(home) = std::env::var_os("HOME") {
            let versions = PathBuf::from(home).join(".nvm/versions/node");
            if let Ok(entries) = fs::read_dir(versions) {
                let mut bins: Vec<_> = entries
                    .flatten()
                    .filter(|e| e.path().join("bin/npm").is_file())
                    .collect();
                bins.sort_by_cached_key(|bin| {
                    bin.file_name()
                        .to_string_lossy()
                        .trim_start_matches('v')
                        .split('.')
                        .filter_map(|s| s.parse::<u32>().ok())
                        .collect::<Vec<_>>()
                });
                paths.extend(bins.into_iter().rev().map(|entry| entry.path().join("bin")));
            }
        }
        if let Ok(path) = std::env::join_paths(paths) {
            command.env("PATH", path);
        }
        command
    }
}

fn download(mut command: Command, staging: &Path, specs: &[String]) -> Result<(), String> {
    if specs.is_empty() {
        return fs::create_dir(staging.join("node_modules")).map_err(|e| e.to_string());
    }
    fs::write(staging.join("package.json"), r#"{"private":true}"#).map_err(|e| e.to_string())?;
    let result = command
        .current_dir(staging)
        .args([
            "install",
            "--ignore-scripts",
            "--no-audit",
            "--no-fund",
            "--",
        ])
        .args(specs)
        .output()
        .map_err(|e| format!("npm: {e}"))?;
    if !result.status.success() {
        return Err(String::from_utf8_lossy(&result.stderr).into_owned());
    }
    Ok(())
}

fn check_settings(root: &Path, expected: &Value) -> Result<(), String> {
    if settings(root)? != *expected {
        return Err(
            "hys.json changed during installation. Run Install / Update Plugins again.".into(),
        );
    }
    Ok(())
}

#[tauri::command]
pub async fn install_plugins(window: tauri::WebviewWindow) -> Result<Candidate, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let busy = "An installation is already running";
        let _lock = INSTALL.try_lock().map_err(|_| busy)?;
        {
            let mut pending = PENDING.lock().map_err(|e| e.to_string())?;
            if pending
                .as_ref()
                .is_some_and(|p| p.created.elapsed().as_secs() < 60)
            {
                return Err(busy.into());
            }
            // A WebView closed during validation. A late reply cannot commit a new ID.
            pending.take();
        }
        let root = directory()?;
        let original = settings(&root)?;
        if !original["compatibility"].is_object() {
            return Err("Legacy plugin support is disabled".into());
        }
        fs::create_dir_all(root.join("plugins/local")).map_err(io_error)?;
        let requested = package_list(&original["compatibility"], "plugins")?;
        let specs: Vec<_> = requested.iter().map(|(_, spec)| spec.clone()).collect();
        let id = uuid::Uuid::new_v4().to_string();
        let staging = root.join("plugins").join(format!(".install-{id}"));
        fs::create_dir(&staging).map_err(|e| e.to_string())?;
        let mut install = PendingInstall {
            owner: window.label().to_owned(),
            id: id.clone(),
            staging,
            settings: original,
            created: Instant::now(),
        };
        download(npm_command(), &install.staging, &specs)?;
        let modules = install.staging.join("node_modules");
        for (name, _) in requested {
            if !modules.join(&name).join("package.json").is_file() {
                return Err(format!("{name}: npm did not install the requested package"));
            }
        }
        let config = manager::snapshot(&root, &store::read(&root)?, &modules)?;
        check_settings(&root, &install.settings)?;
        install.created = Instant::now();
        *PENDING.lock().map_err(|e| e.to_string())? = Some(install);
        Ok(Candidate { id, config })
    })
    .await
    .map_err(|e| e.to_string())?
}

fn publish(root: &Path, staging: &Path, expected: &Value) -> Result<(), String> {
    check_settings(root, expected)?;
    let dir = root.join("plugins");
    let live = active_modules(&dir)?;
    let backup = dir.join(".previous");
    if backup.exists() {
        fs::remove_dir_all(&backup).map_err(|e| e.to_string())?;
    }
    if live.exists() {
        fs::rename(&live, &backup).map_err(|e| e.to_string())?;
    }
    if let Err(error) = fs::rename(staging.join("node_modules"), &live) {
        active_modules(&dir)?;
        return Err(error.to_string());
    }
    Ok(())
}

#[tauri::command]
pub async fn finish_plugin_install(
    window: tauri::WebviewWindow,
    id: String,
    commit: bool,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut pending = PENDING.lock().map_err(|e| e.to_string())?;
        let install = pending
            .take_if(|p| p.id == id && p.owner == window.label())
            .ok_or("Plugin installation expired")?;
        if commit {
            publish(&directory()?, &install.staging, &install.settings)?;
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[test]
fn package_names_and_versions() {
    assert_eq!(
        package_spec("@team/theme#1.0").unwrap().1,
        "@team/theme@1.0"
    );
    assert_eq!(package_spec("plugin@^2").unwrap().0, "plugin");
    assert!(package_spec("../escape").is_err());
    assert!(package_spec("--prefix").is_err());
}

#[cfg(test)]
mod tests {
    mod native;
    use super::*;
    use serde_json::json;

    #[cfg(target_os = "macos")]
    #[test]
    fn maps_electron_vibrancy_and_clears_empty_materials() {
        use tauri::window::Effect;
        assert!(matches!(
            vibrancy_effect(Some("sidebar")),
            Ok(Some(Effect::Sidebar))
        ));
        assert!(matches!(
            vibrancy_effect(Some("window")),
            Ok(Some(Effect::WindowBackground))
        ));
        assert!(vibrancy_effect(Some("dark")).unwrap().is_some());
        assert!(vibrancy_effect(Some("")).unwrap().is_none());
        assert!(vibrancy_effect(None).unwrap().is_none());
        assert!(vibrancy_effect(Some("invalid")).is_err());
    }

    struct Profile(PathBuf);

    impl Profile {
        fn new() -> Self {
            let root = std::env::temp_dir().join(format!("hys-test-{}", uuid::Uuid::new_v4()));
            fs::create_dir_all(root.join("plugins/local")).unwrap();
            Self(root)
        }

        fn configure(&self, config: &Value) {
            fs::write(self.0.join("hys.json"), config.to_string()).unwrap();
        }
    }

    impl Drop for Profile {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn plugin_order_disabling_and_reenabling() {
        let profile = Profile::new();
        let root = &profile.0;
        let modules = root.join("plugins/node_modules");
        for folder in [
            modules.join("@team/a"),
            modules.join("b"),
            root.join("plugins/local/probe"),
        ] {
            fs::create_dir_all(&folder).unwrap();
            fs::write(folder.join("index.js"), "exports.onApp = () => {}").unwrap();
        }
        let mut config = json!({"schemaVersion":1,"settings":{},"config": {}, "plugins": ["b", "@team/a#1.0", "b"], "localPlugins": ["probe", "probe"]});
        let names = |config: &Value| {
            read_config(root, config.clone(), &modules)
                .unwrap()
                .packages
                .into_iter()
                .map(|p| p.name)
                .collect::<Vec<_>>()
        };
        assert_eq!(names(&config), ["b", "@team/a", "probe"]);
        config["disabledPlugins"] = json!(["b", "probe"]);
        assert_eq!(names(&config), ["@team/a"]);
        config["plugins"] = json!(["@team/a", "b"]);
        config["disabledPlugins"] = json!([]);
        assert_eq!(names(&config), ["@team/a", "b", "probe"]);
        config["plugins"] = json!("b");
        assert!(package_list(&config, "plugins").is_err());
    }

    #[test]
    fn interrupted_swap_and_changed_settings_preserve_live_plugins() {
        let profile = Profile::new();
        let root = &profile.0;
        let dir = root.join("plugins");
        fs::create_dir(dir.join(".previous")).unwrap();
        fs::write(dir.join(".previous/version"), "v1").unwrap();
        let live = active_modules(&dir).unwrap();
        let original = json!({"schemaVersion":1,"settings":{},"config": {}, "plugins": ["a"]});
        profile.configure(&original);
        let staging = dir.join("staged");
        assert!(publish(root, &staging, &original).is_err());
        assert_eq!(fs::read_to_string(live.join("version")).unwrap(), "v1");
        fs::create_dir_all(staging.join("node_modules")).unwrap();
        profile.configure(&json!({"schemaVersion":1,"settings":{},"config": {}, "plugins": ["b"]}));
        assert!(publish(root, &staging, &original)
            .unwrap_err()
            .contains("hys.json changed"));
        assert_eq!(fs::read_to_string(live.join("version")).unwrap(), "v1");
    }

    #[test]
    fn npm_offline_install_upgrade_and_remove() {
        let profile = Profile::new();
        let root = &profile.0;
        let dir = root.join("plugins");
        let live = dir.join("node_modules");
        for version in ["1.0.0", "2.0.0"] {
            let mut npm = npm_command();
            npm.env("npm_config_offline", "true")
                .env("npm_config_cache", root.join("cache"))
                .env("npm_config_install_links", "true");
            let source = root.join(version);
            fs::create_dir(&source).unwrap();
            let manifest =
                json!({"name": "probe", "version": version, "scripts": {"postinstall": "exit 1"}});
            fs::write(source.join("package.json"), manifest.to_string()).unwrap();
            fs::write(source.join("index.js"), "exports.decorateConfig = c => c").unwrap();
            let config = json!({"schemaVersion":1,"settings":{},"config": {}, "plugins": [format!("probe@{version}")]});
            profile.configure(&config);
            let staging = dir.join(version);
            fs::create_dir(&staging).unwrap();
            download(npm, &staging, &[format!("file:{}", source.display())]).unwrap();
            publish(root, &staging, &config).unwrap();
            let loaded = read_config(root, config, &live).unwrap();
            let installed: Value =
                serde_json::from_str(&loaded.packages[0].files["package.json"]).unwrap();
            assert_eq!(installed["version"], version);
        }
        let config = json!({"schemaVersion":1,"settings":{},"config": {}, "plugins": []});
        profile.configure(&config);
        let empty = dir.join("empty");
        fs::create_dir(&empty).unwrap();
        download(npm_command(), &empty, &[]).unwrap();
        publish(root, &empty, &config).unwrap();
        assert!(!live.join("probe").exists());
        assert!(dir.join("local").is_dir());
    }
}
