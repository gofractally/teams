export type Arrival = { go: true; ask?: never; sentence?: never; detail?: never } |
    { ask: true; account?: string; go?: never; sentence?: never; detail?: never } |
    { sentence: string; detail?: string; ask?: never; go?: never };
// HOW THE PAGE REACHES THE PERSON'S KEYS, AND WHAT IT SAYS WHEN IT CANNOT. Decisions only: nothing here touches
// a window, a frame or the network, so tests/ways.test.mts runs them under node. ui/data.ts acts on them.
//
// THE ONE WAY. Teams is an app of Home: its page is drawn in Home's frame, and everything that uses a key (the
// person's key in this app, the transaction that stores a file) is asked of HOME'S frame, which carries it to
// the one supervisor Home holds. The page makes no frame of its own for it, ever: where Home does not carry
// (nobody is signed in to Home; the page is not in Home at all) the page says so in a sentence and asks nothing.
// A frame of the supervisor made INSIDE this page would sit two frames down from the tab, where a browser that
// keeps a framed origin's storage apart (Safari) gives the vault nothing: that was the refusal "Teams cannot
// reach your keys in this browser yet." for an account that Home's own frame would have served.
/**
 * What the page does where it is.
 *   top:    whether the page is the tab's own (not in any frame)
 *   hello:  what Home answered this page's hello (common-lib `dock.ready`); null: the page is not in Home
 * The answer is one of:
 *   { go: true }                       the tab goes to Home, with Teams open at the same place
 *   { ask: true, account }             Home carries: the client plugin is asked through Home's frame
 *   { sentence, detail? }              nothing is asked; the sentence is shown in place of the app
 */
export const where = (top: boolean, hello?: { account?: string | null; supervisor?: boolean } | null): Arrival => {
    if (top) return { go: true };
    if (!hello) return { sentence: "Teams opens inside Home." };
    if (!hello.account) return { sentence: "Sign in to Home to use Teams." };
    if (hello.supervisor !== true) return { sentence: KEYS, detail: "Home did not offer to carry this app's requests on this page." };
    return { ask: true, account: hello.account };
};

export const KEYS = "Teams cannot reach your keys in this browser yet.";
/** The kinds a failure travels with (rust/psibase_client_plugin `kind::ALL`): `kind: words`. A plugin's own failure has none. */
export const KINDS = ["declined", "chain", "unknown-outcome", "instance-ended", "not-signed-in", "host", "needs-user", "no-place", "lost", "too-slow", "reset", "refused", "out-of-fuel", "key-replaced", "not-allowed", "vault-locked", "vault-apart", "other-passkey"];
/** The kind and the words of a failure's message. */
export const parts = (message: string) => {
    const at = message.indexOf(": ");
    const kind = at < 0 ? "" : message.slice(0, at);
    return KINDS.includes(kind) ? { kind, words: message.slice(at + 2) } : { kind: "plugin", words: message };
};
/**
 * WHAT A REFUSAL SAYS TO THE PERSON: a sentence, and under Details what the machinery said. These are refusals
 * that Home's frame gave AFTER it was asked (the vault's own word, carried back): the page never makes one up
 * for a call it did not send.
 */
export const refusal = (message: string) => {
    const { kind, words } = parts(String(message));
    if (kind === "vault-apart") return { message: KEYS, detail: words };
    if (kind === "vault-locked") return { message: "Your keys are locked on this device. Unlock them in Home, then try again.", detail: words };
    if (kind === "other-passkey") return { message: "This device's passkey is not the one your teams were locked with.", detail: words };
    if (kind === "not-signed-in") return { message: "Sign in to Home to use Teams." };
    // (A plugin's own sentence is shown as it wrote it: it may begin with somebody's account.)
    return { message: words };
};

/** What a field that takes a teammate's account says (common-lib `quietField`): an example, never a description. */
export const FIELDS = {
    inviter: { example: "alice", label: "Who invited you" },
    invitee: { example: "alice", label: "Who to invite" },
};

/**
 * A CONVERSATION'S OWN PLACE IN THE PAGE: `/?team=<the team's id>&open=<the conversation>` (a channel's id, or
 * `@account`). A notice of the app's badge leads there (the plugin's `badge::path_of` writes the same), and the
 * page opens at it.
 *   search: the address's query (`location.search`)
 *   teams:  the person's teams (`[{ id }]`), in the order the page lists them
 * The answer: `{ team, open }`: the team to open (the one asked for where the person is in it, else their first;
 * "" where they are in none) and the conversation asked for ("" where none is, or where the team asked for is
 * not theirs: a conversation of one team is never opened in another).
 */
export const place = (search: string, teams: readonly {id: string}[]) => {
    const ask = new URLSearchParams(search);
    const asked = ask.get("team");
    const theirs = teams.find((team) => team.id === asked);
    const team = theirs || teams[0];
    return { team: team ? team.id : "", open: asked && !theirs ? "" : ask.get("open") || "" };
};
/**
 * WHICH CONVERSATION OF A TEAM IS OPENED FIRST: the one asked for where the team has it (`team`: what the data
 * layer answers, `{ channels: [{ id, name }], direct: [{ id }] }`), else "general", else its first channel.
 * "": the team has none.
 */
export const opens = (team: {channels: {id: string; name?: string}[]; direct: {id: string}[]}, asked?: string) => {
    if (asked && [...team.channels, ...team.direct].some((conversation) => conversation.id === asked)) return asked;
    const first = team.channels.find((channel) => channel.name === "general") || team.channels[0];
    return first ? first.id : "";
};

// Chat controls group creation and media consent. Only share the reviewed
// accounts, caller and mode after checking a fresh Teams membership snapshot.
export const MAX_CALL_PEERS = 3;
export type CallMode = "voice" | "video";
export interface CallRequest {
    owner: string;
    team: string;
    conversation: string;
    mode: CallMode;
    peers: string[];
}
interface CallRoster {
    id: string;
    people: {account: string}[];
    channels: {id: string; members?: string[]}[];
    direct: string[];
}
export const callAccount = (name: string) =>
    typeof name === "string" && name.length <= 24 && /^(?:[a-z0-9]+(?:-[a-z0-9]+)*|#[a-z0-9]{13})$/.test(name);
export function callPath(owner: string, team: CallRoster | null, request: CallRequest) {
    const { conversation, mode, peers } = request;
    if (!callAccount(owner) || request.owner !== owner) throw new Error("Your account has changed. Reopen Teams to place a call.");
    if (!["voice", "video"].includes(mode) || !Array.isArray(peers) || !peers.length || peers.length > MAX_CALL_PEERS ||
        new Set(peers).size !== peers.length || peers.some(p => !callAccount(p) || p === owner)) {
        throw new Error("Choose one to three other people for this call.");
    }
    const members = new Set(team?.people.map(person => person.account));
    const channel = team?.channels.find(c => c.id === conversation);
    if (!team || team.id !== request.team || !members.has(owner) || peers.some(p => !members.has(p)) ||
        (conversation.startsWith("@") ? peers.length !== 1 || conversation !== "@" + peers[0] || !team.direct.includes(peers[0])
            : !channel || (channel.members && ![owner, ...peers].every(p => channel.members!.includes(p))))) {
        throw new Error("The conversation or its members changed. Reopen it and choose again.");
    }
    const params = new URLSearchParams({ call: mode });
    if (peers.length > 1) for (const peer of peers) params.append("peer", peer);
    params.set("as", owner);
    return (peers.length === 1 ? "/new/" + encodeURIComponent(peers[0]) : "/new") + "?" + params;
}
