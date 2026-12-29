// THE DATA LAYER, ANSWERED BY THE APP'S CLIENT PLUGIN. The page (ui/app.ts)
// asks the same calls as of data/mock.ts (the preview's made-up data);
// this file turns each into a call of the plugin (`clientPlugin()` of the
// network's page library, asked through Home's frame) and the plugin's
// answers into the shapes the page draws. The plugin stores messages,
// read positions and drafts. Supervisor owns messaging. Only accepted
// audio calls use a page-owned media connection.
import { liveSession } from "./live.ts";
import { supervisorPeer } from "./supervisor-peer.ts";
import { privateGitHub } from "./github.ts";
import type { Plugin, Methods } from "./teams.ts";
import type { Library, TeamsData, Line } from "./model.ts";
import { notifications } from "./model.ts";
import * as ways from "./ways.ts";
type StoredLine = Methods["lines"][1][number];

export function createData({ account, clientPlugin, dock, onlyInHome, quietField }: Library, window: Window, document: Document, route?: import("./supervisor-peer.ts").LivePeer): TeamsData {
    const { on, tell } = notifications();
    let me: string | null = null;
    let expired = false;

    // WHERE THE PAGE IS, AND SO WHAT IT DOES (ui/ways.ts `where`, which says why). In Home's frame, with somebody
    // signed in to Home, the client plugin is asked THROUGH HOME'S FRAME (`clientPlugin()` in the dock posts to the
    // dock, which carries to its one supervisor: packages/user/Supervisor/DOCK-APPS.md), as Chat's and Forum's
    // pages do. Anywhere else nothing is asked: this page never makes a frame of the supervisor's or the vault's
    // (its policy permits only the network Supervisor).
    // At its own address there is nothing to use: the tab goes to Home with Teams open, at the same place in it
    // (the library's `onlyInHome`, the one hand-over every app makes).
    const top = onlyInHome();
    // (In Home the account is Home's: the library's account part tells the dock this page's height, route and title.)
    if (!top) void account.ready;
    const started = top ? new Promise<never>(() => {}) : dock.ready.then((hello) => ways.where(false, hello));
    const plugin: Promise<Plugin | null> = started.then((at) => (at.ask ? clientPlugin({ transport: "pssz", bytes: "binary" }) : null));

    // URLs and DOM keys are strings. These two functions are the only conversion
    // at the page boundary. The plugin, events and row references carry 16 bytes.
    function routeId(bytes: Uint8Array) {
        if (!(bytes instanceof Uint8Array) || bytes.length !== 16) throw Error("Invalid Teams ID.");
        return Array.from(bytes, n => n.toString(16).padStart(2, "0")).join("");
    }
    function readId(text: string) {
        if (!/^[a-f0-9]{32}$/.test(text)) throw Error("Invalid Teams route.");
        return Uint8Array.from(text.match(/../g)!, pair => Number.parseInt(pair, 16));
    }

    /** One call of the plugin, through Home's frame. A refusal is a sentence; what the machinery said is under Details (`detail`). */
    const call: Plugin["call"] = async (method, args) => {
        const [at, p] = await Promise.all([started, plugin]);
        // (Nothing was asked: Home does not carry for this page. The sentence is `where`'s.)
        if (expired) throw Error("This session ended.");
        if (!p) throw Object.assign(new Error(at.sentence), { detail: at.detail });
        try {
            return await p.call(method, args);
        } catch (error) {
            const said = ways.refusal(String(error instanceof Error ? error.message : error));
            throw Object.assign(new Error(said.message), { detail: said.detail });
        }
    };

    // Pictures are read once each and kept for the page's life.
    const pictures = new Map<string, Promise<string | null>>();
    const pictureOf = (team: string, picture: StoredLine["pictures"][number]) => {
        const key = `${team}/${picture.author}/${picture.file}`;
        if (!pictures.has(key))
            pictures.set(
                key,
                call("picture", { team: readId(team), author: picture.author, file: picture.file })
                    .then((bytes) => (bytes ? URL.createObjectURL(new Blob([bytes.buffer instanceof ArrayBuffer ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : bytes.slice()], { type: picture.mime })) : null))
                    .catch(() => null),
            );
        return pictures.get(key)!;
    };
    const lineOf = async (team: string, line: StoredLine): Promise<Line> => ({
        id: routeId(line.id),
        author: line.author,
        at: Number(line.at_ms),
        text: line.text,
        edited: line.edited,
        mentions: line.mentions,
        reactions: line.reactions,
        pictures: (await Promise.all(line.pictures.map(async (p) => ({ name: p.name, src: await pictureOf(team, p), width: p.width || null, height: p.height || null })))).filter((p): p is typeof p & { src: string } => !!p.src),
        parent: line.parent ? routeId(line.parent) : null,
        also: line.also,
        saved: line.saved,
        thread: line.thread_count ? { count: line.thread_count, last: Number(line.thread_last_ms), people: line.thread_people } : null,
        // A number: no message, but `author` setting how many days the conversation keeps its messages (0: forever).
        history: line.history_days === null || line.history_days === undefined ? null : Number(line.history_days),
    });
    const linesOf = (team: string, lines: StoredLine[]) => Promise.all(lines.map((line) => lineOf(team, line)));

    // Subscribe only once the first roster has loaded. A background invite may
    // arrive as soon as Home sees the subscription.
    const here = new Map<string, boolean>();
    let teammates: string[] = [];
    let shown: string | null = null, visibleDM = "";
    const port = top ? null : route ?? supervisorPeer();
    const member = (account: string) => !expired && !!me && account !== me && teammates.includes(account);
    function presence(account: string, state: string) {
        const value = state === "online" ? true : state === "away" ? false : null;
        if ((here.get(account) ?? null) === value) return;
        if (value == null) here.delete(account);
        else here.set(account, value);
        tell("presence", { account, here: value });
    }
    const look = async () => {
        const account = visibleDM;
        if (!port || !account || !member(account) || !dock.visible()) return;
        const result = await port.status(account).catch(() => "hidden");
        if (member(account) && account === visibleDM) presence(account, result);
    };
    port?.onClose(({ account }) => presence(account, "hidden"));
    const live = !port || typeof RTCPeerConnection === "undefined" ? null : liveSession({
        peer: port,
        iceServers: () => dock.peer.iceServers(),
        call, allowed: member,
        status: status => tell("live", status),
        message: (from, text, id, number) => tell("liveText", { from, text, id, number }),
        read: (id, number) => tell("liveRead", { id, number }),
        audio: track => tell("liveAudio", { track }),
        capture: () => navigator.mediaDevices.getUserMedia({ audio: true }),
    });
    window.addEventListener?.("pagehide", () => { live?.detach(); port?.absent(); });
    window.addEventListener?.("pageshow", e => { if (e.persisted && shown) void port?.present().catch(() => {}); });

    plugin.then((p) => {
        if (!p || !port) return;
        if (!live) port.onMessage(({ from, data, kind }) => {
            if (kind === "data") void call("heard", { from, bytes: data }).catch(() => {});
        });
        p.on("changed", ({ team }) => tell("changed", { team: routeId(team) }));
        p.on("teams_changed", () => tell("teams", undefined));
        p.on("tell", ({ to, bytes }) => {
            for (const name of to) if (member(name) && (here.has(name) || name === visibleDM))
                void port.send(name, bytes, undefined, "data").catch(() => {});
        });
        // Session changes invalidate everything this page read. Stop capture
        // and reject delayed draft writes before the new identity can use it.
        p.onSession(() => {
            expired = true;
            live?.dispose();
            port.absent();
            window.location.reload();
        });
        dock.every(20_000, () => {
            if (!shown) return;
            void call("refresh", { team: readId(shown) }).catch(() => undefined);
            void look();
        });
        // Shown to the person again (the app came to the front, the tab did): what is on screen is read again,
        // and so said to be seen (`lines`).
        dock.onVisibility((visible) => {
            if (visible && shown) {
                tell("changed", { team: shown });
                tell("liveVisible", undefined);
                void look();
            }
        });
    });

    // NAMES ARE READ AFTER THE PICTURE, NEVER BEFORE IT. A team is drawn from what the plugin holds, with each person
    // shown by their account; their names are in Profiles, which asks the person once whether Teams may show names
    // and pictures, and the read waits for their answer. So it is asked for only once a team is on screen (the page's
    // first picture is drawn: `#app` is no longer busy), nothing waits for it, and when it brings a name the page is
    // told to read the team again. Where the person said no, nobody is asked again while the page is open and
    // teammates stay shown by their accounts.
    let naming = false;
    let namesRefused = false;
    const drawn = () =>
        new Promise<void>((resolve) => {
            const app = typeof document.getElementById === "function" ? document.getElementById("app") : null;
            if (!app) return resolve();
            // (Two frames on from the one in which the page stopped being busy: that picture has been shown.)
            const look = () => (app.hasAttribute("aria-busy") ? window.requestAnimationFrame(look) : window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve())));
            look();
        });
    const readNames = (team: string) => {
        if (naming || namesRefused) return;
        naming = true;
        void drawn()
            .then(() => call("names", { team: readId(team) }))
            .then(
                (changed) => {
                    naming = false;
                    if (changed) tell("changed", { team });
                },
                () => {
                    naming = false;
                    namesRefused = true;
                },
            );
    };

    let openRepository: (() => void) | undefined;
    return {
        sample: false,
        live,
        visible: () => dock.visible(),
        async openCall(request, signal) {
            if (signal.aborted) return;
            const roster = await call("team", { team: readId(request.team) });
            if (signal.aborted) return;
            const { account } = await call("session", {});
            if (signal.aborted) return;
            if (expired || me !== account) throw Error("Your account has changed. Reopen Teams to place a call.");
            if (shown !== request.team) throw Error("The active team changed. Reopen the conversation to place a call.");
            const path = ways.callPath(account, roster && { ...roster, id: routeId(roster.id) }, request);
            if (typeof dock.open !== "function") throw Error("This version of Home cannot open Chat.");
            dock.open("chat", path);
        },
        async callAlerts() {
            if (!port) return;
            const state = await port.background("status");
            if (state === "unavailable") return state;
            if (state === "ask")
                return port.background("request", "Receive live call invitations from teammates while Teams is closed. You choose when to join and turn on your microphone.");
            return port.background("settings");
        },
        gitHub: () => (openRepository ??= privateGitHub(call, dock, plugin, window, document))(),
        /** Where the page is (ui/ways.ts `where`): `{ ask: true }`, or a sentence to show in place of the app. Asked first. */
        start: () => started,
        /** A field that takes a teammate's account (`which`: one of ui/ways.ts `FIELDS`): what it says to a browser and a password manager is the library's. */
        field: (input, which) => quietField(input, ways.FIELDS[which]),
        on,
        async session() {
            const session = await call("session", {});
            me = session.account;
            return session;
        },
        teams: async () => (await call("teams", {})).map(t => ({ ...t, id: routeId(t.id) })),
        async team(team) {
            const t = await call("team", { team: readId(team) });
            if (!t) {
                teammates = [];
                visibleDM = "";
                shown = null;
                here.clear();
                live?.leave();
                port?.absent();
                return null;
            }
            if (shown !== team) {
                live?.leave();
                visibleDM = "";
                here.clear();
                shown = team;
            }
            const members = t.people.map((p) => p.account);
            const others = members.filter((account) => account !== me);
            if (others.join() !== teammates.join()) {
                teammates = others;
                live?.review();
                for (const account of here.keys()) if (!member(account)) here.delete(account);
            }
            void port?.present().catch(() => {});
            // (Not waited for: see `readNames`.)
            readNames(team);
            const hereOf = (account: string) => here.get(account) ?? null;
            // How many messages wait in each conversation: the plugin's count (it keeps how far the person read).
            const unread = new Map((await call("unread", { team: readId(team) }).catch(() => [])).map((waiting) => [waiting.conversation, Number(waiting.count)]));
            const drafts = await call("drafts", { team: readId(team) }).then(rows => new Map(rows.map(d => [d.conversation, d.text]))).catch(() => null);
            const name = (account: string) => (t.people.find((p) => p.account === account) || { name: account }).name;
            return {
                id: routeId(t.id),
                drafts,
                name: t.name,
                // A dot is drawn for a teammate who is known to be here; for nobody else.
                people: t.people.map((p) => ({ account: p.account, name: p.name, here: hereOf(p.account) })),
                channels: t.channels.map((c) => ({ id: c.id, name: c.name, about: c.about, joined: true, members, unread: unread.get(c.id) || 0, draft: !!drafts?.has(c.id) })),
                direct: t.direct.map((account) => ({ id: `@${account}`, account, name: name(account), here: hereOf(account), draft: !!drafts?.has(`@${account}`), unread: unread.get(`@${account}`) || 0 })),
            };
        },
        // `seen`: the page draws this conversation for the person now (on a narrow screen its lists, or a thread, can
        // be in front of the one that is open).
        async lines(team, conversation, seen) {
            const target = seen && conversation.startsWith("@") ? conversation.slice(1) : "";
            if (visibleDM !== target && team === shown) {
                visibleDM = target;
                void look();
            }
            const lines = await call("lines", { team: readId(team), conversation });
            // THE PERSON IS LOOKING AT THIS CONVERSATION: the plugin is told how far they have seen it, before the
            // lists are read again (their counts come from it). Only where the page says it is drawn, and only while
            // the page is shown to them: behind another app, or in a tab that is not in front, nobody reads it.
            if (lines.length && seen === true && dock.visible()) await call("mark_read", { team: readId(team), conversation, line: lines[lines.length - 1].id }).catch(() => undefined);
            return linesOf(team, lines);
        },
        async thread(team, conversation, root) {
            const t = await call("thread", { team: readId(team), conversation, root: readId(root) });
            return t ? { root: await lineOf(team, t.root), replies: await linesOf(team, t.replies) } : null;
        },
        threads: async (team) => Promise.all((await call("threads", { team: readId(team) })).map(async (f) => ({ conversation: f.conversation, root: await lineOf(team, f.line), last: f.last ? await lineOf(team, f.last) : null }))),
        saved: async (team) => Promise.all((await call("saved", { team: readId(team) })).map(async (f) => ({ conversation: f.conversation, line: await lineOf(team, f.line) }))),
        drafts: team => call("drafts", { team: readId(team) }),
        draft: (team, conversation) => call("draft", { team: readId(team), conversation }),
        setDraft: (team, conversation, text) => call("set_draft", { team: readId(team), conversation, text }),
        async send(team, conversation, message) {
            const pictures = await Promise.all((message.pictures || []).map(async (p) => ({ name: p.name, mime: p.mime, width: p.width || 0, height: p.height || 0, bytes: new Uint8Array(await p.blob.arrayBuffer()) })));
            await call("send", { team: readId(team), conversation, message: { text: message.text, mentions: message.mentions || [], pictures, parent: message.parent ? readId(message.parent) : null, also: !!message.also } });
        },
        edit: (team, conversation, line, text) => call("edit", { team: readId(team), conversation, line: readId(line), text }),
        react: (team, conversation, line, emoji) => call("react", { team: readId(team), conversation, line: readId(line), emoji }),
        save: (team, conversation, line, on) => call("save", { team: readId(team), line: readId(line), on }),
        createTeam: (name) => call("create_team", { name }).then(routeId),
        createChannel: (team, name, about, days) => call("create_channel", { team: readId(team), name, about: about || "", keep_days: days || 0 }),
        /** How long a conversation keeps its messages, who may change it, and what the person's own messages there take. */
        async history(team, conversation) {
            const now = await call("history", { team: readId(team), conversation });
            return { days: Number(now.days), managers: now.managers, mayChange: now.may_change, usedBytes: Number(now.used_bytes), pastLimit: Number(now.past_limit) };
        },
        setHistory: (team, conversation, days) => call("set_history", { team: readId(team), conversation, days }),
        freeSpace: (team, conversation) => call("free_space", { team: readId(team), conversation }),
        invite: (team, account) => call("invite", { team: readId(team), account }),
        join: (inviter) => call("join", { inviter }).then(routeId),
        openDirect: async (team, account) => `@${account}`,
    };
}
