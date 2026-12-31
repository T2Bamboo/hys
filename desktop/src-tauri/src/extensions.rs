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
};
use tauri_plugin_opener::OpenerExt;

#[derive(Serialize)]
pub struct Config {
    settings: Value,
    scripts: Vec<Script>,
    extensions: Vec<manager::Item>,
    theme: Value,
    revision: String,
}

#[derive(Serialize)]
struct Script {
    id: String,
    source: String,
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

#[cfg(target_os = "macos")]
#[allow(deprecated)]
fn vibrancy_effect(style: Option<&str>) -> Result<Option<tauri::window::Effect>, String> {
    use tauri::window::Effect;
    let effect = match style {
        None | Some("") => return Ok(None),
        Some("sidebar") => Effect::Sidebar,
        Some("window") => Effect::WindowBackground,
        Some("light") => Effect::Light,
        Some("dark") => Effect::Dark,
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

#[tauri::command]
pub async fn hys_config() -> Result<Config> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = directory()?;
        manager::snapshot(&root, &store::read(&root)?)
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
pub async fn choose_workspace(window: tauri::WebviewWindow, reset: bool) -> Result<bool> {
    let root = directory()?;
    let selected = if reset {
        None
    } else {
        let state = store::read(&root)?;
        let mut dialog = rfd::AsyncFileDialog::new()
            .set_parent(&window)
            .set_title("Choose workspace");
        if let Some(path) = state.config["settings"]["workingDirectory"].as_str() {
            if Path::new(path).is_dir() {
                dialog = dialog.set_directory(path);
            }
        }
        let Some(folder) = dialog.pick_folder().await else {
            return Ok(false);
        };
        Some(folder.path().to_owned())
    };
    store::set_workspace(&root, selected.as_deref())?;
    Ok(true)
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

#[cfg(test)]
mod tests {
    mod native;
    use super::*;

    #[cfg(target_os = "macos")]
    #[test]
    fn maps_theme_vibrancy_and_clears_empty_materials() {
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
            fs::create_dir_all(&root).unwrap();
            Self(root)
        }
    }

    impl Drop for Profile {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
}
