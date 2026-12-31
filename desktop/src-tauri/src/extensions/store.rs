use super::*;
use std::io::Write;

#[derive(Clone, PartialEq, Serialize, Deserialize)]
pub struct State {
    pub config: Value,
    pub lock: BTreeMap<String, Pin>,
}

pub fn bundled_settings() -> &'static Value {
    static DEFAULTS: std::sync::OnceLock<Value> = std::sync::OnceLock::new();
    DEFAULTS.get_or_init(|| {
        serde_json::from_str(include_str!("../../../src/config/defaults.json"))
            .expect("bundled Hys defaults")
    })
}

pub fn defaults() -> Value {
    let mut config = bundled_settings().clone();
    // Keep inherited values out of the profile so a new theme can supply them.
    config["settings"] = json!({});
    config
}

pub fn read_json<T: serde::de::DeserializeOwned>(path: &Path) -> Result<T> {
    let bytes = fs::read(path).map_err(io_error)?;
    serde_json::from_slice(&bytes).map_err(|e| format!("{}: {e}", path.display()))
}

fn write_json(path: &Path, data: &impl Serialize) -> Result<()> {
    let temp = path.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
    let mut options = fs::OpenOptions::new();
    options.create_new(true).write(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(&temp).map_err(io_error)?;
    let result = (|| {
        serde_json::to_writer_pretty(&file, data).map_err(|e| e.to_string())?;
        file.write_all(b"\n").map_err(io_error)?;
        file.sync_all().map_err(io_error)?;
        fs::rename(&temp, path).map_err(io_error)
    })();
    if result.is_err() {
        let _ = fs::remove_file(temp);
    }
    result
}

fn restore(root: &Path, state: &State) -> Result<()> {
    write_json(&root.join("hys.lock"), &state.lock)?;
    write_json(&root.join("hys.json"), &state.config)?;
    fs::remove_file(root.join(".hys-transaction")).map_err(io_error)
}

fn guard(root: &Path) -> Result<fs::File> {
    fs::create_dir_all(root.join("extensions/local")).map_err(io_error)?;
    let file = fs::OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(root.join(".hys-write"))
        .map_err(io_error)?;
    file.lock().map_err(io_error)?;
    let journal = root.join(".hys-transaction");
    if journal.try_exists().map_err(io_error)? {
        restore(root, &read_json(&journal)?)?;
    }
    let config = root.join("hys.json");
    if !config.try_exists().map_err(io_error)? {
        write_json(&config, &defaults())?;
    }
    Ok(file)
}

fn current(root: &Path) -> Result<State> {
    let config: Value = read_json(&root.join("hys.json"))?;
    if config["schemaVersion"] != 1 || !config["settings"].is_object() {
        return Err("hys.json requires schemaVersion 1 and a settings object".into());
    }
    let lock = root.join("hys.lock");
    Ok(State {
        config,
        lock: if lock.try_exists().map_err(io_error)? {
            read_json(&lock)?
        } else {
            BTreeMap::new()
        },
    })
}

pub fn read(root: &Path) -> Result<State> {
    let _guard = guard(root)?;
    current(root)
}

pub fn set_workspace(root: &Path, folder: Option<&Path>) -> Result<()> {
    let _guard = guard(root)?;
    let mut config = current(root)?.config;
    if let Some(path) = folder {
        if !path.is_absolute() || !path.is_dir() {
            return Err("Choose an existing workspace folder".into());
        }
        config["settings"]["workingDirectory"] = json!(path);
    } else if let Some(settings) = config["settings"].as_object_mut() {
        settings.remove("workingDirectory");
    }
    write_json(&root.join("hys.json"), &config)
}

#[derive(Serialize, Deserialize)]
pub struct Backup {
    pub previous: State,
    pub replaced_by: String,
}

pub fn commit(root: &Path, original: &State, next: &State) -> Result<()> {
    let _guard = guard(root)?;
    if &current(root)? != original {
        return Err("hys.json or hys.lock changed. Retry the operation.".into());
    }
    if original == next {
        return Ok(());
    }
    let backup = Backup {
        previous: original.clone(),
        replaced_by: manager::revision(next),
    };
    write_json(&root.join("hys.previous.json"), &backup)?;
    write_json(&root.join(".hys-transaction"), original)?;
    if let Err(error) = restore(root, next) {
        restore(root, original)?;
        return Err(error);
    }
    Ok(())
}

pub fn path(root: &Path, repo: &str, pin: Option<&Pin>) -> Result<PathBuf> {
    let target = Target::parse(repo, None)?;
    let base = root.join("extensions");
    let path = if let Some(local) = target.repo.strip_prefix("local:") {
        base.join("local").join(local)
    } else {
        let sha = &pin
            .ok_or_else(|| format!("Run hys sync to install {repo}"))?
            .commit;
        if !valid_commit(sha) {
            return Err("Invalid commit in hys.lock".into());
        }
        let folder = base.join(target.repo);
        match target.name {
            Some(name) => folder.join("packages").join(name).join(sha),
            None => folder.join(sha),
        }
    };
    let mut parent = path.as_path();
    while parent != root {
        match fs::symlink_metadata(parent) {
            Ok(m) if m.is_symlink() => return Err(format!("Symlink in {}", parent.display())),
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(io_error(e)),
            _ => {}
        }
        parent = parent.parent().ok_or("Invalid path")?;
    }
    Ok(path)
}

pub fn cache(root: &Path, repo: &str, pin: &Pin, bundle: &Bundle) -> Result<()> {
    let _guard = guard(root)?;
    let target = path(root, repo, Some(pin))?;
    if target.exists() && Bundle::read(&target).and_then(|b| b.verify(pin)).is_ok() {
        return Ok(());
    }
    let stage = root
        .join("extensions")
        .join(format!(".install-{}", uuid::Uuid::new_v4()));
    fs::create_dir(&stage).map_err(io_error)?;
    let install = || -> Result<()> {
        let entry = stage.join(bundle.manifest.kind.entry());
        fs::create_dir_all(entry.parent().unwrap()).map_err(io_error)?;
        fs::write(stage.join(MANIFEST), &bundle.metadata).map_err(io_error)?;
        fs::write(entry, &bundle.source).map_err(io_error)?;
        Bundle::read(&stage)?.verify(pin)?;
        fs::create_dir_all(target.parent().unwrap()).map_err(io_error)?;
        if target.exists() {
            fs::rename(
                &target,
                target.with_extension(format!("corrupt-{}", uuid::Uuid::new_v4())),
            )
            .map_err(io_error)?;
        }
        fs::rename(&stage, &target).map_err(io_error)
    };
    let result = install();
    if stage.exists() {
        let _ = fs::remove_dir_all(stage);
    }
    result
}
