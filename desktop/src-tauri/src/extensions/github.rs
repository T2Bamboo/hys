use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use reqwest::blocking::Client;
use std::{io::Read, time::Duration};

pub struct Github(Client);

impl Github {
    pub fn new() -> Result<Self> {
        let client = Client::builder()
            .user_agent(concat!("Hys/", env!("CARGO_PKG_VERSION")))
            .timeout(Duration::from_secs(20))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map_err(|e| e.to_string())?;
        Ok(Self(client))
    }
}

impl Source for Github {
    fn request(&self, repo: &str, path: &str, params: &[(&str, &str)]) -> Result<Value> {
        let url = format!("https://api.github.com/repos/{repo}/{path}");
        let response = self
            .0
            .get(url)
            .query(params)
            .send()
            .map_err(|e| format!("GitHub: {e}"))?;
        if response.status() == reqwest::StatusCode::NOT_FOUND
            && path == "contents/hys-extension.json"
        {
            return Err(format!(
                "Missing {MANIFEST} in {repo}. For a plugin store, pass --name NAME"
            ));
        }
        if !response.status().is_success() {
            return Err(format!("GitHub {repo}/{path}: {}", response.status()));
        }
        let mut bytes = Vec::new();
        response
            .take((2 * MAX_BYTES + 1) as u64)
            .read_to_end(&mut bytes)
            .map_err(io_error)?;
        if bytes.len() > 2 * MAX_BYTES {
            return Err("GitHub response too large".into());
        }
        serde_json::from_slice(&bytes).map_err(|e| e.to_string())
    }
}

pub trait Source {
    fn request(&self, repo: &str, path: &str, params: &[(&str, &str)]) -> Result<Value>;

    fn commit(&self, repo: &str, reference: Option<&str>) -> Result<String> {
        match reference {
            Some(sha) if valid_commit(sha) => Ok(sha.to_ascii_lowercase()),
            _ => {
                let mut params = vec![("per_page", "1")];
                if let Some(r) = reference {
                    check_ref(r)?;
                    params.push(("sha", r))
                }
                let commits = self.request(repo, "commits", &params)?;
                Ok(commits[0]["sha"]
                    .as_str()
                    .filter(|s| valid_commit(s))
                    .ok_or("Missing GitHub commit")?
                    .to_owned())
            }
        }
    }

    fn read(&self, repo: &str, sha: &str, path: &str) -> Result<String> {
        let file = self.request(repo, &format!("contents/{path}"), &[("ref", sha)])?;
        if file["type"] != "file"
            || file["path"] != path
            || file["encoding"] != "base64"
            || file["size"].as_u64().unwrap_or(u64::MAX) > MAX_BYTES as u64
        {
            return Err(format!("Expected {path} (maximum 1 MiB)"));
        }
        let data = file["content"].as_str().ok_or("Missing file contents")?;
        let bytes = STANDARD
            .decode(data.replace(['\n', '\r'], ""))
            .map_err(|e| e.to_string())?;
        String::from_utf8(bytes).map_err(|e| e.to_string())
    }

    fn list(&self, repo: &str, reference: Option<&str>) -> Result<Value> {
        let sha = self.commit(repo, reference)?;
        let data = self.read(repo, &sha, catalog::FILE)?;
        let metadata = catalog::Catalog::parse(&data)?;
        Ok(json!({"repo":repo,"commit":sha,"catalog":metadata}))
    }

    fn download(&self, target: &Target, reference: Option<&str>) -> Result<(String, Bundle)> {
        let repo = &target.repo;
        let sha = self.commit(repo, reference)?;
        let (metadata, entry) = if let Some(name) = &target.name {
            let data = self.read(repo, &sha, catalog::FILE)?;
            let catalog = catalog::Catalog::parse(&data)?;
            let (entry, manifest) = catalog.select(name)?;
            let metadata = serde_json::to_string(&manifest).map_err(|e| e.to_string())?;
            (metadata, entry.to_owned())
        } else {
            let data = self.read(repo, &sha, MANIFEST)?;
            let entry = parse_manifest(&data)?.entry;
            (data, entry)
        };
        let source = self.read(repo, &sha, &entry)?;
        Ok((sha, Bundle::new(metadata, source)?))
    }
}
