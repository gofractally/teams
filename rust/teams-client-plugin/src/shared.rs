//! Personal data. Supervisor can carry these rows with both Teams plugins
//! closed. Only a view can ask Vault to open them. Never populate Joined,
//! Held.files, grants or any write path from a replicated projection.

use super::*;
use pcp::{page::ScanPage, Batch, Row};
use psibase_app_keys::sha256;

const LABEL: &str = "personal";
const DOMAIN: &[u8] = b"teams/1/personal";
type Slot = [u8; 32];
type Id = [u8; 16];

// A random writer per local store, deliberately outside shared/v1. Independent
// read frontiers must survive concurrent offline edits on different devices.
#[derive(Clone, PsszPack, PsszUnpack, psio::PsszView, ToPsszSchema)]
pub struct Writer {
    account: u64,
    id: Id,
}
table!(Writer, persistent, u64, |r| r.account);

#[derive(Clone, PsszPack, PsszUnpack, psio::PsszView, ToPsszSchema)]
pub struct Read {
    slot: Slot,
    writer: Id,
    sealed: Vec<u8>,
}
table!(Read as "shared/v1/Read", persistent, (Slot, Id), |r| (r.slot, r.writer));

#[derive(Clone, PsszPack, PsszUnpack, psio::PsszView, ToPsszSchema)]
pub struct Recent {
    slot: Slot,
    id: Id,
    sealed: Vec<u8>,
}
table!(Recent as "shared/v1/Recent", persistent, (Slot, Id), |r| (r.slot, r.id));

#[derive(Clone, PsszPack, PsszUnpack, psio::PsszView, ToPsszSchema)]
pub struct Writing {
    slot: Slot,
    sealed: Vec<u8>,
}
table!(Writing as "shared/v1/Draft", persistent, Slot, |r| r.slot);

// Only an invalidation. The source record contains team keys and stays
// in Files. A warm peer re-opens its own verified record on the next read.
#[derive(Clone, PsszPack, PsszUnpack, psio::PsszView, ToPsszSchema)]
pub struct ProfileStamp {
    owner: Id,
    digest: [u8; 32],
}
table!(ProfileStamp as "shared/v1/Profile", persistent, Id, |r| r.owner);

pub async fn profile_written(user: &str, ciphertext: &[u8]) -> Result<()> {
    let owner = profile(check(user)?);
    Table::<ProfileStamp>::new()
        .put(&ProfileStamp {
            owner,
            digest: sha256(ciphertext),
        })
        .await
}

#[derive(PsszPack, PsszUnpack)]
struct Display {
    line: Line,
    expires: u64,
}

fn id(text: impl AsRef<[u8]>) -> Id {
    sha256(text.as_ref())[..16].try_into().unwrap()
}

fn profile(account: u64) -> Id {
    id(psio::to_pssz(&("teams/profile", account)))
}

fn prefix(account: u64, team: &Id) -> Id {
    id(psio::to_pssz(&(account, team)))
}

fn slot(account: u64, team: &Id, conversation: &str) -> Slot {
    let mut place = [0u8; 32];
    place[..16].copy_from_slice(&prefix(account, team));
    place[16..].copy_from_slice(&id(conversation));
    place
}

fn valid(conversation: &str) -> bool {
    is_channel_name(conversation) || conversation.strip_prefix('@').is_some_and(is_account)
}

fn watch(user: &str, team: &Id) -> Result<u64> {
    let account = check(user)?;
    STATE.with(|s| {
        s.borrow_mut().watched.insert(team.to_owned());
    });
    Ok(account)
}

fn check(user: &str) -> Result<u64> {
    if held_of() != user || host::user() != user {
        return Err(Error::new("signed-in account changed"));
    }
    fold::number(user).ok_or_else(|| Error::new("invalid account"))
}

// Bind a record to the exact table and primary key inside its seal.
// Vault supplies both points. No row supplies key material. The secret
// lives only for this operation. seal_with adds a fresh salt per write.
fn context<R: Row>(key: &R::Key) -> Vec<u8> {
    psio::to_pssz(&(R::NAME, psio::to_key(key)))
}

