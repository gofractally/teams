//! Nonblocking moderation for text screens. A view calls only its own plugin.
//! Keep transient decisions in memory. Never write messages into local storage.
use psibase_client_plugin::{self as pcp, host, Remote};
use std::cell::RefCell;
use std::collections::{hash_map::DefaultHasher, BTreeMap};
use std::hash::{Hash, Hasher};

#[derive(Default)]
struct State {
    cache: BTreeMap<u64, (u8, u64)>,
    pending: BTreeMap<u64, u64>,
    epoch: u64,
    reveal: bool,
}
thread_local! { static STATE: RefCell<State> = RefCell::new(State::default()); }

pub fn key(code: &str) -> bool {
    STATE.with(|cell| {
        let mut s = cell.borrow_mut();
        s.reveal = code == "F8" && !s.reveal;
        if code == "F7" {
            s.epoch = s.epoch.wrapping_add(1);
            s.cache.clear();
            s.pending.clear();
        }
        matches!(code, "F7" | "F8")
    })
}

pub fn text(value: &str, author: &str, scope: &str, item: &str) -> String {
    if value.trim().is_empty() {
        return value.to_owned();
    }
    let user = host::user();
    let item = if author == user || author.is_empty() {
        ""
    } else {
        item
    };
    let mut hash = DefaultHasher::new();
    (user.as_str(), author, scope, item, value).hash(&mut hash);
    let id = hash.finish();
    let now = pcp::now_ms();
    let mut launch = None;
    let label = STATE.with(|cell| {
        let mut s = cell.borrow_mut();
        if let Some(&(action, until)) = s.cache.get(&id) {
            if now < until {
                return match action {
                    0 => value.to_owned(),
                    1 => format!("[warning] {value}"),
                    3 => "[hidden by Civility]".to_owned(),
                    _ if s.reveal => value.to_owned(),
                    2 => "[F8 show]".to_owned(),
                    _ => "[F8 unchecked]".to_owned(),
                };
            }
            s.cache.remove(&id);
        }
        if s.pending.len() < 2 && !s.pending.contains_key(&id) {
            let epoch = s.epoch;
            s.pending.insert(id, epoch);
            launch = Some(epoch);
        }
        "[checking]".to_owned()
    });
    if let Some(epoch) = launch {
        let args = psio::to_pssz(&(
            value.to_owned(),
            author.to_owned(),
            scope.to_owned(),
            item.to_owned(),
            false,
        ));
        pcp::spawn(async move {
            let result = Remote::to(host::service())
                .timeout(120_000)
                .call_raw("civility", args)
                .await;
            let action = result
                .ok()
                .and_then(|reply| psio::from_pssz::<u8>(&reply).ok())
                .unwrap_or(4);
            let current = STATE.with(|cell| {
                let mut s = cell.borrow_mut();
                if s.pending.get(&id) != Some(&epoch) {
                    return false;
                }
                s.pending.remove(&id);
                let now = pcp::now_ms();
                if s.cache.len() >= 4096 {
                    s.cache.retain(|_, (_, until)| *until > now);
                    if s.cache.len() >= 4096 {
                        if let Some((&old, _)) = s.cache.iter().min_by_key(|(_, (_, until))| *until)
                        {
                            s.cache.remove(&old);
                        }
                    }
                }
                s.cache.insert(
                    id,
                    (
                        action,
                        now.saturating_add(if action >= 4 { 15_000 } else { 120_000 }),
                    ),
                );
                true
            });
            if current && user == host::user() {
                crate::redraw();
            }
            Ok(())
        });
    }
    label
}
