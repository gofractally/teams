import type { Register, Check, Files } from "./fixture.ts";
import { required, turn, browserObject } from "./fixture.ts";
import { createData } from "../ui/data.ts";
import * as ways from "../ui/ways.ts";
import type { LivePeer } from "../ui/supervisor-peer.ts";
import type { Methods, Events, Plugin } from "../ui/teams.ts";
import type { Library } from "../ui/model.ts";

export function waysCases(test: Register, assert: Check, files: Files) {
    test("only in Home's frame, with Home carrying, is anything asked", () => {
        assert.deepEqual(ways.where(true, { account: "alice", supervisor: true }), { go: true });
        assert.deepEqual(ways.where(false, { account: "alice", supervisor: true }), { ask: true, account: "alice" });
        for (const hello of [null, { account: null, supervisor: false }, { account: "alice", supervisor: false }, { account: "alice" }]) {
            const at = ways.where(false, hello);
            assert.equal(at.ask, undefined, JSON.stringify(hello));
            assert.equal(at.go, undefined, JSON.stringify(hello));
            assert.ok(at.sentence?.endsWith("."), JSON.stringify(hello));
        }
        assert.equal(ways.where(false, null).sentence, "Teams opens inside Home.");
        assert.equal(ways.where(false, { account: null, supervisor: false }).sentence, "Sign in to Home to use Teams.");
        assert.equal(ways.where(false, { account: "alice", supervisor: false }).sentence, "Teams cannot reach your keys in this browser yet.");
    });

    test("a refusal is a sentence, and what the machinery said is kept for Details", () => {
        assert.deepEqual(ways.refusal("vault-apart: this browser keeps your vault apart from this page: this app's keys cannot be used here"), {
            message: "Teams cannot reach your keys in this browser yet.",
            detail: "this browser keeps your vault apart from this page: this app's keys cannot be used here",
        });
        assert.equal(ways.refusal("vault-locked: your vault is locked on this device: open it with your passkey").message, "Your keys are locked on this device. Unlock them in Home, then try again.");
        // A kind is taken off; a plugin's own sentence with a colon in it is left whole.
        assert.deepEqual(ways.refusal("declined: you said no"), { message: "you said no" });
        assert.deepEqual(ways.refusal("bob: not an account"), { message: "bob: not an account" });
        // Words that only resemble the vault's are not the vault's refusal.
        assert.deepEqual(ways.refusal("this browser keeps your vault apart"), { message: "this browser keeps your vault apart" });
    });

    test("the kinds are the pinned runtime list", () => {
        const source = files.read("tests/runtime-kinds.txt");
        // The runtime's module of kinds, whole: from its head to the brace that closes it.
        const from = source.indexOf("pub mod kind {");
        const mod = source.slice(from, source.indexOf("\n}\n", from));
        // Every kind the module declares, by its name; and the names its own list (`ALL`) holds.
        const declared = Object.fromEntries([...mod.matchAll(/pub const ([A-Z_]+): &str = "([^"]*)";/g)].map((m) => [m[1], m[2]]));
        const list = mod.slice(mod.indexOf("pub const ALL"));
        const listed = [...list.slice(0, list.indexOf("];")).matchAll(/^\s+([A-Z_]+),$/gm)].map((m) => m[1]);
        // THE LIST WAS READ WHOLE, AND IT IS THE RUNTIME'S: every name in it is a kind the module declares, and the
        // module declares no kind beside them but the one a failure travels WITHOUT (a plugin's own sentence has no
        // kind in front of it; `parts` gives it this name).
        assert.deepEqual(listed.filter((name) => !(name in declared)), []);
        assert.deepEqual(Object.keys(declared).filter((name) => !listed.includes(name)), ["PLUGIN"]);
        assert.equal(ways.parts("a sentence of a plugin's own").kind, declared.PLUGIN);
        // The page knows exactly those.
        assert.deepEqual([...ways.KINDS].sort(), listed.map((name) => declared[name]).sort());
    });

    // ---- the data layer, on a library that records ----
    // The GitHub panel runs separately in tests/github.mts with a real DOM.
    const teamId = new Uint8Array(16).fill(0xa1);
    const teamPath = "a1".repeat(16);
    const messageId = (n: number) => new Uint8Array(16).fill(n);
    type Name = keyof Methods;
    type Args = Methods[Name][0];
    type Answer = { [K in Name]?: (args: Methods[K][0]) => Methods[K][1] | Promise<Methods[K][1]> };
    type Handlers = { [K in keyof Events]: ((value: Events[K]) => void)[] };
    type Frames = { busy: boolean; app: { hasAttribute(name: string): boolean }; frame(callback: () => void): void };
    type Scenario = {
        top: boolean;
        hello: { account: string | null; supervisor: boolean } | null;
        answer?: Answer;
        page?: Frames;
    };
    const run = async ({ top, hello, answer, page }: Scenario) => {
        const events: Handlers = { changed: [], teams_changed: [], tell: [] };
        const asked = {
            plugins: 0, calls: Array<Name>(), said: Array<[Name, Args]>(), replaced: Array<string>(),
            presented: 0, peers: Array<string>(), every: 0, frames: 0, kept: Array<string>(),
            shown: true, visibility: Array<(shown: boolean) => void>(),
            events,
        };
        const plugin: Plugin = {
            async call<K extends Name>(method: K, args: Methods[K][0]) {
                asked.calls.push(method);
                asked.said.push([method, structuredClone(args)]);
                const handler = answer?.[method];
                if (!handler) throw Error("Unexpected plugin call " + method);
                return await handler(args);
            },
            on<K extends keyof Events>(event: K, handler: (value: Events[K]) => void) {
                const list: ((value: Events[K]) => void)[] = events[event];
                list.push(handler);
            },
            onSession() {},
        };
        const library: Library = {
            account: { ready: Promise.resolve(hello?.account) },
            clientPlugin(options) {
                assert.equal(options.transport, "pssz");
                assert.equal(options.bytes, "binary");
                asked.plugins++;
                return plugin;
            },
            dock: {
                ready: Promise.resolve(hello),
                peer: { async iceServers() { return { stun: [], turn: [] }; } },
                every: () => void asked.every++,
                visible: () => asked.shown,
                onVisibility: handler => void asked.visibility.push(handler),
                open() { throw Error("Unexpected dock.open"); },
            },
            onlyInHome: () => top ? (asked.replaced.push("to Home"), true) : false,
            quietField: input => input,
        };
        const route: LivePeer = {
            async instance() { return "test"; }, async present() { asked.presented++; }, absent() {},
            onMessage: () => () => {}, onClose: () => () => {}, async send() {},
            async connect() { throw Error("Unexpected peer connection"); },
            async status(account) { asked.peers.push(account); return "away"; },
            async receipts() { return false; }, async background() { return "denied"; },
        };
        const window = browserObject<Window>({
            addEventListener() {}, requestAnimationFrame: page?.frame,
            location: { pathname: "/", search: "?open=dev", hash: "#x", replace: (to: string) => asked.replaced.push(to) },
            localStorage: {
                getItem: (name: string) => (asked.kept.push(name), null),
                setItem: (name: string) => void asked.kept.push(name),
                removeItem: (name: string) => void asked.kept.push(name),
                length: 0, key: () => null,
            },
        }, "window");
        const document = browserObject<Document>({
            createElement: () => (asked.frames++, {}),
            getElementById: (id: string) => id === "app" ? page?.app ?? null : null,
        }, "document");
        const data = createData(library, window, document, route);
        await turn();
        return { asked, data };
    };

    type Wait = { resolve(changed: boolean): void; reject(reason: Error): void };
    function pending() {
        let control: Wait | undefined;
        return {
            start() { return new Promise<boolean>((resolve, reject) => { control = {resolve,reject}; }); },
            resolve(changed: boolean) { required(control, "pending operation").resolve(changed); control = undefined; },
            reject(reason: Error) { required(control, "pending operation").reject(reason); control = undefined; },
        };
    }

    test("in Home with Home carrying: the plugin is made once and the calls go to it", async () => {
        const { asked, data } = await run({ top: false, hello: { account: "alice", supervisor: true }, answer: {session: () => ({account:"alice", name:"Alice"}), teams: () => []} });
        assert.deepEqual(await data.start(), { ask: true, account: "alice" });
        assert.deepEqual(await data.session(), { account: "alice", name: "Alice" });
        assert.deepEqual(await data.teams(), []);
        assert.deepEqual([asked.plugins, asked.calls, asked.replaced, asked.presented, asked.every, asked.frames], [1, ["session", "teams"], [], 0, 1, 0]);
    });

    test("the page keeps plugin IDs binary on calls, file uploads and team events", async () => {
        const { asked, data } = await run({
            top: false, hello: { account: "alice", supervisor: true },
            answer: {create_team: () => teamId, join: () => teamId, send: () => messageId(1), edit: () => ""},
        });
        const changed: string[] = [];
        data.on("changed", event => changed.push(event.team));
        required(asked.events.changed[0])({ team: teamId });
        assert.deepEqual(changed, [teamPath]);
        assert.equal(await data.createTeam("Garden"), teamPath);
        assert.equal(await data.join("bob"), teamPath);
        const parent = "0b".repeat(16), bytes = Uint8Array.of(0, 0x80, 0xff);
        await data.send(teamPath, "dev", { text: "Bird", parent, pictures: [
            { name: "bird.png", mime: "image/png", blob: new Blob([bytes]), width: 1, height: 1, src: "" },
        ] });
        const sent = required(asked.said.at(-1))[1];
        if (!("message" in sent)) throw Error("Missing message");
        assert.deepEqual(sent.team, teamId);
        assert.deepEqual(sent.message.parent, messageId(11));
        assert.deepEqual(sent.message.pictures[0].bytes, bytes);
        await data.edit(teamPath, "dev", parent, "Nest");
        assert.deepEqual(asked.said.at(-1), ["edit", {
            team: teamId, conversation: "dev", line: messageId(11), text: "Nest",
        }]);
    });

    test("where Home does not carry, no plugin is made, nothing is said to the dock, and a call is refused in a sentence", async () => {
        for (const hello of [null, { account: null, supervisor: false }, { account: "alice", supervisor: false }]) {
            const { asked, data } = await run({ top: false, hello });
            const at = await data.start();
            assert.equal(at.ask, undefined);
            await assert.rejects(data.createTeam("Probe"), { message: at.sentence });
            assert.deepEqual([asked.plugins, asked.calls, asked.presented, asked.every, asked.frames], [0, [], 0, 0, 0], JSON.stringify(hello));
        }
    });

    test("at its own address the tab is handed to Home by the library's one hand-over (common-lib test/dock.test.mjs has the address), and nothing is asked", async () => {
        const { asked } = await run({ top: true, hello: null });
        assert.deepEqual([asked.replaced, asked.plugins, asked.calls, asked.frames], [["to Home"], 0, [], 0]);
    });

    test("the vault's refusal, carried back by Home, is the plain sentence with the vault's words under Details", async () => {
        const { data } = await run({
            top: false,
            hello: { account: "alice", supervisor: true },
            answer: { create_team: () => Promise.reject(new Error("vault-apart: this browser keeps your vault apart from this page: this app's keys cannot be used here")) },
        });
        await assert.rejects(data.createTeam("Probe"), { message: "Teams cannot reach your keys in this browser yet.", detail: "this browser keeps your vault apart from this page: this app's keys cannot be used here" });
    });

    test("a team is answered without its names, which are asked for only after the page has drawn, and a name that comes tells the page to read again", async () => {
        // The page as the layer sees it: `#app`, busy until its first picture; frames that a test lets pass one at a time.
        const frames: (()=>void)[] = [];
        const page: Frames = { busy: true, app: { hasAttribute: (name) => name === "aria-busy" && page.busy }, frame: (f) => void frames.push(f) };
        const pass = async (n: number) => {
            for (let i = 0; i < n; i++) {
                frames.splice(0).forEach((f) => f());
                await turn();
            }
        };
        // Profiles' question is on screen and nobody has answered it: the names read does not come back.
        const answerNames = pending();
        const team = { id: teamId, name: "Fractally", people: [{ account: "alice", name: "alice" }, { account: "bob", name: "bob" }], channels: [{ id: "general", name: "general", about: "" }], direct: ["bob"], unread_from: [] };
        const answer: Answer = {
            names: answerNames.start, session: () => ({account:"alice",name:"alice"}),
            teams: () => [{id:teamId,name:"Fractally"}], team: () => team, drafts: () => [], unread: () => [],
        };
        const { asked, data } = await run({ top: false, hello: { account: "alice", supervisor: true }, answer, page });
        const told: string[] = [];
        data.on("changed", (detail) => told.push(detail.team));
        const soon = async <T>(promise: Promise<T>) => {
            let timer: ReturnType<typeof setTimeout> | undefined;
            try {
                const timeout = new Promise<never>((_, reject) => {
                    timer = setTimeout(() => reject(new Error("waited for the names")), 500);
                });
                return await Promise.race([promise, timeout]);
            } finally {
                clearTimeout(timer);
            }
        };

        assert.deepEqual(await soon(data.session()), { account: "alice", name: "alice" });
        assert.deepEqual(await soon(data.teams()), [{ id: teamPath, name: "Fractally" }]);
        const drawn = await soon(data.team(teamPath));
        // People by their accounts, and nothing asked of Profiles while the page has no picture, however many frames pass.
        assert.deepEqual(required(drawn).people.map((p) => p.name), ["alice", "bob"]);
        await pass(5);
        assert.ok(!asked.calls.includes("names"), `asked before the first picture: ${asked.calls}`);
        // The first picture is drawn: the names are asked for once, and a second look at the team asks no second time.
        page.busy = false;
        await pass(5);
        await soon(data.team(teamPath));
        await pass(5);
        assert.equal(asked.calls.filter((method) => method === "names").length, 1);
        assert.deepEqual(told, []);
        // The person allows it, and a name came: the page is told to read the team again.
        answerNames.resolve(true);
        await pass(2);
        assert.deepEqual(told, [teamPath]);
        // A read that brings no new name tells nothing.
        await soon(data.team(teamPath));
        await pass(5);
        answerNames.resolve(false);
        await pass(2);
        assert.deepEqual([asked.calls.filter((method) => method === "names").length, told], [2, [teamPath]]);
        // The person said no: nobody is asked again while the page is open, and the team is still answered.
        await soon(data.team(teamPath));
        await pass(5);
        answerNames.reject(new Error("declined: you said no"));
        await pass(2);
        assert.deepEqual(required(await soon(data.team(teamPath))).people.map((p) => p.name), ["alice", "bob"]);
        await pass(5);
        assert.deepEqual([asked.calls.filter((method) => method === "names").length, told], [3, [teamPath]]);
    });

    // ---- how far the person has read: the plugin's, and nowhere else ----
    // (Each is played twice: signed in under a name that fits an account number with a teammate whose name does, and
    // under one that does not with a teammate whose name does not.)
    for (const [me, mate] of [["alice-4821", "bobby-7302"], ["alexandra-whitfield-4821", "bartholomew-quince-7302"]]) {
        const fractally = { id: teamId, name: "Fractally", people: [{ account: me, name: me }, { account: mate, name: mate }], channels: [{ id: "general", name: "general", about: "" }, { id: "dev", name: "dev", about: "" }], direct: [mate], unread_from: [] };
        const line = (id: string, author: string) => ({ id: messageId(Number(id[1])), author, at_ms: 1_800_000_000_000, text: id, edited: false, mentions: [], pictures: [], reactions: [], parent: null, also: false, saved: false, thread_count: 0, thread_last_ms: 0, thread_people: [], history_days: null });
        const teamsPlugin = (more?: Answer): Answer => ({
            session: () => ({account:me,name:me}), team: () => fractally,
            unread: () => [{ conversation: "dev", count: 3 }, { conversation: `@${mate}`, count: 1 }],
            lines: args => args.conversation === "dev" ? [line("m1", mate), line("m2", me), line("m3", mate)] : [],
            names: () => false, drafts: () => [], mark_read: () => true, ...more,
        });

        test(`signed in as ${me}: how many messages wait in each conversation is the plugin's count: asked once for the team, and nothing of it is kept on the device`, async () => {
            const { asked, data } = await run({ top: false, hello: { account: me, supervisor: true }, answer: teamsPlugin() });
            await data.session();
            const team = required(await data.team(teamPath));
            assert.deepEqual(team.channels.map((c) => [c.id, c.unread]), [["general", 0], ["dev", 3]]);
            assert.deepEqual(team.direct.map((d) => [d.id, d.unread]), [[`@${mate}`, 1]]);
            assert.deepEqual(asked.said.filter(([method]) => method === "unread" || method === "lines"), [["unread", { team: teamId }]]);
            await data.lines(teamPath, "dev", true);
            assert.deepEqual(asked.kept, []);
        });

        test(`signed in as ${me}: the count of a team is not held up by a count that fails: its conversations are listed with none`, async () => {
            const { data } = await run({ top: false, hello: { account: me, supervisor: true }, answer: teamsPlugin({unread: () => Promise.reject(new Error("host: not now"))}) });
            await data.session();
            assert.deepEqual(required(await data.team(teamPath)).channels.map((c) => [c.id, c.unread]), [["general", 0], ["dev", 0]]);
        });

        test(`signed in as ${me}: a conversation on screen is said to be seen as far as its newest line, before its lines are answered; one that is not drawn, or a page that is not shown, says nothing`, async () => {
            const read = pending();
            const answer = teamsPlugin({mark_read: read.start});
            const { asked, data } = await run({ top: false, hello: { account: me, supervisor: true }, answer });
            await data.session();

            // SHOWN: the newest line the page is given, whoever wrote it. The lines are not answered before the plugin
            // has taken it (the lists that follow count from it).
            let answered: string[] | null = null;
            void data.lines(teamPath, "dev", true).then((lines) => (answered = Array.from(lines, (l) => l.id)));
            await turn();
            assert.deepEqual(asked.said.filter(([method]) => method === "mark_read"), [["mark_read", { team: teamId, conversation: "dev", line: messageId(3) }]]);
            assert.equal(answered, null);
            read.resolve(true);
            await turn();
            assert.deepEqual(answered, ["01".repeat(16), "02".repeat(16), "03".repeat(16)]);
            // The plugin could not take it: the lines are answered all the same.
            answered = null;
            void data.lines(teamPath, "dev", true).then((lines) => (answered = Array.from(lines, (l) => l.id)));
            await turn();
            read.reject(new Error("host: not now"));
            await turn();
            assert.deepEqual(answered, ["01".repeat(16), "02".repeat(16), "03".repeat(16)]);
            // A conversation with nothing in it: nothing was seen.
            assert.equal((await data.lines(teamPath, "general", true)).length, 0);
            // NOT DRAWN (the page read them behind its lists, as a narrow screen does at its start): nobody has seen
            // them, whatever the page says of anything else.
            for (const drawn of [false, undefined]) assert.equal((await data.lines(teamPath, "dev", drawn)).length, 3);
            assert.equal(asked.said.filter(([method]) => method === "mark_read").length, 2);
            // NOT SHOWN (behind another app, or the tab is not in front): the lines are read, and nobody has seen them.
            asked.shown = false;
            assert.equal((await data.lines(teamPath, "dev", true)).length, 3);
            assert.equal(asked.said.filter(([method]) => method === "mark_read").length, 2);
        });

        test(`signed in as ${me}: shown to the person again, the page is told to read what is on screen again`, async () => {
            const { asked, data } = await run({ top: false, hello: { account: me, supervisor: true }, answer: teamsPlugin() });
            const told: string[] = [];
            data.on("changed", (detail) => told.push(detail.team));
            await data.session();
            assert.equal(asked.visibility.length, 1);
            const [shownAgain] = asked.visibility;
            // (No team is on screen yet: there is nothing to read again.)
            shownAgain(true);
            assert.deepEqual(told, []);
            await data.team(teamPath);
            shownAgain(false);
            assert.deepEqual(told, []);
            shownAgain(true);
            assert.deepEqual(told, [teamPath]);
        });
    }

    // ---- a conversation's own place in the page ----
    test("the page opens at the team and the conversation its address names, and never at a conversation of another team", () => {
        const teams = [{ id: "aa", name: "Garden" }, { id: "bb", name: "Orchard" }];
        const rows: [string,{ team: string; open: string }][] = [
            ["", { team: "aa", open: "" }],
            ["?open=dev", { team: "aa", open: "dev" }],
            ["?team=bb&open=plans", { team: "bb", open: "plans" }],
            ["?team=bb&open=@bobby-7302", { team: "bb", open: "@bobby-7302" }],
            ["?team=bb&open=@bartholomew-quince-7302", { team: "bb", open: "@bartholomew-quince-7302" }],
            ["?team=bb", { team: "bb", open: "" }],
            // A team the person is not in: their first team, and not the conversation that was asked for in the other.
            ["?team=cc&open=plans", { team: "aa", open: "" }],
        ];
        for (const [search, at] of rows) assert.deepEqual(ways.place(search, teams), at, search);
        assert.deepEqual(ways.place("?team=aa&open=plans", []), { team: "", open: "" });
    });

    test("a team opens in the conversation asked for where it has it, else in general, else in its first channel", () => {
        const team = { channels: [{ id: "dev", name: "dev" }, { id: "general", name: "general" }], direct: [{ id: "@bobby-7302" }, { id: "@bartholomew-quince-7302" }] };
        assert.equal(ways.opens(team, "dev"), "dev");
        for (const mate of ["@bobby-7302", "@bartholomew-quince-7302"]) assert.equal(ways.opens(team, mate), mate);
        for (const asked of ["", undefined, "plans", "@carol-5503"]) assert.equal(ways.opens(team, asked), "general", String(asked));
        assert.equal(ways.opens({ channels: [{ id: "dev", name: "dev" }], direct: [] }, ""), "dev");
        assert.equal(ways.opens({ channels: [], direct: [] }, "dev"), "");
    });


    test("drafts read, update and clear through the client plugin without local storage", async () => {
        const draft = { conversation: "@bob", text: "Discuss the release" };
        const { data, asked } = await run({
            top: false, hello: { account: "alice", supervisor: true },
            answer: { drafts: () => [draft], draft: () => draft.text, set_draft: () => null },
        });
        await data.setDraft(teamPath, draft.conversation, draft.text);
        assert.deepEqual(await data.drafts(teamPath), [draft]);
        assert.equal(await data.draft(teamPath, draft.conversation), draft.text);
        await data.setDraft(teamPath, draft.conversation, "");
        assert.deepEqual(asked.said, [
            ["set_draft", { team: teamId, ...draft }],
            ["drafts", { team: teamId }],
            ["draft", { team: teamId, conversation: draft.conversation }],
            ["set_draft", { team: teamId, conversation: draft.conversation, text: "" }],
        ]);
        assert.deepEqual(asked.kept, []);
    });

    test("only the visible direct conversation asks for a Supervisor presence connection", async () => {
        const team = {
            id: teamId, name: "Team", people: ["alice", "bob", "carol"].map(account => ({ account, name: account })),
            channels: [], direct: ["bob", "carol"], unread_from: [],
        };
        const answer: Answer = {
            team: () => team, session: () => ({account:"alice",name:"Alice"}),
            names: () => false, lines: () => [], drafts: () => [], unread: () => [],
        };
        const { asked, data } = await run({ top: false, hello: { account: "alice", supervisor: true }, answer });
        await data.session();
        await data.team(teamPath);
        await data.lines(teamPath, "general", true);
        await data.lines(teamPath, "@bob", false);
        assert.equal(asked.presented, 1);
        assert.deepEqual(asked.peers, []);
        await data.lines(teamPath, "@bob", true);
        const result = await data.team(teamPath);
        assert.deepEqual(asked.peers, ["bob"]);
        assert.deepEqual(required(result).direct.map(d => d.here), [false, null]);
    });
}
