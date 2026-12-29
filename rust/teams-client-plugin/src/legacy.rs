//! Decode the original @teams Files records into the current binary model.
//! There is no legacy writer. Reading does not alter Files. Each ordinary
//! write replaces just the owner's changed part in the current format.
//! Old, full parts stay full even if the converted representation is shorter.

use super::{
    api, fold, hex, open_with, parts, Entry, Id, Invite, Joined, Own, Stored, StoredChannel,
    StoredDirect, StoredPicture,
};
use psio::PsszUnpack;

fn id(text: &str) -> Option<Id> {
    if text.len() != 32
        || !text
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    {
        return None;
    }
    psio::hex::from_hex(text).ok()?.try_into().ok()
}

// The invitation and membership records used the same field order.
#[derive(psio::PsszPack, PsszUnpack)]
struct Membership {
    id: String,
    name: String,
    secret: Vec<u8>,
    members: Vec<String>,
}

#[derive(psio::PsszPack, PsszUnpack)]
struct Profile {
    v: u32,
    teams: Vec<Membership>,
    saved: Vec<String>,
}

pub(super) fn own(plain: &[u8]) -> Option<Own> {
    let old = psio::from_pssz::<Profile>(plain).ok()?;
    Some(Own {
        v: old.v,
        teams: old
            .teams
            .into_iter()
            .map(|t| {
                if t.secret.len() != 32 {
                    return None;
                }
                Some(Joined {
                    id: id(&t.id)?,
                    name: t.name,
                    secret: t.secret,
                    members: t.members,
                })
            })
            .collect::<Option<_>>()?,
        saved: old.saved.iter().map(|s| id(s)).collect::<Option<_>>()?,
    })
}

pub(super) fn invitation(plain: &[u8]) -> Option<Invite> {
    let old = psio::from_pssz::<Membership>(plain).ok()?;
    Some(Invite {
        team: id(&old.id)?,
        name: old.name,
        secret: old.secret,
        members: old.members,
    })
}

#[derive(psio::PsszPack, PsszUnpack)]
struct Picture {
    name: String,
    mime: String,
    file: String,
    width: u32,
    height: u32,
}

#[derive(psio::PsszPack, PsszUnpack, Default)]
struct Event {
    id: String,
    conv: String,
    at_ms: u64,
    kind: u8,
    text: String,
    mentions: Vec<String>,
    pictures: Vec<Picture>,
    parent: String,
    also: bool,
    target: String,
    emoji: String,
    on: bool,
}

impl Event {
    fn convert(self) -> Option<Entry> {
        let mut text = self.text;
        let kind = match self.kind {
            0 => fold::TEXT,
            1 => fold::EDIT,
            2 => fold::REACT,
            3 => {
                let days = if text.is_empty() {
                    0
                } else {
                    text.parse().ok()?
                };
                if !api::KEEP_DAYS.contains(&days) {
                    return None;
                }
                text.clear();
                fold::Kind::Keep(days)
            }
            _ => return None,
        };
        let target = if self.target.is_empty() && !matches!(kind, fold::EDIT | fold::REACT) {
            Id::default()
        } else {
            id(&self.target)?
        };
        Some(Entry {
            id: id(&self.id)?,
            conv: self.conv,
            at_ms: self.at_ms,
            kind,
            text,
            mentions: self.mentions,
            pictures: self
                .pictures
                .into_iter()
                .map(|p| {
                    Some(StoredPicture {
                        name: p.name,
                        mime: p.mime,
                        file: id(&p.file)?,
                        width: p.width,
                        height: p.height,
                    })
                })
                .collect::<Option<_>>()?,
            parent: if self.parent.is_empty() {
                None
            } else {
                Some(id(&self.parent)?)
            },
            also: self.also,
            target,
            emoji: self.emoji,
            on: self.on,
        })
    }
}

#[derive(psio::PsszPack, PsszUnpack)]
struct ChannelPart {
    v: u32,
    channels: Vec<StoredChannel>,
    members: Vec<String>,
    entries: Vec<Event>,
}

