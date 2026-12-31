use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};

const PLUGIN: &str = r#"{"apiVersion":1,"kind":"script","name":"Status","version":"1.0.0","entry":"dist/index.cjs"}"#;
const SCRIPT: &str = "exports.activate = hys => hys.commands.register('status.show', () => {})";
const THEME: &str =
    r#"{"apiVersion":1,"kind":"theme","name":"Midnight","version":"1.0.0","entry":"theme.json"}"#;
const PALETTE: &str = r##"{"backgroundColor":"#252525"}"##;

#[test]
fn old_plugin_manifests_are_reported_as_scripts() {
    let previous = PLUGIN.replace("\"script\"", "\"plugin\"");
    let manifest = parse_manifest(&previous).unwrap();
    assert_eq!(manifest.kind, Kind::Script);
    assert_eq!(json!(manifest)["kind"], "script");
    let profile = Profile::new();
    profile.run("script add test/status", 'a').unwrap();
    let scripts = profile.run("script list", '-').unwrap();
    assert_eq!(scripts[0]["kind"], "script");
    assert_eq!(scripts, profile.run("plugin list", '-').unwrap());
}

const CATALOG: &str = r#"{
    "manifest_version":2, "api_version":1, "kind":"plugins_pack",
    "id":"test.store", "name":"Store", "version":"1.0.0",
    "items":[
        {"id":"status","name":"Status","kind":"script","version":"1.0.0","entry":"status/dist/index.cjs"},
        {"id":"midnight","name":"Midnight","kind":"theme","version":"1.0.1","entry":"midnight/theme.json"}
    ]
}"#;

struct Remote(char);

impl github::Source for Remote {
    fn request(&self, repo: &str, path: &str, query: &[(&str, &str)]) -> Result<Value> {
        assert_ne!(self.0, '-', "unexpected network call");
        let commit = self.0.to_string().repeat(40);

        if path == "commits" {
            assert_eq!(query[0], ("per_page", "1"));

            return Ok(json!([{"sha":commit}]));
        }
        assert_eq!(query, &[("ref", commit.as_str())]);
        let file = path.strip_prefix("contents/").unwrap();
        let data = match (repo, file) {
            ("test/store", "plugin.json") => CATALOG,
            ("test/store", "status/dist/index.cjs") => SCRIPT,
            ("test/store", "midnight/theme.json") => PALETTE,
            ("test/status", MANIFEST) => PLUGIN,
            ("test/status", "dist/index.cjs") => SCRIPT,
            ("test/midnight", MANIFEST) => THEME,
            ("test/midnight", "theme.json") => PALETTE,
            _ => return Err("404".into()),
        };
        Ok(
            json!({"type":"file","path":file,"encoding":"base64","size":data.len(),"content":STANDARD.encode(data)}),
        )
    }
}

impl Profile {
    fn run(&self, command: &str, head: char) -> Result<Value> {
        let args = command
            .split_whitespace()
            .map(String::from)
            .collect::<Vec<_>>();
        manager::execute(&self.0, &args, &Remote(head))
    }

    fn snapshot(&self) -> Config {
        manager::snapshot(
            &self.0,
            &store::read(&self.0).unwrap(),
            &self.0.join("plugins/node_modules"),
        )
        .unwrap()
    }
}

#[test]
fn preview_install_offline_sync_repair_update_and_undo() {
    let profile = Profile::new();
    let preview = profile
        .run("preview https://github.com/Test/Status.git", 'a')
        .unwrap();
    assert!(profile.snapshot().packages.is_empty());
    let add = format!(
        "plugin add test/status --expect {}",
        preview["commit"].as_str().unwrap()
    );
    assert!(profile.run(&add, 'b').is_err());
    profile.run(&add, 'a').unwrap();
    profile
        .run("theme add test/midnight --ref v1", 'a')
        .unwrap();
    profile.run("theme use test/midnight", '-').unwrap();
    profile.run("sync --locked", '-').unwrap();
    let active = profile.snapshot();
    assert_eq!(active.theme["backgroundColor"], "#252525");
    assert_eq!(active.packages[0].files["dist/index.cjs"], SCRIPT);
    let state = store::read(&profile.0).unwrap();
    let repo = "test/status";
    let cache = store::path(&profile.0, repo, state.lock.get(repo)).unwrap();
    fs::write(cache.join("dist/index.cjs"), "modified").unwrap();
    assert!(profile.snapshot().packages.is_empty());
    profile.run("sync --locked", 'a').unwrap();
    assert_eq!(profile.snapshot().packages.len(), 1);
    assert!(profile.run("theme update", 'b').is_err());
    profile.run("script update", 'b').unwrap();
    assert_eq!(
        store::read(&profile.0).unwrap().lock[repo].commit,
        "b".repeat(40)
    );
    profile.run("rollback", '-').unwrap();
    assert!(store::read(&profile.0).unwrap() == state);
    profile.run("theme remove test/midnight", '-').unwrap();
    assert!(profile.snapshot().theme.is_null());
    profile.run("plugin disable test/status", '-').unwrap();
    assert!(profile.snapshot().packages.is_empty());
    profile.run("plugin enable test/status", '-').unwrap();
    assert_eq!(profile.snapshot().packages.len(), 1);
    profile.run("plugin remove test/status", '-').unwrap();
    assert!(store::read(&profile.0).unwrap().lock.is_empty());
}

