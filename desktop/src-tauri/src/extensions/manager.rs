use super::*;
use github::Source;

#[derive(Clone, Deserialize, Serialize)]
pub struct Spec {
    #[serde(flatten)]
    target: Target,
    #[serde(rename = "ref", default, skip_serializing_if = "Option::is_none")]
    reference: Option<String>,
    #[serde(default = "enabled")]
    enabled: bool,
}
fn enabled() -> bool {
    true
}

#[derive(Serialize)]
pub struct Item {
    id: String,
    #[serde(rename = "displayName")]
    display_name: Option<String>,
    #[serde(flatten)]
    target: Target,
    #[serde(rename = "ref")]
    reference: Option<String>,
    kind: Kind,
    enabled: bool,
    active: bool,
    version: Option<String>,
    commit: Option<String>,
    error: Option<String>,
}

fn specs(config: &Value, kind: Kind) -> Result<Vec<Spec>> {
    let mut entries: Vec<Spec> =
        serde_json::from_value(config.get(kind.list()).cloned().unwrap_or(json!([])))
            .map_err(|e| format!("{}: {e}", kind.list()))?;
    for spec in &mut entries {
        spec.target = Target::parse(&spec.target.repo, spec.target.name.as_deref())?;
        if let Some(reference) = &spec.reference {
            check_ref(reference)?;
            if spec.target.repo.starts_with("local:") {
                return Err("Local plugins do not use refs".into());
            }
        }
    }
    Ok(entries)
}

fn entries(config: &Value) -> Result<Vec<(Kind, Spec)>> {
    let mut seen = HashSet::new();
    let mut all = vec![];
    for kind in [Kind::Script, Kind::Theme] {
        for item in specs(config, kind)? {
            if !seen.insert(item.target.id()) {
                return Err(format!("Duplicate plugin: {}", item.target.id()));
            }
            all.push((kind, item));
        }
    }
    Ok(all)
}

fn installed(root: &Path, state: &State, spec: &Spec, kind: Kind) -> Result<Bundle> {
    let pin = state.lock.get(&spec.target.id());
    let dir = store::path(root, &spec.target.id(), pin)?;
    let bundle = Bundle::read(&dir)?;
    if !spec.target.repo.starts_with("local:") {
        let pin = pin.ok_or("Missing lock entry")?;
        if pin.reference != spec.reference {
            return Err("Ref changed, run hys sync".into());
        }
        bundle.verify(pin)?;
    }
    if bundle.manifest.kind != kind {
        return Err("Wrong plugin kind".into());
    }
    Ok(bundle)
}

pub(super) fn revision(state: &State) -> String {
    digest(&serde_json::to_string(state).expect("JSON state"))
}

#[derive(Serialize)]
pub struct LegacyItem {
    name: String,
    enabled: bool,
    suspended: bool,
}

fn legacy_items(settings: &Value, themed: bool) -> Result<Vec<LegacyItem>> {
    let disabled = package_list(settings, "disabledPlugins")?;
    let themes = package_list(settings, "themePlugins")?;
    let mut seen = HashSet::new();
    let items = package_list(settings, "plugins")?
        .into_iter()
        .chain(package_list(settings, "localPlugins")?)
        .filter(|(name, _)| seen.insert(name.clone()))
        .map(|(name, _)| LegacyItem {
            enabled: !disabled.iter().any(|(id, _)| *id == name),
            suspended: themed && themes.iter().any(|(id, _)| *id == name),
            name,
        })
        .collect();
    Ok(items)
}

fn toggle_legacy(settings: &mut Value, args: &[&str]) -> Result<()> {
    let [operation @ ("enable" | "disable"), name] = args else {
        return Err("Expected enable or disable and a legacy package name".into());
    };
    if !legacy_items(settings, false)?
        .iter()
        .any(|item| item.name == *name)
    {
        return Err(format!("Unknown legacy plugin: {name}"));
    }
    let mut disabled: Vec<_> = package_list(settings, "disabledPlugins")?
        .into_iter()
        .map(|(id, _)| id)
        .filter(|id| id != name)
        .collect();
    if *operation == "disable" {
        disabled.push((*name).to_owned());
    }
    settings["disabledPlugins"] = json!(disabled);
    Ok(())
}