#[derive(psio::PsszPack, PsszUnpack)]
struct DirectPart {
    v: u32,
    entries: Vec<Event>,
}

pub(super) fn channel(
    secret: &[u8; 32],
    team: &Id,
    account: &str,
    n: usize,
    sealed: &[u8],
) -> Option<(Stored, bool)> {
    let context = format!("teams/1/file/{}/{account}/{n}", hex(team));
    let plain = open_with(secret, context, sealed)?;
    let old = psio::from_pssz::<ChannelPart>(&plain).ok()?;
    let full = plain.len() >= parts::FULL || old.v == fold::CLOSED;
    let entries = old
        .entries
        .into_iter()
        .map(Event::convert)
        .collect::<Option<_>>()?;
    Some((
        Stored {
            v: old.v,
            channels: old.channels,
            members: old.members,
            entries,
        },
        full,
    ))
}

pub(super) fn direct(
    secret: &[u8; 32],
    team: &Id,
    from: &str,
    to: &str,
    n: usize,
    sealed: &[u8],
) -> Option<(StoredDirect, usize)> {
    let context = format!("teams/1/direct/{}/{from}/{to}/{n}", hex(team));
    let plain = open_with(secret, context, sealed)?;
    let old = psio::from_pssz::<DirectPart>(&plain).ok()?;
    let entries = old
        .entries
        .into_iter()
        .map(Event::convert)
        .collect::<Option<_>>()?;
    Some((StoredDirect { v: old.v, entries }, plain.len()))
}