#[test]
fn migration_is_explicit_and_native_theme_takes_precedence() {
    let profile = Profile::new();
    let legacy = json!({
        "config":{"fontSize":16, "backgroundColor":"#000000", "foregroundColor":"#fff",
            "colors":{"blue":"#0A2FC4","red":"#123456"}, "defaultProfile":"work","profiles":[{"name":"work","config":{"fontSize":18}}]},
        "plugins":["shades-of-purple-hyper@1.2.0","hyper-transparent-dynamic","other"],
        "useHyperPlugins":true, "keymaps":{"status.show":"ctrl+1"}
    });
    fs::write(profile.0.join("hyper.json"), legacy.to_string()).unwrap();
    let fresh = profile.snapshot();
    assert!(fresh.migration_available && fresh.packages.is_empty());
    profile.run("migrate", '-').unwrap();
    assert!(profile.run("migrate", '-').is_err());
    assert_eq!(
        store::read_json::<Value>(&profile.0.join("hyper.before-hys.json")).unwrap(),
        legacy
    );
    let migrated = profile.snapshot();
    assert!(!migrated.migration_available);
    let config = &migrated.settings["config"];
    assert!(config.get("backgroundColor").is_none());
    assert!(config.get("foregroundColor").is_none());
    assert_eq!(config["colors"], json!({"red":"#123456"}));
    assert_eq!(
        migrated.settings["config"]["profiles"][0]["config"]["fontSize"],
        18
    );
    assert_eq!(migrated.settings["keymaps"]["status.show"], "ctrl+1");
    assert_eq!(migrated.packages.len(), 3);
    profile.run("legacy disable other", '-').unwrap();
    assert_eq!(profile.snapshot().packages.len(), 2);
    assert_eq!(profile.snapshot().legacy.len(), 3);
    profile.run("legacy enable other", '-').unwrap();
    assert_eq!(profile.snapshot().packages.len(), 3);
    assert!(profile.run("legacy enable unknown", '-').is_err());
    assert!(migrated.packages.iter().all(|p| p.error.is_some()));
    let local = profile.0.join("extensions/local/midnight");
    fs::create_dir_all(&local).unwrap();
    fs::write(local.join(MANIFEST), THEME).unwrap();
    fs::write(local.join("theme.json"), PALETTE).unwrap();
    profile.run("theme add local:midnight", '-').unwrap();
    profile.run("theme use local:midnight", '-').unwrap();
    let themed = profile.snapshot();
    assert_eq!(themed.packages.len(), 1);
    assert_eq!(themed.packages[0].name, "other");
    profile.run("theme use default", '-').unwrap();
    assert_eq!(profile.snapshot().packages.len(), 3);
}

#[test]
fn stale_writes_recovery_and_interrupted_commit() {
    let profile = Profile::new();
    let before = store::read(&profile.0).unwrap();
    let failed = profile.run("plugin add test/status", 'a').unwrap();
    assert!(store::commit(&profile.0, &before, &before).is_err());
    assert!(!manager::recover(&profile.0, "stale").unwrap());
    assert!(manager::recover(&profile.0, failed["revision"].as_str().unwrap()).unwrap());
    assert!(store::read(&profile.0).unwrap() == before);
    fs::write(
        profile.0.join(".hys-transaction"),
        serde_json::to_vec(&before).unwrap(),
    )
    .unwrap();
    fs::write(profile.0.join("hys.lock"), "broken").unwrap();
    assert!(store::read(&profile.0).unwrap() == before);
}