pub fn snapshot(root: &Path, state: &State, modules: &Path) -> Result<Config> {
    let doc = &state.config;
    let mut config = doc["settings"].clone();
    if let Some(profiles) = doc.get("profiles") {
        let profiles = profiles.as_array().ok_or("profiles must be an array")?;
        let mut list = vec![];
        for p in profiles {
            let name = p["name"]
                .as_str()
                .filter(|n| !n.is_empty())
                .ok_or("Invalid profile name")?;
            let settings = p.get("settings").cloned().unwrap_or(json!({}));
            if !settings.is_object() {
                return Err("Invalid profile settings".into());
            }
            list.push(json!({"name":name,"config":settings}));
        }
        config["profiles"] = json!(list);
    }
    if let Some(default) = doc.get("defaultProfile") {
        config["defaultProfile"] = default.clone()
    }
    if doc.get("keymaps").is_some_and(|v| !v.is_object()) {
        return Err("keymaps must be an object".into());
    }
    if !doc["theme"].is_null() && !doc["theme"].is_string() {
        return Err("theme must be a repo ID or null".into());
    }
    let mut out = read_config(root, doc["compatibility"].clone(), modules)?;
    out.settings = json!({"config":config,"keymaps":doc["keymaps"]});
    out.revision = revision(state);
    out.compatibility = doc["compatibility"].is_object();
    out.migration_available = root.join("hyper.json").is_file() && *doc == store::defaults();
    let selected = doc["theme"].as_str().map(package_id).transpose()?;
    for (kind, spec) in entries(doc)? {
        let active =
            spec.enabled && (kind == Kind::Script || selected.as_ref() == Some(&spec.target.id()));
        let mut item = Item {
            kind,
            id: spec.target.id(),
            display_name: None,
            target: spec.target.clone(),
            reference: spec.reference.clone(),
            enabled: active,
            active,
            version: None,
            commit: state.lock.get(&spec.target.id()).map(|p| p.commit.clone()),
            error: None,
        };
        match installed(root, state, &spec, kind) {
            Ok(bundle) => {
                item.display_name = Some(bundle.manifest.name);
                item.version = Some(bundle.manifest.version);
                if active {
                    if kind == Kind::Theme {
                        out.theme = theme(&bundle.source)?;
                    } else {
                        let metadata = json!({"main":bundle.manifest.entry,"version":item.version});
                        out.packages.push(Package {
                            name: spec.target.id(),
                            local: spec.target.repo.starts_with("local:"),
                            native: true,
                            files: BTreeMap::from([
                                ("package.json".into(), metadata.to_string()),
                                (kind.entry().into(), bundle.source),
                            ]),
                            error: None,
                        });
                    }
                }
            }
            Err(e) => {
                item.active = false;
                item.error = Some(e);
            }
        }
        out.extensions.push(item);
    }
    if out.compatibility {
        out.legacy = legacy_items(&doc["compatibility"], !out.theme.is_null())?;
        out.packages.retain(|pkg| {
            pkg.native
                || !out
                    .legacy
                    .iter()
                    .any(|item| item.suspended && item.name == pkg.name)
        });
    }
    Ok(out)
}

