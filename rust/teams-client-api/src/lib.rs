//! The interface of the Teams client plugin: everything its page and its
//! terminal view ask. A view draws what these answer and says what the
//! person did. Supervisor carries live posts and signaling. The page
//! handles audio. The plugin validates PSSZ and handles durable files and keys.
//!
//! WHERE THINGS ARE KEPT. Teams has no service. What a person writes in a
//! team is a file in THEIR OWN files (`apps/<this app>/…`), sealed with a
//! secret only the team's members hold; a member reads the other members'
//! files of the same team. So every method that changes something is ONE
//! transaction of the signed-in person's, which stores their file again.
//!
//! All of it is for the app's own views; no other app's plugin is answered.

use psibase_client_plugin::interface;
use psio::{JsonText, PsszPack, PsszUnpack, ToPsszSchema};

pub mod typed;

/// Random identifiers are 128-bit values in the ABI, records and messages.
/// Only URL, display and Files path boundaries format them as text.
pub type Id = [u8; 16];

// Read-only subset of github-client-api. Keep field order identical.
/// Repository read permission for an app. An absent grant gives no access.
#[derive(Clone, Default, Debug, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct RepoAccess {
    pub grant: Option<[u8; 16]>,
    pub pending: bool,
    pub declined: bool,
}

/// A Git branch and the 20-byte object ID it names.
#[derive(Clone, Debug, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct BranchTip {
    pub name: String,
    pub sha: [u8; 20],
}

/// A commit and the first 180 characters of its subject.
#[derive(Clone, Debug, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct CommitSummary {
    pub sha: [u8; 20],
    pub summary: String,
}

/// The most characters of a team's and of a channel's name, and of one message.
pub const MAX_TEAM_NAME: usize = 40;
pub const MAX_CHANNEL_NAME: usize = 24;
pub const MAX_ABOUT: usize = 80;
pub const MAX_TEXT: usize = 4000;
/// The most pictures in one message, and the most bytes of one (it is made
/// smaller by the view before it is given to the plugin).
pub const MAX_PICTURES: usize = 4;
pub const MAX_PICTURE: usize = 512 * 1024;
/// The most members of a team, and the most lines a conversation answers
/// (the newest; older ones are not asked for yet).
pub const MAX_MEMBERS: usize = 64;
pub const MAX_LINES: usize = 500;

#[derive(Debug, Clone, Default, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct Session {
    pub account: String,
    /// The person's name in Profiles; their account where they gave none
    /// or it was not read yet (`names`).
    pub name: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct TeamRef {
    pub id: Id,
    pub name: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct Person {
    pub account: String,
    pub name: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct Channel {
    pub id: String,
    pub name: String,
    pub about: String,
}

/// An unfinished personal message, sealed for this account's own devices.
#[derive(Debug, Clone, Default, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct Draft {
    pub conversation: String,
    pub text: String,
}

/// A team as its lists are drawn.
#[derive(Debug, Clone, Default, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct Team {
    pub id: Id,
    pub name: String,
    pub people: Vec<Person>,
    pub channels: Vec<Channel>,
    /// The teammates the person has a direct conversation with.
    pub direct: Vec<String>,
    /// Members whose files could not be read just now: what is shown may
    /// lack what they wrote.
    pub unread_from: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct Picture {
    pub name: String,
    pub mime: String,
    /// Where it is, for [`api::Api::picture`]: the author's account and a
    /// name in their files of this team.
    pub author: String,
    pub file: Id,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct Reaction {
    pub emoji: String,
    pub by: Vec<String>,
}

/// A message as it is drawn.
#[derive(Debug, Clone, Default, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct Line {
    pub id: Id,
    pub author: String,
    pub at_ms: u64,
    pub text: String,
    pub edited: bool,
    pub mentions: Vec<String>,
    pub pictures: Vec<Picture>,
    pub reactions: Vec<Reaction>,
    /// The thread root when this is a reply.
    pub parent: Option<Id>,
    /// An answer that was also sent to the conversation itself.
    pub also: bool,
    pub saved: bool,
    /// How many answers its thread has, when the last one was written and by whom they are.
    pub thread_count: u32,
    pub thread_last_ms: u64,
    pub thread_people: Vec<String>,
    /// Some: this line is no message: `author` set how long the
    /// conversation keeps its messages, to this many days (0: forever).
    pub history_days: Option<u32>,
}

/// How long a conversation keeps its messages, and what that means for
/// the person's own storage.
#[derive(Debug, Clone, Default, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct History {
    /// 0: forever.
    pub days: u32,
    /// Who may change it: a channel's maker and the team's; in a direct
    /// conversation, the two.
    pub managers: Vec<String>,
    pub may_change: bool,
    /// Bytes of the person's own files that hold what they said here
    /// (pictures not counted).
    pub used_bytes: u64,
    /// How many things the person said here are past the limit and still
    /// in their files.
    pub past_limit: u32,
}

