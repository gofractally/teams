// Only the read-only subset of github-client-api is exposed to Teams.
use super::{me, Error, Remote, Result};
use teams_client_api::{BranchTip, CommitSummary, RepoAccess};

psibase_client_plugin::interface! {
    pub trait Api = "github" {
        /// Request a repository read grant, never write, discovery or identity access.
        fn request_repository(repo: String) -> [u8; 16];
        /// Check the caller's read grant for one repository.
        fn repository_access(repo: String) -> RepoAccess;
        /// Collect a repository decision. Identity and account-wide requests are excluded.
        fn poll_repository(id: [u8; 16]) -> RepoAccess;
        /// The first 100 branch names and object IDs. Read only.
        fn repository_branches(repo: String, grant: [u8; 16], job: [u8; 16]) -> Vec<BranchTip>;
        /// Up to five subjects starting at the supplied commit. Read only.
        fn recent_commits(repo: String, grant: [u8; 16], job: [u8; 16], sha: [u8; 20]) -> Vec<CommitSummary>;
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