fn fetch(
    root: &Path,
    state: &mut State,
    spec: &Spec,
    kind: Option<Kind>,
    source: &dyn Source,
    locked: bool,
    expected: Option<&str>,
) -> Result<Kind> {
    let repo = &spec.target.id();
    if repo.starts_with("local:") {
        let bundle = Bundle::read(&store::path(root, repo, None)?)?;
        if kind.is_some_and(|k| bundle.manifest.kind != k) {
            return Err(format!("Wrong kind for {repo}"));
        }
        if expected.is_some_and(|s| s != bundle.local_id()) {
            return Err("Local files changed since preview, review again".into());
        }
        return Ok(bundle.manifest.kind);
    }
    let old = state.lock.get(repo);
    let reference = if locked {
        let pin = old
            .filter(|p| p.reference == spec.reference && valid_commit(&p.commit))
            .ok_or_else(|| format!("Missing matching lock for {repo}"))?;
        let kind = kind.ok_or("Missing kind for locked package")?;
        if installed(root, state, spec, kind).is_ok() {
            return Ok(kind);
        }
        Some(pin.commit.as_str())
    } else {
        spec.reference.as_deref()
    };
    let (sha, bundle) = source.download(&spec.target, reference)?;
    if expected.is_some_and(|s| s != sha) {
        return Err("Source changed since preview, review again".into());
    }
    if kind.is_some_and(|k| bundle.manifest.kind != k) {
        return Err(format!("Wrong kind for {repo}"));
    }
    if let Some(previous) = old {
        if locked && previous.commit != sha {
            return Err(format!("Commit differs from hys.lock for {repo}"));
        }
        if locked || previous.commit == sha {
            bundle.verify(previous)?;
        }
        if spec.reference.is_some()
            && spec.reference == previous.reference
            && sha != previous.commit
            && expected.is_none()
        {
            return Err(format!(
                "Pinned ref moved for {repo}. Review and add again with the commit SHA"
            ));
        }
    }
    let pin = bundle.pin(sha, spec.reference.clone());
    store::cache(root, repo, &pin, &bundle)?;
    state.lock.insert(repo.clone(), pin);
    Ok(bundle.manifest.kind)
}

fn migrate(root: &Path, state: &mut State) -> Result<()> {
    if state.config != store::defaults() || !state.lock.is_empty() {
        return Err("Migration requires a fresh Hys profile".into());
    }
    let path = root.join("hyper.json");
    let previous: Value = store::read_json(&path)?;
    let mut settings = previous["config"]
        .as_object()
        .ok_or("Invalid previous Hys config")?
        .clone();
    if !root.join("hyper.before-hys.json").exists() {
        fs::copy(path, root.join("hyper.before-hys.json")).map_err(io_error)?;
    }
    let doc = &mut state.config;
    if let Some(profiles) = settings.remove("profiles") {
        let profiles = profiles.as_array().ok_or("Invalid previous profiles")?;
        doc["profiles"] = Value::Array(
            profiles
                .iter()
                .map(|profile| {
                    let settings = profile.get("config").cloned().unwrap_or(json!({}));
                    json!({"name":profile["name"],"settings":settings})
                })
                .collect(),
        );
    }
    if let Some(default) = settings.remove("defaultProfile") {
        doc["defaultProfile"] = default
    }
    let defaults = &store::bundled_settings()["settings"];
    settings.remove("autoUpdatePlugins");
    // Older profiles stored a full palette. Only explicit overrides should mask a theme.
    let legacy: Value = serde_json::from_str(include_str!("legacy-colors.json"))
        .expect("valid legacy color defaults");
    if let Some(colors) = settings.get_mut("colors").and_then(Value::as_object_mut) {
        colors.retain(|key, value| legacy["colors"].get(key) != Some(value));
        if colors.is_empty() {
            settings.remove("colors");
        }
    }
    if settings.get("backgroundColor").and_then(Value::as_str) == Some("#000000") {
        settings.remove("backgroundColor");
    }
    settings.retain(|k, v| defaults.get(k) != Some(v) && legacy.get(k) != Some(v));
    doc["settings"] = Value::Object(settings);
    if let Some(keys) = previous.get("keymaps") {
        doc["keymaps"] = keys.clone()
    }
    let mut compatibility = json!({});
    for key in ["plugins", "localPlugins", "disabledPlugins"] {
        package_list(&previous, key)?;
        if let Some(list) = previous.get(key) {
            compatibility[key] = list.clone()
        }
    }
    // These packages decorate the background after the user's selected theme.
    let themes: Vec<_> = package_list(&previous, "plugins")?
        .into_iter()
        .chain(package_list(&previous, "localPlugins")?)
        .map(|(name, _)| name)
        .filter(|name| {
            matches!(
                name.as_str(),
                "shades-of-purple-hyper" | "hyper-transparent-dynamic"
            )
        })
        .collect();
    if !themes.is_empty() {
        compatibility["themePlugins"] = json!(themes);
    }
    doc["compatibility"] = compatibility;
    Ok(())
}

struct Selection<'a> {
    target: Target,
    reference: Option<&'a str>,
    expected: Option<&'a str>,
}