/// The days a conversation may keep its messages (0: forever).
pub const KEEP_DAYS: [u32; 6] = [0, 365, 90, 30, 7, 1];

#[derive(Debug, Clone, Default, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct Thread {
    pub root: Line,
    pub replies: Vec<Line>,
}

/// A line of the Threads and Saved lists.
#[derive(Debug, Clone, Default, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct Found {
    pub conversation: String,
    pub line: Line,
    /// For a thread: its newest answer.
    pub last: Option<Line>,
}

/// How many messages of a conversation the person has not viewed.
#[derive(Debug, Clone, Default, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct Unread {
    /// A channel's id, or `@account`.
    pub conversation: String,
    pub count: u32,
}

/// A picture given with a message: its bytes as the view made them.
#[derive(Debug, Clone, Default, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct NewPicture {
    pub name: String,
    pub mime: String,
    pub width: u32,
    pub height: u32,
    pub bytes: Vec<u8>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct NewMessage {
    pub text: String,
    pub mentions: Vec<String>,
    pub pictures: Vec<NewPicture>,
    pub parent: Option<Id>,
    pub also: bool,
}

/// A content-free signal to refresh the files shared with the authenticated
/// sender. It includes no team, conversation or message body.
#[derive(Debug, Clone, Default, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct Wrote {
    /// Always 1.
    pub v: u8,
}

/// A call signal sent through Supervisor’s authenticated channel.
/// Home supplies both account and instance. Only the session identifier
/// and small offer/answer fragments belong in the envelope.
#[derive(Debug, Clone, Default, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct Link {
    /// 16 random bytes.
    pub id: Id,
    /// 1 invite, 2 accept, 3 offer, 4 answer, 5 leave.
    pub step: u8,
    pub index: u8,
    pub parts: u8,
    /// ASCII SDP fragments bounded to the app’s declared schema.
    #[psio(max = 3000)]
    pub description: String,
}

/// One temporary line or a cumulative receipt through that line in the same
/// session. The Supervisor message kind must also match the presence of text.
#[derive(Debug, Clone, PartialEq, Eq, PsszPack, PsszUnpack, ToPsszSchema, JsonText)]
pub struct LivePost {
    pub id: Id,
    pub number: u32,
    pub text: Option<String>,
}

impl LivePost {
    pub fn valid(&self) -> bool {
        self.number > 0
            && self
                .text
                .as_ref()
                .is_none_or(|text| !text.trim().is_empty() && text.encode_utf16().count() <= 2000)
    }
}

impl Link {
    pub fn valid(&self) -> bool {
        match self.step {
            1 | 2 | 5 => self.index == 0 && self.parts == 1 && self.description.is_empty(),
            3 | 4 => {
                (1..=8).contains(&self.parts)
                    && self.index < self.parts
                    && (1..=3000).contains(&self.description.len())
                    && self.description.is_ascii()
            }
            _ => false,
        }
    }
}

psibase_client_plugin::messages! {
    /// The app's live notes: the file `/message-schema` of its site says
    /// these, and the dock passes nothing else for the app.
    pub enum TeamsWire: app = "teams", version = 3 {
        clear Wrote("wrote") => Wrote, max = 16;
        clear Link("link") => Link, max = 3200;
        clear Live("live") => LivePost, max = 8192;
    }
}

interface! {
    pub trait Api = "teams" {
        fn login(user: String, service: String, chain: String);

        /// Who is signed in.
        fn session() -> Session;