#[test]
fn rejects_invalid_inputs_before_install() {
    for invalid in [
        "../test",
        "a/b/../c",
        "https://other.org/a/b",
        "local:..",
        "local:/tmp",
    ] {
        assert!(repo_id(invalid).is_err());
    }
    assert!(parse_manifest(&PLUGIN.replace("dist/index.cjs", "../index.cjs")).is_err());
    assert!(theme(r##"{"css":"#fff"}"##).is_err());
    assert!(theme(r#"{"colors":{"green":"oops"}}"#).is_err());
    let profile = Profile::new();
    assert!(profile.run("theme add test/status", 'a').is_err());
    assert!(profile.run("plugin add test/missing", 'a').is_err());
    assert!(store::read(&profile.0).unwrap().lock.is_empty());
}

#[test]
fn packages_from_one_catalog_have_independent_lifecycles() {
    let profile = Profile::new();
    let remote = profile.run("plugin list test/store", 'a').unwrap();
    assert_eq!(remote["catalog"]["items"][1]["id"], "midnight");
    let preview = profile
        .run("preview test/store --name midnight", 'a')
        .unwrap();
    assert_eq!(preview["manifest"]["kind"], "theme");
    assert_eq!(preview["id"], "test/store#midnight");
    profile
        .run("plugin add Test/Store --name status", 'a')
        .unwrap();
    profile
        .run("plugin add test/store --ref v1 --name midnight", 'a')
        .unwrap();
    profile
        .run("theme use test/store --name midnight", '-')
        .unwrap();
    profile.run("sync --locked", '-').unwrap();
    let state = store::read(&profile.0).unwrap();
    assert_eq!(state.lock.len(), 2);
    assert_eq!(state.config["themes"][0]["name"], "midnight");
    assert_eq!(state.config["plugins"][0]["name"], "status");
    assert_eq!(state.config["theme"], "test/store#midnight");
    let active = profile.snapshot();
    assert_eq!(active.packages[0].name, "test/store#status");
    assert_eq!(active.theme["backgroundColor"], "#252525");
    let list = profile.run("plugin list", '-').unwrap();
    assert_eq!(list.as_array().unwrap().len(), 2);
    assert_eq!(list[0]["kind"], "script");
    assert_eq!(list[1]["kind"], "theme");
    profile
        .run("plugin update test/store --name status", 'b')
        .unwrap();
    let updated = store::read(&profile.0).unwrap();
    assert_eq!(updated.lock["test/store#status"].commit, "b".repeat(40));
    assert_eq!(
        updated.lock["test/store#midnight"],
        state.lock["test/store#midnight"]
    );
    profile
        .run("plugin disable test/store#status", '-')
        .unwrap();
    assert!(profile.snapshot().packages.is_empty());
    profile
        .run("plugin remove test/store --name status", '-')
        .unwrap();
    assert_eq!(profile.snapshot().theme["backgroundColor"], "#252525");
    profile
        .run("plugin remove test/store#midnight", '-')
        .unwrap();
    assert!(profile.snapshot().theme.is_null());
    profile.run("rollback", '-').unwrap();
    assert_eq!(profile.snapshot().theme["backgroundColor"], "#252525");
}

#[test]
fn invalid_catalog_entries_and_selectors_are_rejected() {
    for bad in [
        CATALOG.replace("midnight", "status"),
        CATALOG.replace("status/dist/index.cjs", "../dist/index.cjs"),
        CATALOG.replace("midnight/theme.json", "status/theme.json"),
        CATALOG.replace("plugins_pack", "characters_pack"),
        CATALOG.replace(r#""api_version":1"#, r#""api_version":9"#),
    ] {
        assert!(catalog::Catalog::parse(&bad).is_err());
    }
    let profile = Profile::new();
    for args in [
        "plugin add test/store --name ../status",
        "plugin add test/store --name",
        "plugin add test/store#midnight --name status",
        "plugin add test/store --name missing",
        "script add test/store --name midnight",
    ] {
        assert!(profile.run(args, 'a').is_err());
    }
    assert!(store::read(&profile.0).unwrap().lock.is_empty());
}

#[test]
fn switches_persist_and_only_one_theme_can_be_active() {
    let profile = Profile::new();
    profile
        .run("plugin add test/store --name status", 'a')
        .unwrap();
    profile
        .run("plugin add test/store --name midnight", 'a')
        .unwrap();
    profile.run("theme add test/midnight", 'a').unwrap();
    let initial = store::read(&profile.0).unwrap();
    let items = profile.run("plugin list", '-').unwrap();
    assert_eq!(items[0]["displayName"], "Status");
    assert_eq!(items[1]["enabled"], false);
    profile
        .run("theme enable test/store#midnight", '-')
        .unwrap();
    assert_eq!(profile.snapshot().theme["backgroundColor"], "#252525");
    profile.run("plugin enable test/midnight", '-').unwrap();
    let themes = profile.run("theme list", '-').unwrap();
    assert_eq!(themes[0]["enabled"], false);
    assert_eq!(themes[1]["enabled"], true);
    profile
        .run("theme disable test/store#midnight", '-')
        .unwrap();
    assert_eq!(
        store::read(&profile.0).unwrap().config["theme"],
        "test/midnight"
    );
    profile.run("plugin disable test/midnight", '-').unwrap();
    profile
        .run("script disable test/store#status", '-')
        .unwrap();
    let disabled = profile.snapshot();
    assert!(disabled.theme.is_null());
    assert!(disabled.packages.is_empty());
    assert_eq!(disabled.extensions.len(), 3);
    profile.run("script enable test/store#status", '-').unwrap();
    assert_eq!(profile.snapshot().packages.len(), 1);
    assert_eq!(store::read(&profile.0).unwrap().lock, initial.lock);
}