fn selection<'a>(args: &[&'a str], operation: &str) -> Result<Selection<'a>> {
    let (repo, flags) = args.split_first().ok_or("Missing owner/repo")?;
    let mut name = None;
    let mut reference = None;
    let mut expected = None;
    let mut words = flags.iter().copied();
    while let Some(flag) = words.next() {
        if operation == "preview" && reference.is_none() && !flag.starts_with('-') {
            reference = Some(flag);
            continue;
        }
        let arg = words.next().ok_or("Missing option value")?;
        match flag {
            "--name" if name.is_none() => name = Some(arg),
            "--ref" if reference.is_none() && matches!(operation, "preview" | "add" | "list") => {
                reference = Some(arg)
            }
            "--expect" if expected.is_none() && matches!(operation, "update" | "add") => {
                expected = Some(arg)
            }
            _ => return Err(format!("Unexpected or duplicate option: {flag}")),
        }
    }
    let target = Target::parse(repo, name)?;
    if let Some(reference) = reference {
        check_ref(reference)?;
        if target.repo.starts_with("local:") {
            return Err("Local plugins do not use refs".into());
        }
    }
    Ok(Selection {
        target,
        reference,
        expected,
    })
}

fn preview(root: &Path, args: &[&str], source: &dyn Source) -> Result<Value> {
    let selected = selection(args, "preview")?;
    let target = selected.target;
    let (sha, bundle) = if target.repo.starts_with("local:") {
        let bundle = Bundle::read(&store::path(root, &target.repo, None)?)?;
        (bundle.local_id(), bundle)
    } else {
        source.download(&target, selected.reference)?
    };
    let palette = if bundle.manifest.kind == Kind::Theme {
        theme(&bundle.source)?
    } else {
        Value::Null
    };
    Ok(json!({
        "id": target.id(), "repo": target.repo, "name": target.name,
        "manifest": bundle.manifest, "commit": sha, "palette": palette
    }))
}

fn manage(
    root: &Path,
    next: &mut State,
    filter: Option<Kind>,
    args: &[&str],
    source: &dyn Source,
) -> Result<Option<Value>> {
    let (operation, args) = args
        .split_first()
        .map_or(("list", &[][..]), |(op, args)| (*op, args));
    if operation == "list" && args.is_empty() {
        let config = snapshot(root, next, &root.join("plugins/node_modules"))?;
        let items: Vec<_> = config
            .extensions
            .into_iter()
            .filter(|item| filter.is_none_or(|kind| item.kind == kind))
            .collect();
        return Ok(Some(json!(items)));
    }
    if operation == "list" && filter.is_none() {
        let selection = selection(args, operation)?;
        let target = selection.target;
        if target.name.is_some() || target.repo.starts_with("local:") {
            return Err("Expected a GitHub repository for the catalog".into());
        }
        return source.list(&target.repo, selection.reference).map(Some);
    }
    let all = entries(&next.config)?;
    if operation == "update" && args.is_empty() {
        for (kind, spec) in all {
            if filter.is_none_or(|wanted| kind == wanted) {
                fetch(root, next, &spec, Some(kind), source, false, None)?;
            }
        }
        return Ok(None);
    }
    if operation == "use" && filter != Some(Kind::Script) && args == ["default"] {
        next.config["theme"] = Value::Null;
        return Ok(None);
    }
    let selected = selection(args, operation)?;
    let id = selected.target.id();
    let existing = all
        .iter()
        .find(|(_, spec)| spec.target == selected.target)
        .map(|(kind, _)| *kind);
    if filter.is_some() && existing.is_some() && filter != existing {
        return Err(format!("Wrong kind for {id}"));
    }
    if operation == "add" {
        let spec = Spec {
            target: selected.target,
            enabled: true,
            reference: selected.reference.map(str::to_owned),
        };
        let kind = fetch(
            root,
            next,
            &spec,
            filter.or(existing),
            source,
            false,
            selected.expected,
        )?;
        let mut list = specs(&next.config, kind)?;
        if let Some(previous) = list.iter_mut().find(|e| e.target == spec.target) {
            *previous = spec;
        } else {
            list.push(spec);
        }
        next.config[kind.list()] = json!(list);
        return Ok(None);
    }

    let kind = existing.ok_or_else(|| format!("{id} is not installed"))?;
    let mut list = specs(&next.config, kind)?;
    let index = list
        .iter()
        .position(|e| e.target == selected.target)
        .ok_or("Missing package")?;
    let selected_theme = kind == Kind::Theme
        && next.config["theme"]
            .as_str()
            .map(package_id)
            .transpose()?
            .as_ref()
            == Some(&id);
    match operation {
        "remove" => {
            list.remove(index);
            next.lock.remove(&id);
            if selected_theme {
                next.config["theme"] = Value::Null;
            }
        }
        "update" => {
            fetch(
                root,
                next,
                &list[index],
                Some(kind),
                source,
                false,
                selected.expected,
            )?;
        }
        "enable" | "use" if operation == "enable" || kind == Kind::Theme => {
            installed(root, next, &list[index], kind)?;
            list[index].enabled = true;
            if kind == Kind::Theme {
                next.config["theme"] = json!(id);
            }
        }
        "disable" => {
            list[index].enabled = false;
            if selected_theme {
                next.config["theme"] = Value::Null;
            }
        }
        _ => return Err(format!("Unsupported operation for {id}: {operation}")),
    }
    next.config[kind.list()] = json!(list);
    Ok(None)
}