        /// Personal data only. No team secret, membership or publishing right
        /// is granted by a row from another device.
        fn drafts(team: Id) -> Vec<Draft>;
        fn draft(team: Id, conversation: String) -> String;
        /// Empty text clears the draft on all connected devices.
        fn set_draft(team: Id, conversation: String, text: String);
        /// The previously displayed lines of a channel or DM, without Files.
        fn cached_lines(team: Id, conversation: String) -> Vec<Line>;
        /// Unread messages among those previously displayed lines.
        fn cached_unread(team: Id, conversation: String) -> Unread;
        /// Supervisor invalidates affected conversations after replication.
        fn shared_changed(table: String, keys: Vec<Vec<u8>>);

        /// Private, repository-scoped GitHub view. Reads only, no channel messages.
        fn github_status(repo: String) -> RepoAccess;
        fn github_ask(repo: String) -> Id;
        fn github_poll(id: Id) -> RepoAccess;
        fn github_branches(repo: String, grant: Id) -> Vec<BranchTip>;
        fn github_commits(repo: String, grant: Id, sha: [u8; 20]) -> Vec<CommitSummary>;
        /// The teams the person is in.
        fn teams() -> Vec<TeamRef>;
        /// A team's lists. None: the person is not in it.
        fn team(team: Id) -> Option<Team>;
        /// Reads the names of the team's members from Profiles. The answer:
        /// whether a name that is shown changed. This is the one call that
        /// may wait for the person (Profiles asks them once whether this app
        /// may show names and pictures); `session` and `team` never do, and
        /// show an account by its account until a name is held. Fails where
        /// the person said no.
        fn names(team: Id) -> bool;
        /// Reads every member's file of the team again. The answer: whether
        /// anything changed.
        fn refresh(team: Id) -> bool;

        /// The lines of a conversation, oldest first (the newest
        /// [`MAX_LINES`]). `conversation`: a channel's id, or `@account`.
        /// An answer in a thread is in it only if it was also sent there.
        fn lines(team: Id, conversation: String) -> Vec<Line>;
        fn thread(team: Id, conversation: String, root: Id) -> Option<Thread>;
        /// Every thread of the team the person wrote in or is mentioned in.
        fn threads(team: Id) -> Vec<Found>;
        fn saved(team: Id) -> Vec<Found>;
        /// A picture's bytes. None: its author's files do not have it now.
        fn picture(team: Id, author: String, file: Id) -> Option<Vec<u8>>;
        /// How long a conversation keeps its messages.
        fn history(team: Id, conversation: String) -> History;
        /// How many messages of each of the team's conversations the person
        /// has not viewed: the conversations that hold any. Whatever a
        /// teammate wrote to the person is read for it.
        fn unread(team: Id) -> Vec<Unread>;
        /// THE PERSON IS LOOKING AT THE CONVERSATION and has seen it as far
        /// as `line` (a line's id: the newest one the view drew). Everything
        /// that stands at or before it there is read from now on. A view
        /// says this only while it is shown to the person; nothing else
        /// reads a message. Reading positions sync across the account's
        /// devices as each author's furthest viewed timestamp. Answers whether
        /// that read anything new.
        fn mark_read(team: Id, conversation: String, line: Id) -> bool;
        /// What waits for the person in Teams, for the app's icon
        /// (`psibase_client_plugin::badge`). `count`: the conversations
        /// addressed to them that hold something they have not viewed: a
        /// direct conversation, and a channel where a message they have not
        /// viewed mentions them. Each is one, however many messages it
        /// holds. A notice for each of the newest of them. Answered when
        /// every team was read once; as of the last time the teammates'
        /// files were read. Nothing could be read on this device: 0 and no
        /// notices. Answered to this app's own view only.
        fn badge() -> psibase_client_plugin::badge::Badge;

        /// A live note arrived from `from` (the node's word for who sent
        /// it). Answers whether it was taken: a note of this app's from
        /// somebody the person shares a team with.
        fn heard(from: String, bytes: Vec<u8>) -> bool;
        /// Encode text or a read position for a live, authenticated session.
        fn pack_live(post: LivePost) -> Vec<u8>;
        /// Decode a bounded live post. Sender and device come from Supervisor.
        fn open_live(bytes: Vec<u8>) -> Option<LivePost>;
        /// Encode one WebRTC signaling note for this app.
        fn pack_link(link: Link) -> Vec<u8>;
        /// None for a different kind of note or an invalid envelope.
        fn open_link(bytes: Vec<u8>) -> Option<Link>;