pub(super) fn picture(
    secret: &[u8; 32],
    team: &Id,
    author: &str,
    file: &Id,
    sealed: &[u8],
) -> Option<Vec<u8>> {
    let context = format!("teams/1/picture/{}/{author}/{}", hex(team), hex(file));
    open_with(secret, context, sealed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{file_context, seal_with};
    use psio::{from_pssz, to_pssz};

    const TEAM: Id = [12; 16];
    const FILE: Id = [42; 16];
    const SECRET: [u8; 32] = [7; 32];

    fn event(index: u8) -> Event {
        Event {
            id: hex(&[index; 16]),
            conv: "general".into(),
            at_ms: index as u64,
            ..Default::default()
        }
    }

    #[test]
    fn old_profiles_and_invitations_preserve_membership_keys_and_bookmarks() {
        let member = Membership {
            id: hex(&TEAM),
            name: "Orchard".into(),
            members: vec!["alice".into(), "bob".into()],
            secret: SECRET.to_vec(),
        };
        let old = to_pssz(&member);
        assert!(from_pssz::<Invite>(&old).is_err());
        let invite = invitation(&old).unwrap();
        assert_eq!(invite.team, TEAM);
        assert_eq!(invite.secret, SECRET);
        let profile = Profile {
            v: 0,
            teams: vec![member],
            saved: vec![hex(&FILE)],
        };
        let plain = to_pssz(&profile);
        assert!(from_pssz::<Own>(&plain).is_err());
        let converted = own(&plain).unwrap();
        assert_eq!(converted.teams[0].id, TEAM);
        assert_eq!(converted.teams[0].members, invite.members);
        assert_eq!(converted.saved, [FILE]);
        assert_eq!(from_pssz::<Own>(&to_pssz(&converted)).unwrap(), converted);
        assert!(own(&to_pssz(&Profile {
            saved: vec!["invalid".into()],
            ..profile
        }))
        .is_none());
    }

    #[test]
    fn channel_conversion_preserves_the_original_full_boundary_and_retention() {
        let mut old = ChannelPart {
            v: 1,
            channels: vec![StoredChannel {
                id: "general".into(),
                ..Default::default()
            }],
            members: vec!["alice".into(), "bob".into()],
            entries: vec![
                Event {
                    text: "Hello".into(),
                    ..event(1)
                },
                Event {
                    kind: 1,
                    target: hex(&[1; 16]),
                    text: "Edited".into(),
                    ..event(2)
                },
                Event {
                    kind: 2,
                    target: hex(&[1; 16]),
                    emoji: "👍".into(),
                    on: true,
                    ..event(3)
                },
                Event {
                    parent: hex(&[1; 16]),
                    pictures: vec![Picture {
                        file: hex(&FILE),
                        mime: "image/png".into(),
                        name: "plan.png".into(),
                        width: 8,
                        height: 8,
                    }],
                    ..event(4)
                },
                Event {
                    kind: 3,
                    text: "30".into(),
                    ..event(5)
                },
            ],
        };
        let bytes = to_pssz(&old).len();
        old.entries[0]
            .text
            .push_str(&"x".repeat(parts::FULL - bytes));
        let old_context = format!("teams/1/file/{}/alice/1", hex(&TEAM));
        let sealed = seal_with(&SECRET, &[1; 32], &old_context, &to_pssz(&old)).unwrap();
        assert!(channel(&SECRET, &TEAM, "alice", 0, &sealed).is_none());
        assert!(channel(&SECRET, &TEAM, "bob", 1, &sealed).is_none());
        let (data, full) = channel(&SECRET, &TEAM, "alice", 1, &sealed).unwrap();
        assert!(full);
        assert!(to_pssz(&data).len() < parts::FULL);
        assert_eq!(data.entries[1].target, [1; 16]);
        assert_eq!(data.entries[2].kind, fold::REACT);
        assert_eq!(data.entries[3].pictures[0].file, FILE);
        assert_eq!(data.entries[3].parent, Some([1; 16]));
        assert_eq!(data.entries[4].kind, fold::Kind::Keep(30));
        let context = file_context(&TEAM, "alice", 1);
        let new = seal_with(&SECRET, &[2; 32], &context, &to_pssz(&data)).unwrap();
        assert_eq!(
            from_pssz::<Stored>(&open_with(&SECRET, &context, &new).unwrap()).unwrap(),
            data
        );
        assert!(channel(&SECRET, &TEAM, "alice", 1, &new).is_none());
    }

    #[test]
    fn direct_messages_and_pictures_require_the_original_context() {
        let part = DirectPart {
            v: fold::CLOSED,
            entries: vec![Event {
                text: "Direct".into(),
                ..event(1)
            }],
        };
        let context = format!("teams/1/direct/{}/alice/bob/2", hex(&TEAM));
        let sealed = seal_with(&SECRET, &[3; 32], &context, &to_pssz(&part)).unwrap();
        assert!(direct(&SECRET, &TEAM, "bob", "alice", 2, &sealed).is_none());
        let (data, _) = direct(&SECRET, &TEAM, "alice", "bob", 2, &sealed).unwrap();
        assert_eq!(data.v, fold::CLOSED);
        assert_eq!(data.entries[0].text, "Direct");
        let context = format!("teams/1/picture/{}/alice/{}", hex(&TEAM), hex(&FILE));
        let image = seal_with(&SECRET, &[4; 32], &context, b"image").unwrap();
        assert_eq!(
            picture(&SECRET, &TEAM, "alice", &FILE, &image).unwrap(),
            b"image"
        );
        assert!(picture(&SECRET, &TEAM, "bob", &FILE, &image).is_none());
    }

    #[test]
    fn malformed_or_unknown_events_cannot_be_partially_rewritten() {
        for entry in [
            Event {
                kind: 4,
                ..event(1)
            },
            Event {
                kind: 3,
                text: "12".into(),
                ..event(1)
            },
            Event {
                parent: "bad id".into(),
                ..event(1)
            },
            Event {
                kind: 1,
                target: String::new(),
                ..event(1)
            },
        ] {
            let part = DirectPart {
                v: 1,
                entries: vec![event(1), entry],
            };
            let context = format!("teams/1/direct/{}/alice/bob/0", hex(&TEAM));
            let sealed = seal_with(&SECRET, &[9; 32], &context, &to_pssz(&part)).unwrap();
            assert!(direct(&SECRET, &TEAM, "alice", "bob", 0, &sealed).is_none());
        }
    }
}
