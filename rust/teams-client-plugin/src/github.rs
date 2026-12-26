// The same four typed methods as github-client-api. No owner settings,
// arbitrary requests, token fields or write operations cross this boundary.
use super::{is_id, me, new_id, Error, Remote, Result};
psibase_client_plugin::interface! {
    pub trait Api = "github" {
        fn status(repo: String) -> String;
        fn authorize(repo: String, write: bool) -> String;
        fn poll(id: String) -> String;
        fn execute(repo: String, grant: String, job: String, operation: String) -> String;
    }
}

pub(super) fn provider() -> api::Proxy<Remote> {
    api::Proxy(Remote::new("github"))
}

pub(super) fn repository(repo: &str) -> Result<()> {
    me()?;
    if let Some((owner, name)) = repo.split_once('/') {
        if (1..=39).contains(&owner.len())
            && !owner.starts_with('-')
            && !owner.ends_with('-')
            && owner
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || c == b'-')
            && (1..=100).contains(&name.len())
            && !matches!(name, "." | "..")
            && name
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
            && !repo.to_ascii_lowercase().contains("github_pat_")
        {
            return Ok(());
        }
    }
    Err(Error::new("Choose one GitHub repository."))
}

pub(super) async fn read(repo: String, grant: String, sha: String) -> Result<String> {
    repository(&repo)?;
    if !is_id(&grant) {
        return Err(Error::new("Invalid GitHub grant."));
    }
    let operation = if sha.is_empty() {
        r#"{"op":"branches","page":1}"#.to_owned()
    } else if sha.len() == 40
        && sha
            .bytes()
            .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
    {
        format!(r#"{{"op":"history","sha":"{sha}","page":1}}"#)
    } else {
        return Err(Error::new("Invalid Git revision."));
    };
    provider().execute(repo, grant, new_id()?, operation).await
}
