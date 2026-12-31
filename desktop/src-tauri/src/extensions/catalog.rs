use super::*;

pub const FILE: &str = "plugin.json";

#[derive(Serialize, Deserialize)]
pub struct Catalog {
    manifest_version: u32,
    api_version: u32,
    id: String,
    name: String,
    version: String,
    kind: String,
    #[serde(default)]
    requires: Vec<Value>,
    items: Vec<CatalogItem>,
    #[serde(flatten)]
    metadata: BTreeMap<String, Value>,
}

#[derive(Serialize, Deserialize)]
struct CatalogItem {
    id: String,
    name: String,
    kind: Kind,
    version: String,
    entry: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    description: Option<String>,
    #[serde(flatten)]
    metadata: BTreeMap<String, Value>,
    #[serde(default)]
    requires: Vec<Value>,
}

impl Catalog {
    pub fn parse(data: &str) -> Result<Self> {
        let catalog: Catalog = serde_json::from_str(data).map_err(|e| format!("{FILE}: {e}"))?;
        if catalog.manifest_version != 2
            || catalog.api_version != 1
            || catalog.kind != "plugins_pack"
        {
            return Err("Expected a plugins_pack with manifest_version 2 and api_version 1".into());
        }
        if catalog.id.trim().is_empty()
            || catalog.name.trim().is_empty()
            || catalog.items.is_empty()
        {
            return Err("The plugin catalog needs an id, a name and at least one item".into());
        }
        semver::Version::parse(&catalog.version)
            .map_err(|e| format!("Invalid catalog version: {e}"))?;
        if !catalog.requires.is_empty() {
            return Err("Bundle dependencies before publishing a plugin catalog".into());
        }
        let mut ids = HashSet::new();
        for item in &catalog.items {
            check_name(&item.id)?;
            if !ids.insert(&item.id) {
                return Err(format!("Duplicate plugin id: {}", item.id));
            }
            if !item.requires.is_empty() {
                return Err(format!(
                    "Bundle dependencies for {} before publishing",
                    item.id
                ));
            }
            let path = format!("{}/{}", item.id, item.kind.entry());
            if item.entry != path && item.entry != format!("plugins/{path}") {
                return Err(format!(
                    "Invalid entry for {}. Expected {path} or plugins/{path}",
                    item.id
                ));
            }
            item.manifest().validate()?;
        }
        Ok(catalog)
    }

    pub fn select(&self, id: &str) -> Result<(&str, Manifest)> {
        let item = self
            .items
            .iter()
            .find(|item| item.id == id)
            .ok_or_else(|| format!("No plugin named {id} in {FILE}"))?;
        Ok((&item.entry, item.manifest()))
    }
}

impl CatalogItem {
    // Each cached package uses the same relative paths as a standalone plugin.
    fn manifest(&self) -> Manifest {
        Manifest {
            api_version: 1,
            name: self.name.clone(),
            kind: self.kind,
            version: self.version.clone(),
            entry: self.kind.entry().to_owned(),
        }
    }
}