async fn unlock(user: &str) -> Result<[u8; 32]> {
    check(user)?;
    let point = host::app_pub(LABEL).await?;
    if point.len() != 33 {
        return Err(Error::new("invalid personal key"));
    }
    check(user)?;
    let answers = host::app_decap(
        host::AppKey::plain(LABEL),
        point.clone(),
        vec![host::DecapItem {
            eph: point,
            context: DOMAIN.to_vec(),
        }],
    )
    .await?;
    check(user)?;
    answers
        .first()
        .and_then(|v| v.as_slice().try_into().ok())
        .ok_or_else(|| Error::new("missing personal key"))
}

// Use the SDK's persistent table API. Keep sealed payloads in the page and
// validate both the host cursor and the in-row key before decryption.
async fn visit<R: Row + psio::pssz::PsszValidate<psio::Pssz>>(
    user: &str,
    prefix: &[u8],
    secret: &mut Option<[u8; 32]>,
    mut take: impl FnMut(&[u8; 32], &[u8], psio::PsszView<'_, R>) -> Result<()>,
) -> Result<()> {
    let mut after = prefix.to_vec();
    loop {
        let page = host::proxy()
            .table_scan(
                R::NAME.to_string(),
                ScanPage {
                    after: Some(after.clone()),
                    ..ScanPage::first(16)
                },
            )
            .await?;
        check(user)?;
        if page.edges.is_empty() {
            return Ok(());
        }
        for edge in &page.edges {
            let key = edge.cursor.clone();
            if key <= after {
                return Err(Error::new("invalid personal row order"));
            }
            if !key.starts_with(prefix) {
                return Ok(());
            }
            let row = psio::PsszView::<R>::new(&edge.node)
                .map_err(|_| Error::new("invalid personal row"))?;
            if secret.is_none() {
                *secret = Some(unlock(user).await?);
                check(user)?;
            }
            take(secret.as_ref().unwrap(), &key, row)?;
            after = key;
        }
        if !page.page_info.has_next_page {
            return Ok(());
        }
    }
}

pub async fn drafts(user: &str, team: &Id, only: Option<&str>) -> Result<Vec<api::Draft>> {
    let account = watch(user, team)?;
    let mut drafts = Vec::new();
    let mut read = |secret: &[u8; 32], key: Slot, sealed: &[u8]| {
        if let Some(d) = open_with(secret, context::<Writing>(&key), sealed)
            .and_then(|bytes| psio::from_pssz::<api::Draft>(&bytes).ok())
            .filter(|d| valid(&d.conversation) && key == slot(account, team, &d.conversation))
        {
            drafts.push(d);
        }
    };
    if let Some(conversation) = only {
        let key = slot(account, team, conversation);
        if let Some(row) = Table::<Writing>::new()
            .get(&key)
            .await?
            .filter(|row| row.slot == key)
        {
            read(&unlock(user).await?, key, &row.sealed);
        }
    } else {
        visit::<Writing>(
            user,
            &prefix(account, team),
            &mut None,
            |secret, key, row| {
                let stored: Slot = row.slot().bytes().try_into().unwrap();
                if stored == key {
                    read(secret, stored, row.sealed().bytes());
                }
                Ok(())
            },
        )
        .await?;
    }
    Ok(drafts)
}

pub async fn set_draft(user: &str, team: &Id, draft: api::Draft) -> Result<()> {
    let account = watch(user, team)?;
    if !valid(&draft.conversation) || draft.text.len() > 64 * 1024 {
        return Err(Error::new("invalid draft"));
    }
    let slot = slot(account, team, &draft.conversation);
    let secret = unlock(user).await?;
    let table = Table::<Writing>::new();
    if draft.text.is_empty() {
        return table.erase(&slot).await;
    }
    let sealed = seal_with(
        &secret,
        &random()?,
        &context::<Writing>(&slot),
        &psio::to_pssz(&draft),
    )?;
    table.put(&Writing { slot, sealed }).await
}

async fn writer(user: &str, account: u64) -> Result<Id> {
    let table = Table::<Writer>::new();
    loop {
        if let Some(row) = table.get(&account).await? {
            return Ok(row.id);
        }
        check(user)?;
        let row = Writer {
            account,
            id: random()?,
        };
        if table.put_if(&row, None).await? {
            return Ok(row.id);
        }
    }
}

// Merge across writers by author maximum. On one device, conflict with
// another page retries the read and conditional write.
pub async fn marks(
    user: &str,
    team: &Id,
    conversation: &str,
    add: Option<&fold::Marks>,
) -> Result<fold::Marks> {
    let account = check(user)?;
    let slot = slot(account, team, conversation);
    let writer = if add.is_some() {
        // Keep the writer seed local. Expose only a per-conversation
        // discriminator, so a key cannot correlate two conversations.
        let seed = writer(user, account).await?;
        Some(id(psio::to_pssz(&(slot, seed))))
    } else {
        None
    };
    loop {
        let mut secret = None;
        let mut known = fold::Marks::new();
        let mut before = None;
        visit::<Read>(user, &slot, &mut secret, |key, cursor, row| {
            let who: Id = row.writer().bytes().try_into().unwrap();
            let index = (slot, who);
            if row.slot().bytes() != slot || psio::to_key(&index) != cursor {
                return Ok(());
            }
            let sealed = row.sealed().bytes();
            // CAS requires ownership of the local writer's previous record.
            if Some(who) == writer {
                before = Some(Read {
                    slot,
                    writer: who,
                    sealed: sealed.to_vec(),
                });
            }
            if let Some(points) = open_with(key, context::<Read>(&index), sealed)
                .and_then(|bytes| psio::from_pssz::<Vec<(u64, u64)>>(&bytes).ok())
            {
                for (author, at) in points {
                    let last = known.entry(author).or_default();
                    *last = (*last).max(at);
                }
            }
            Ok(())
        })
        .await?;
        let (Some(add), Some(writer)) = (add, writer) else {
            return Ok(known);
        };
        let next = fold::both(&known, add);
        if next == known {
            return Ok(known);
        }
        let secret = match secret {
            Some(s) => s,
            None => unlock(user).await?,
        };
        let points: Vec<(u64, u64)> = next.iter().map(|(&a, &at)| (a, at)).collect();
        let sealed = seal_with(
            &secret,
            &random()?,
            &context::<Read>(&(slot, writer)),
            &psio::to_pssz(&points),
        )?;
        if Table::<Read>::new()
            .put_if(
                &Read {
                    slot,
                    writer,
                    sealed,
                },
                before.as_ref(),
            )
            .await?
        {
            return Ok(next);
        }
    }
}

// A cached line is a display result authenticated by the receiving account,
// never an assertion of current team membership or authority to write.
async fn opened(user: &str, slot: Slot) -> Result<Vec<(Id, Display)>> {
    let mut kept = Vec::new();
    visit::<Recent>(user, &slot, &mut None, |secret, cursor, row| {
        let key: Id = row.id().bytes().try_into().unwrap();
        let index = (slot, key);
        if row.slot().bytes() != slot || psio::to_key(&index) != cursor {
            return Ok(());
        }
        if let Some(display) = open_with(secret, context::<Recent>(&index), row.sealed().bytes())
            .and_then(|bytes| psio::from_pssz::<Display>(&bytes).ok())
            .filter(|d| key == id(d.line.id))
        {
            kept.push((key, display));
        }
        Ok(())
    })
    .await?;
    Ok(kept)
}

pub async fn cached(user: &str, team: &Id, conversation: &str) -> Result<Vec<Line>> {
    let slot = slot(watch(user, team)?, team, conversation);
    let now = rt::now_ms();
    let mut lines: Vec<_> = opened(user, slot)
        .await?
        .into_iter()
        .filter_map(|(_, d)| (now <= d.expires).then_some(d.line))
        .collect();
    check(user)?;
    lines.sort_by(|a, b| (a.at_ms, &a.id).cmp(&(b.at_ms, &b.id)));
    Ok(fold::shown(lines))
}

pub type Index = BTreeMap<Id, [u8; 32]>;

// The active page may still hold older Files responses. Reconcile that
// conversation against Files on its next read, never on the notification.
// Consume the flag before awaiting so a second invalidation survives.
pub async fn recheck(user: &str, team: &Joined, conversation: &str) -> Result<()> {
    let key = slot(check(user)?, &team.id, conversation);
    if held_mut(user, &team.id, |h| h.changed_slots.remove(&key)) != Some(true) {
        return Ok(());
    }
    let fresh = if let Some(peer) = conversation.strip_prefix('@') {
        if !is_account(peer) {
            return Err(Error::new("invalid teammate"));
        }
        read_conversation_direct(team, peer).await.map(|_| true)
    } else {
        read_team(team)
            .await
            .map(|_| with_held(&team.id, |h| h.unread_from.is_empty()))
    };
    if !matches!(fresh, Ok(true)) {
        held_mut(user, &team.id, |h| h.changed_slots.insert(key));
        return Err(Error::new("cannot refresh this conversation"));
    }
    check(user)?;
    Ok(())
}

// One row per displayed line, no attachments or team keys. Only differences
// are resealed and transferred. A transient digest index avoids reading the
// table on every redraw. Partial reads must never evict missing authors.
pub async fn remember(user: &str, team: &Id, conversation: &str, lines: &[Line]) -> Result<()> {
    let slot = slot(watch(user, team)?, team, conversation);
    let now = rt::now_ms();
    let days = with_held(team, |h| {
        if h.changed_slots.contains(&slot)
            || (!conversation.starts_with('@') && !h.unread_from.is_empty())
        {
            return None;
        }
        Some(
            limit_of(h, user, conversation)
                .1
                .iter()
                .rev()
                .find(|c| c.at_ms <= now)
                .map_or(0, |c| c.days),
        )
    });
    let Some(days) = days else { return Ok(()) };
    let mut old = if let Some(index) = with_held(team, |h| h.recent.get(conversation).cloned()) {
        index
    } else {
        opened(user, slot)
            .await?
            .into_iter()
            .map(|(k, d)| (k, sha256(&psio::to_pssz(&d))))
            .collect()
    };
    let mut index = Index::new();
    let mut secret = None;
    let mut batch = Batch::new();
    let mut bytes = 0;
    for line in lines {
        let id = id(&line.id);
        let expires = if days == 0 {
            u64::MAX
        } else {
            line.at_ms.saturating_add(days as u64 * fold::DAY_MS)
        };
        let plain = psio::to_pssz(&Display {
            line: line.clone(),
            expires,
        });
        if plain.len() > 512 * 1024 {
            continue;
        }
        let digest = sha256(&plain);
        index.insert(id, digest);
        if old.remove(&id) == Some(digest) {
            continue;
        }
        if secret.is_none() {
            secret = Some(unlock(user).await?);
        }
        let sealed = seal_with(
            secret.as_ref().unwrap(),
            &random()?,
            &context::<Recent>(&(slot, id)),
            &plain,
        )?;
        bytes += sealed.len();
        batch = batch.put(&Recent { slot, id, sealed });
        if bytes >= 128 * 1024 {
            check(user)?;
            batch.commit().await?;
            batch = Batch::new();
            bytes = 0;
        }
    }
    for id in old.keys() {
        batch = batch.erase::<Recent>(&(slot, *id));
    }
    if bytes > 0 || !old.is_empty() {
        check(user)?;
        batch.commit().await?;
    }
    held_mut(user, team, |h| {
        h.recent.insert(conversation.to_owned(), index)
    });
    Ok(())
}

// Supervisor calls this after durable replication, in an unprivileged
// context. No Vault operations, Files calls or background logins here.
pub fn changed(user: &str, table: &str, keys: &[Vec<u8>]) -> Result<()> {
    let account = check(user)?;
    if table == ProfileStamp::NAME {
        let owner = profile(account);
        if keys.iter().any(|k| k.as_slice() == owner) {
            STATE.with(|cell| {
                let mut state = cell.borrow_mut();
                state.own = None;
                state.revision = state.revision.wrapping_add(1);
                if state.first == badge::First::Done {
                    state.first = badge::First::No;
                }
            });
            emit().teams_changed();
        }
        return Ok(());
    }
    if ![Writing::NAME, Read::NAME, Recent::NAME].contains(&table) {
        return Ok(());
    }
    let teams: BTreeSet<_> = STATE.with(|s| {
        let state = s.borrow();
        state
            .watched
            .iter()
            .chain(state.held.keys())
            .cloned()
            .collect()
    });
    for team in teams {
        let prefix = prefix(account, &team);
        if keys.iter().any(|key| key.starts_with(&prefix)) {
            held_mut(user, &team, |h| {
                let keep =
                    |c: &String| !keys.iter().any(|k| k.starts_with(&slot(account, &team, c)));
                if table == Read::NAME {
                    h.marks.retain(|c, _| keep(c));
                }
                if table == Recent::NAME {
                    h.recent.retain(|c, _| keep(c));
                    for key in keys
                        .iter()
                        .filter(|k| k.len() == 48 && k.starts_with(&prefix))
                    {
                        h.changed_slots.insert(key[..32].try_into().unwrap());
                    }
                }
            });
            emit().changed(team);
        }
    }
    Ok(())
}