        // ---- each of these is one transaction of the person's own ----
        fn send(team: Id, conversation: String, message: NewMessage) -> Id;
        fn edit(team: Id, conversation: String, line: Id, text: String) -> String;
        /// Puts the person's reaction on a line, or takes it back if it is there.
        fn react(team: Id, conversation: String, line: Id, emoji: String) -> String;
        fn save(team: Id, line: Id, on: bool) -> String;
        /// Makes a team with one channel, `general`. Answers its id.
        fn create_team(name: String) -> Id;
        /// Answers the channel's id.
        /// `keep_days`: how long it keeps its messages (0: forever).
        fn create_channel(team: Id, name: String, about: String, keep_days: u32) -> String;
        /// Sets how long a conversation keeps its messages, one of
        /// [`KEEP_DAYS`]. What is older is left out for everyone from now
        /// on and does not come back. Answers a sentence.
        fn set_history(team: Id, conversation: String, days: u32) -> String;
        /// Takes what the person said in the conversation that is past its
        /// limit out of their own files, and the pictures that went with
        /// it: one transaction for each part of the file that holds some.
        /// Only on the person's own press. Answers a sentence.
        fn free_space(team: Id, conversation: String) -> String;
        /// Puts an invitation for `account` in the person's own files,
        /// sealed so that only that account opens it. Answers a sentence.
        fn invite(team: Id, account: String) -> String;
        /// Looks in `inviter`'s files for an invitation to the person and
        /// joins the team it names. Answers the team's id.
        fn join(inviter: String) -> Id;
    }
}

pub mod events {
    use super::Id;
    use super::*;
    interface! {
        pub trait Api = "teams.events" {
            /// What is shown of this team may have changed: read it again.
            fn changed(team: Id);
            /// The list of teams changed.
            fn teams_changed();
            /// What `badge()` answers is another value now: the whole of it.
            fn badge_changed(badge: psibase_client_plugin::badge::Badge);
            /// The person wrote something: a page that is open sends this
            /// live note to those of `to` who are there now.
            fn tell(to: Vec<String>, bytes: Vec<u8>);
        }
    }
}

#[cfg(test)]
mod tests {
    use psibase_client_plugin::message::Messages;

    #[test]
    fn live_text_and_reads_bind_one_session_and_counter() {
        let mut post = super::LivePost {
            id: [0x3d; 16],
            number: 1,
            text: Some("🌐".repeat(1000)),
        };
        assert!(post.valid());
        let body = psio::to_pssz(&post);
        assert_eq!(psio::from_pssz::<super::LivePost>(&body).unwrap(), post);
        post.text = Some("🌐".repeat(1001));
        assert!(!post.valid());
        post.text = Some("   ".into());
        assert!(!post.valid());
        post.text = None;
        assert!(post.valid());
        let receipt = psio::to_pssz(&post);
        assert_eq!(psio::from_pssz::<super::LivePost>(&receipt).unwrap(), post);
        assert!(receipt.len() < 64);
        post.number = 0;
        assert!(!post.valid());
        post.number = 2;
        let frame = super::TeamsWire::Live(post.clone()).pack().unwrap();
        assert!(
            matches!(super::TeamsWire::open(&frame), Ok(super::TeamsWire::Live(v)) if v == post)
        );
        assert!(super::TeamsWire::open(&frame[..frame.len() - 1]).is_err());
    }

    #[test]
    fn bounded_signaling_fits_one_dock_envelope() {
        use super::{Link, TeamsWire};
        let mut part = Link {
            id: [0xaa; 16],
            step: 3,
            index: 7,
            parts: 8,
            description: "x".repeat(3000),
        };
        assert!(part.valid());
        let bytes = TeamsWire::Link(part.clone()).pack().unwrap();
        assert!(bytes.len() <= 4096);
        assert!(matches!(TeamsWire::open(&bytes), Ok(TeamsWire::Link(ref msg)) if msg == &part));
        part.parts = 7;
        assert!(!part.valid());
        part.step = 1;
        part.index = 0;
        part.parts = 1;
        assert!(!part.valid());
        part.description.clear();
        assert!(part.valid());
        assert!(TeamsWire::open(&bytes[..16]).is_err());
    }

    /// The published PSSZ schema must match the live notes for this account.
    #[test]
    fn the_site_s_message_schema_is_what_the_notes_pack_to() {
        assert_eq!(
            &include_bytes!("../../../site/message-schema")[..],
            &super::TeamsWire::published()[..]
        );
    }
}