pub fn execute(root: &Path, args: &[String], source: &dyn Source) -> Result<Value> {
    let original = store::read(root)?;
    let mut next = original.clone();
    let args: Vec<_> = args.iter().map(String::as_str).collect();
    let (&action, args) = args.split_first().ok_or("Missing operation")?;
    match action {
        "preview" => return preview(root, args, source),
        "rollback" if args.len() <= 1 => {
            if args.first().is_some_and(|r| *r != revision(&original)) {
                return Err("Newer changes detected".into());
            }
            let backup: store::Backup = store::read_json(&root.join("hys.previous.json"))?;
            if backup.replaced_by != revision(&original) {
                return Err("Config changed since the last plugin operation".into());
            }
            next = backup.previous;
        }
        "legacy" => toggle_legacy(&mut next.config["compatibility"], args)?,
        "migrate" if args.is_empty() => migrate(root, &mut next)?,
        "fresh" if args.is_empty() && original.config == store::defaults() => {
            next.config["migrationSkipped"] = json!(true)
        }
        "sync" => {
            let locked = match args {
                ["--locked"] => true,
                [] => false,
                _ => return Err("Expected --locked".into()),
            };
            let all = entries(&next.config)?;
            next.lock
                .retain(|id, _| all.iter().any(|(_, s)| s.target.id() == *id));
            for (kind, spec) in all {
                let reuse = locked
                    || next
                        .lock
                        .get(&spec.target.id())
                        .is_some_and(|p| p.reference == spec.reference);
                fetch(root, &mut next, &spec, Some(kind), source, reuse, None)?;
            }
        }
        "script" | "plugin" | "theme" => {
            let filter = match action {
                "theme" => Some(Kind::Theme),
                "script" => Some(Kind::Script),
                _ => None,
            };
            if let Some(result) = manage(root, &mut next, filter, args, source)? {
                return Ok(result);
            }
        }
        _ => return Err(format!("Unknown command: {action}")),
    }
    let candidate = snapshot(root, &next, &root.join("plugins/node_modules"))?;
    let errors: Vec<_> = candidate
        .packages
        .iter()
        .filter_map(|p| p.error.as_ref().map(|e| format!("{}: {e}", p.name)))
        .collect();
    store::commit(root, &original, &next)?;
    Ok(json!({"extensions":candidate.extensions,"warnings":errors,"revision":candidate.revision}))
}

pub fn recover(root: &Path, failed: &str) -> Result<bool> {
    let current = store::read(root)?;
    let path = root.join("hys.previous.json");
    if revision(&current) != failed || !path.is_file() {
        return Ok(false);
    }
    let backup: store::Backup = store::read_json(&path)?;
    if backup.replaced_by != failed
        || (backup.previous.config["plugins"] == current.config["plugins"]
            && specs(&current.config, Kind::Script)?.iter().all(|s| {
                current.lock.get(&s.target.id()) == backup.previous.lock.get(&s.target.id())
            }))
    {
        return Ok(false);
    }
    store::commit(root, &current, &backup.previous)?;
    Ok(true)
}
