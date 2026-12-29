// Page surface of teams-client-api. IDs stay binary through the client and
// peer APIs. Only navigation and DOM keys are text.
export type Id = Uint8Array;
type Team = { team: Id };
type Chat = Team & { conversation: string };
type Entry = Chat & { line: Id };
type Repo = { repo: string };
type Reader = Repo & { grant: Id };
type Access = { grant: Id | null, pending: boolean, declined: boolean };
type Picture = { name: string, mime: string, width: number, height: number };
type Line = {
    id: Id, author: string, at_ms: number | string, text: string, edited: boolean,
    mentions: string[], pictures: (Picture & { author: string, file: Id })[],
    reactions: { emoji: string, by: string[] }[], parent: Id | null, also: boolean,
    saved: boolean, thread_count: number, thread_last_ms: number | string,
    thread_people: string[], history_days: number | null
};
type Draft = { conversation: string, text: string };
type Found = { conversation: string, line: Line, last: Line | null };
type Person = { account: string, name: string };
type TeamInfo = { id: Id, name: string };
export type Link = { id: Id, step: number, index: number, parts: number, description: string };
export type LivePost = { id: Id, number: number, text: string | null };
type Bytes = { bytes: Uint8Array };
type NoArgs = Record<string, never>;
export interface Live {
    heard: [Bytes & { from: string }, boolean];
    pack_link: [{ link: Link }, Uint8Array];
    pack_live: [{ post: LivePost }, Uint8Array];
    open_link: [Bytes, Link | null];
    open_live: [Bytes, LivePost | null];
}
export interface GitHub {
    github_status: [Repo, Access];
    github_ask: [Repo, Id];
    github_poll: [{ id: Id }, Access];
    github_branches: [Reader, { name: string, sha: Uint8Array }[]];
    github_commits: [Reader & { sha: Uint8Array }, { sha: Uint8Array, summary: string }[]];
}
export interface Methods extends Live, GitHub {
    session: [NoArgs, Person];
    teams: [NoArgs, TeamInfo[]];
    team: [Team, (TeamInfo & { people: Person[], channels: { id: string, name: string, about: string }[], direct: string[], unread_from: string[] }) | null];
    drafts: [Team, Draft[]];
    draft: [Chat, string];
    set_draft: [Chat & { text: string }, null];
    names: [Team, boolean];
    refresh: [Team, boolean];
    lines: [Chat, Line[]];
    thread: [Chat & { root: Id }, { root: Line, replies: Line[] } | null];
    threads: [Team, Found[]];
    saved: [Team, Found[]];
    picture: [Team & { author: string, file: Id }, Uint8Array | null];
    history: [Chat, { days: number, managers: string[], may_change: boolean, used_bytes: string | number, past_limit: number }];
    unread: [Team, { conversation: string, count: number }[]];
    mark_read: [Entry, boolean];
    send: [Chat & { message: { text: string, mentions: string[], pictures: (Picture & Bytes)[], parent: Id | null, also: boolean } }, Id];
    edit: [Entry & { text: string }, string];
    react: [Entry & { emoji: string }, string];
    save: [Team & { line: Id, on: boolean }, string];
    create_team: [{ name: string }, Id];
    create_channel: [Team & { name: string, about: string, keep_days: number }, string];
    set_history: [Chat & { days: number }, string];
    free_space: [Chat, string];
    invite: [Team & { account: string }, string];
    join: [{ inviter: string }, Id];
}
export interface Events {
    changed: Team;
    teams_changed: NoArgs;
    tell: Bytes & { to: string[] };
}
export type LiveCall = <K extends keyof Live>(method: K, args: Live[K][0]) => Promise<Live[K][1]>;
export type GitHubCall = <K extends keyof GitHub>(method: K, args: GitHub[K][0]) => Promise<GitHub[K][1]>;
export interface Plugin {
    call<K extends keyof Methods>(method: K, args: Methods[K][0]): Promise<Methods[K][1]>;
    on<K extends keyof Events>(event: K, handler: (value: Events[K]) => void): void;
    onSession(handler: () => void): void;
}
