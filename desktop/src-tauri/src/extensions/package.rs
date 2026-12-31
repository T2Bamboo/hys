use super::*;
use sha2::{Digest, Sha256};

pub const MANIFEST: &str = "hys-extension.json";
pub const MAX_BYTES: usize = 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    #[serde(alias = "plugin")]
    Script,
    Theme,
}

impl Kind {
    pub fn list(self) -> &'static str {
        match self {
            Self::Script => "plugins",
            Self::Theme => "themes",
        }
    }
    pub fn entry(self) -> &'static str {
        match self {
            Self::Script => "dist/index.cjs",
            Self::Theme => "theme.json",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Manifest {
    pub api_version: u32,
    pub kind: Kind,
    pub name: String,
    pub version: String,
    pub entry: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Pin {
    pub commit: String,
    pub manifest: Manifest,
    pub manifest_hash: String,
    pub entry_hash: String,
    #[serde(rename = "ref")]
    pub reference: Option<String>,
}

pub struct Bundle {
    pub metadata: String,
    pub source: String,
    pub manifest: Manifest,
}

/// A repository may serve a root package or one package per named folder.
#[derive(Clone, Deserialize, Serialize, PartialEq, Eq)]
pub struct Target {
    pub repo: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
}

impl Target {
    pub fn parse(input: &str, name: Option<&str>) -> Result<Self> {
        let (repo, name) = match input.split_once('#') {
            Some(_) if name.is_some() => return Err("Package name supplied twice".into()),
            Some((repo, name)) => (repo, Some(name)),
            None => (input, name),
        };
        let repo = repo_id(repo)?;
        if let Some(name) = name {
            if repo.starts_with("local:") {
                return Err("Use local:NAME for a local package".into());
            }
            check_name(name)?;
        }
        Ok(Self {
            repo,
            name: name.map(str::to_owned),
        })
    }

    pub fn id(&self) -> String {
        match &self.name {
            Some(name) => format!("{}#{name}", self.repo),
            None => self.repo.clone(),
        }
    }
}

pub fn check_name(name: &str) -> Result<()> {
    if name.is_empty()
        || name.len() > 100
        || !name.as_bytes()[0].is_ascii_alphanumeric()
        || !name
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        || name.ends_with('-')
    {
        return Err("Expected a lowercase package name such as hys-status".into());
    }
    Ok(())
}

pub fn package_id(input: &str) -> Result<String> {
    Ok(Target::parse(input, None)?.id())
}

pub fn repo_id(input: &str) -> Result<String> {
    let path = input
        .trim()
        .strip_prefix("https://github.com/")
        .unwrap_or(input.trim())
        .trim_end_matches('/');
    let path = path.strip_suffix(".git").unwrap_or(path);
    let valid = |part: &str| {
        !part.is_empty()
            && part.len() <= 100
            && !part.starts_with(['.', '-'])
            && !part.ends_with('.')
            && part
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
    };
    if let Some(local) = path.strip_prefix("local:") {
        if valid(local) {
            return Ok(format!("local:{local}"));
        }
    } else if let Some((owner, name)) = path.split_once('/') {
        if valid(owner) && valid(name) {
            return Ok(path.to_ascii_lowercase());
        }
    }
    Err(format!(
        "Expected owner/repo, a GitHub URL or local:name, got {input}"
    ))
}

pub fn check_ref(reference: &str) -> Result<()> {
    if reference.is_empty()
        || reference.len() > 200
        || reference.contains("..")
        || reference.starts_with('/')
        || !reference
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"-._/+".contains(&c))
    {
        return Err("Invalid GitHub ref".into());
    }
    Ok(())
}

pub fn valid_commit(sha: &str) -> bool {
    sha.len() == 40 && sha.bytes().all(|b| b.is_ascii_hexdigit())
}

pub fn digest(data: &str) -> String {
    format!("{:x}", Sha256::digest(data.as_bytes()))
}

pub fn parse_manifest(data: &str) -> Result<Manifest> {
    let manifest: Manifest = serde_json::from_str(data).map_err(|e| format!("{MANIFEST}: {e}"))?;
    manifest.validate()?;
    Ok(manifest)
}

impl Manifest {
    pub fn validate(&self) -> Result<()> {
        if self.api_version != 1
            || self.entry != self.kind.entry()
            || self.name.trim().is_empty()
            || self.name.len() > 100
            || self.name.chars().any(char::is_control)
        {
            return Err("Expected API v1, a display name and the standard entry file".into());
        }
        semver::Version::parse(&self.version).map_err(|e| format!("Invalid version: {e}"))?;
        Ok(())
    }
}

pub fn theme(source: &str) -> Result<Value> {
    let data: Value = serde_json::from_str(source).map_err(|e| format!("theme.json: {e}"))?;
    let colors = &store::bundled_settings()["settings"]["colors"];
    let fields = data.as_object().ok_or("Theme must be a JSON object")?;
    if fields.is_empty() {
        return Err("Empty theme".into());
    }
    let color = |key: &str, value: &Value| -> Result<()> {
        let hex = value
            .as_str()
            .and_then(|s| s.strip_prefix('#'))
            .unwrap_or("");
        if !matches!(hex.len(), 3 | 4 | 6 | 8) || !hex.bytes().all(|c| c.is_ascii_hexdigit()) {
            return Err(format!("Invalid hex color: {key}"));
        }
        Ok(())
    };
    for (key, value) in fields {
        match key.as_str() {
            "backgroundColor" | "foregroundColor" | "cursorColor" | "cursorAccentColor"
            | "selectionColor" | "borderColor" => color(key, value)?,
            "vibrancy"
                if matches!(
                    value.as_str(),
                    Some("dark" | "light" | "sidebar" | "window")
                ) => {}
            "colors" => {
                for (name, v) in value.as_object().ok_or("Expected an ANSI color map")? {
                    if colors.get(name).is_none() {
                        return Err(format!("Unsupported color {name}"));
                    }
                    color(name, v)?;
                }
            }
            _ => return Err(format!("Unsupported theme field: {key}")),
        }
    }
    Ok(data)
}

impl Bundle {
    pub fn new(metadata: String, source: String) -> Result<Self> {
        let manifest = parse_manifest(&metadata)?;
        if source.trim().is_empty() || source.len() > MAX_BYTES || metadata.len() > MAX_BYTES {
            return Err("Invalid plugin file size".into());
        }
        if manifest.kind == Kind::Theme {
            theme(&source)?;
        }
        Ok(Self {
            metadata,
            source,
            manifest,
        })
    }

    pub fn read(folder: &Path) -> Result<Self> {
        let read = |name: &str| -> Result<String> {
            let path = folder.join(name);
            let meta =
                fs::symlink_metadata(&path).map_err(|e| format!("{}: {e}", path.display()))?;
            if !meta.is_file()
                || meta.len() > MAX_BYTES as u64
                || !path
                    .canonicalize()
                    .map_err(io_error)?
                    .starts_with(folder.canonicalize().map_err(io_error)?)
            {
                return Err(format!("Invalid file {name}"));
            }
            fs::read_to_string(path).map_err(io_error)
        };
        let data = read(MANIFEST)?;
        let entry = parse_manifest(&data)?.entry;
        Self::new(data, read(&entry)?)
    }

    pub fn local_id(&self) -> String {
        format!(
            "local:{}",
            digest(&format!(
                "{}:{}",
                digest(&self.metadata),
                digest(&self.source)
            ))
        )
    }

    pub fn pin(&self, commit: String, reference: Option<String>) -> Pin {
        Pin {
            commit,
            reference,
            manifest: self.manifest.clone(),
            manifest_hash: digest(&self.metadata),
            entry_hash: digest(&self.source),
        }
    }

    pub fn verify(&self, expected: &Pin) -> Result<()> {
        if &self.pin(expected.commit.clone(), expected.reference.clone()) != expected {
            return Err("Files differ from hys.lock".into());
        }
        Ok(())
    }
}
