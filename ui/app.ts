import type {
    TeamsData, Person, TeamSummary, Team, History, Receipt, Replies, Thread,
    Found, Draft, Line, Upload, FieldKind,
} from "./model.ts";
import * as rows from "./rows.ts";
import * as typed from "./typed.ts";
import * as ways from "./ways.ts";

type ListKind = "threads" | "drafts" | "saved";
type View = { kind: "conversation"; id: string } | { kind: ListKind };
type ListItem = Thread | Draft | Found;
type Conversation = { id: string; name: string; about: string; members: string[] } &
    ({ direct: true; person: Person } | { direct: false });
type Compose = { placeholder: string; parent?: string; also?: string };
type Close = () => void;
type Sheet = (close: Close) => HTMLElement;
type Pane = "main" | "side" | "thread";
type Attrs = Record<string, string | number | boolean | null | undefined | ((event: Event) => void)>;
type Child = Node | string | null | false | undefined;
type Content = Child | Child[];
type LiveLine = Receipt & { row: HTMLElement };
export type PageState = {
    me: Person | null; teams: TeamSummary[]; team: Team | null; view: View | null;
    lines: Line[]; thread: (Replies & { conversation: string }) | null;
    list: ListItem[]; dialog: string | null; notice: string; noticeDetail: string;
};
function reason(error: unknown) {
    const message = typeof error === "object" && error && "message" in error ? String(error.message) : String(error);
    const detail = typeof error === "object" && error && "detail" in error && typeof error.detail === "string" ? error.detail : undefined;
    return { message, detail };
}

// THE PAGE. It draws what the data layer (`TeamsData`) answers and
// tells it what the person did; it keeps nothing of its own but what is on
// screen (which team, which conversation, which thread is open).
//
// Text a person wrote is only ever put into the page as text
// (`textContent`): nothing here makes HTML from it.
export function startPage(window: Window & { Veil?: { requireUpload(image: Blob): Promise<unknown> }; console?: Pick<Console, "error">; ResizeObserver?: typeof ResizeObserver }, document: Document, data: TeamsData) {
    const root = document.getElementById("app");
    if (!root) throw Error("The Teams page needs an app element.");
    const EMOJI = ["👍", "🎉", "❤️", "😂", "👀", "🙏", "✅", "🚀", "🤔", "👋", "🔥", "💯", "😅", "😮", "😢", "☕", "📌", "⭐"];

    // ---- small tools ----
    const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs, ...children: Content[]) => {
        const node = document.createElement(tag);
        for (const [name, value] of Object.entries(attrs || {})) {
            if (value === false || value == null) continue;
            if (typeof value === "function") node.addEventListener(name.slice(2), value);
            else if (name === "class") node.className = String(value);
            else node.setAttribute(name, value === true ? "" : String(value));
        }
        for (const child of children.flat()) if (child != null && child !== false) node.append(child);
        return node;
    };
    const ICONS = {
        waveform: "M3 10v4m4-8v12M12 2v20m5-15v10m4-7v4",
        voice: "M6 3h3l1 5-2 2c1 3 3 5 6 6l2-2 5 1v3a3 3 0 0 1-3 3C10 21 3 14 3 6a3 3 0 0 1 3-3z",
        video: "M4 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM16 10l6-4v12l-6-4",
        check: "M5 12l4 4L19 6",
        alerts: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4",
        threads: "M5 6h14v9H10l-4 3v-3H5z",
        drafts: "M5 19l1-4L16 5l3 3L9 18zM14 7l3 3",
        branch: "M6 3v10a6 6 0 0 0 6 6h4M6 19v-3a6 6 0 0 1 6-6h2a4 4 0 0 0 4-4M16 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0M16 4a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
        saved: "M7 4h10v16l-5-4-5 4z",
        plus: "M12 5v14M5 12h14",
        back: "M15 5l-7 7 7 7",
        close: "M6 6l12 12M18 6L6 18",
        people: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c0-3 3-5 6-5s6 2 6 5M17 11a2.5 2.5 0 1 0 0-5M17 14c2 0 4 2 4 5",
        smile: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 14c1 1.5 2.2 2 3.5 2s2.500-.5 3.500-2M9 10h.01M15 10h.01",
        picture: "M4 6h16v12H4zM4 15l4-4 4 4 3-3 5 5M15 9.500h.01",
        at: "M16 12a4 4 0 1 0-1.200 2.800c.700 1.200 4.200 1.200 4.200-2.800a7 7 0 1 0-3 5.700",
        send: "M4 12l16-8-6 16-3-6z",
        reply: "M5 6h14v9H10l-4 3v-3H5z",
        edit: "M5 19l1-4L16 5l3 3L9 18z",
        home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
        chevron: "M7 10l5 5 5-5",
    };
    const icon = (name: keyof typeof ICONS) => {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("class", "icon");
        svg.setAttribute("aria-hidden", "true");
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", ICONS[name]);
        svg.append(path);
        return svg;
    };
    const hue = (text: string) => [...text].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 360, 7);
    const initials = (name: string) =>
        name
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((word) => word[0].toUpperCase())
            .join("");
    const avatar = (person: Person, size?: string) => h("span", { class: `avatar ${size || ""}`, style: null, "data-hue": String(Math.floor(hue(person.account) / 30)), "aria-hidden": "true" }, initials(person.name));
    // Who is here: a dot. Where that is not known (null), nothing is drawn rather than "away".
    const presence = (here: Person["here"]) => (here == null ? "" : here ? "Here now" : "Away");
    const dot = (p: Person) => h("span", {
        class: p.here == null ? "dot" : p.here ? "dot here" : "dot away",
        "data-presence": p.account, title: presence(p.here), hidden: p.here == null,
    });
    const presenceText = (tag: "p" | "span" | "small", p: Person) =>
        h(tag, { class: "presence", "data-presence": p.account, hidden: p.here == null }, presence(p.here));
    // Something the person did that the data layer refused: said in words, never thrown away.
    const said = (promise: Promise<unknown>) => promise.catch((error: unknown) => notice(reason(error).message, reason(error).detail));
    // What is said of a time (ui/rows.ts): a time is its writer's word, and one that is no date is said as no time.
    // A ROW THAT CANNOT BE DRAWN SAYS SO IN ITS PLACE, and everything around it is drawn (ui/rows.ts `row`).
    // `what`: the row (a word of `rows.UNSHOWN`); `instead`: the plain row, given the words. What the machinery
    // said is kept where a refusal's is, under the notice's Details, and written to the console: each once,
    // however often the row is drawn again.
    const told = new Set();
    const drawnOr = (what: keyof typeof rows.UNSHOWN, instead: (words: string) => HTMLElement, draw: () => HTMLElement) =>
        rows.row(
            draw,
            () => instead(rows.UNSHOWN[what]),
            (error) => {
                const detail = reason(error).message;
                if (told.has(`${what}: ${detail}`)) return;
                told.add(`${what}: ${detail}`);
                (window.console ?? console).error(error);
                notice(rows.UNSHOWN[what], detail);
            },
        );
    const plainLine = (words: string) => h("p", { class: "event unshown" }, words);

    // ---- what is on screen ----
    const state: PageState = {
        me: null,
        teams: [],
        team: null,
        // { kind: "conversation", id } | { kind: "threads" | "drafts" | "saved" }
        view: null,
        lines: [],
        thread: null, // { conversation, root, replies }
        list: [], // what a threads / drafts / saved view lists
        dialog: null,
        notice: "", noticeDetail: "",
    };
    const activeTeam = () => {
        if (!state.team) throw Error("Choose a team first.");
        return state.team;
    };
    const viewer = () => {
        if (!state.me) throw Error("Sign in to use Teams.");
        return state.me;
    };
    const people = () => (state.team ? state.team.people : []);
    const person = (account: string) => people().find((p) => p.account === account) || { account, name: account, here: false };
    const conversation = (id: string): Conversation | null => {
        if (!state.team) return null;
        if (id.startsWith("@")) {
            const p = person(id.slice(1));
            return { id, direct: true, name: p.name, about: presence(p.here), person: p, members: [viewer().account, p.account] };
        }
        const c = activeTeam().channels.find((x) => x.id === id);
        return c ? { ...c, direct: false } : null;
    };
    const label = (c: Conversation) => (c.direct ? c.name : `# ${c.name}`);
    const pane = (name: Pane) => root.setAttribute("data-pane", name);
    // Whether the conversation's own pane is drawn now. A narrow screen draws one pane at a time (style.css): what
    // the page reads behind its lists, or behind a thread, nobody has seen.
    const narrow = window.matchMedia("(max-width: 700px)");
    const drawn = () => !narrow.matches || root.getAttribute("data-pane") === "main";
    // Brings a pane in front by the person's own press (Back, a thread closed), and reads again: where that
    // draws the conversation that is open (on a narrow screen, back from its thread), what arrived behind the
    // thread is seen from here.
    const front = (name: Pane) => {
        pane(name);
        changed();
    };

    // ---- a message's text: links and mentions marked, the rest as written ----
    const textOf = (line: Line) => {
        const out = h("span", { class: "text" });
        for (const token of line.text.split(/(\s+)/)) {
            const mention = /^@([a-z][a-z0-9-]*)(.*)$/.exec(token);
            if (mention && line.mentions.includes(mention[1])) {
                out.append(h("span", { class: `mention${mention[1] === viewer().account ? " me" : ""}` }, `@${person(mention[1]).name}`), mention[2]);
                continue;
            }
            let link = null;
            if (token.startsWith("https://")) {
                try {
                    link = new URL(token);
                } catch {
                    link = null;
                }
            }
            if (link && link.protocol === "https:") out.append(h("a", { href: link.href, target: "_blank", rel: "noopener noreferrer" }, token));
            else out.append(token);
        }
        return out;
    };

    const reactions = (line: Line, where: string) =>
        h(
            "div",
            { class: "reactions" },
            line.reactions.map((r) =>
                h(
                    "button",
                    { class: `reaction${r.by.includes(viewer().account) ? " mine" : ""}`, title: r.by.map((a) => person(a).name).join(", "), onclick: () => said(data.react(activeTeam().id, where, line.id, r.emoji)) },
                    h("span", { class: "emoji" }, r.emoji),
                    h("span", { class: "count" }, String(r.by.length)),
                ),
            ),
            line.reactions.length ? h("button", { class: "reaction add", "aria-label": "Add a reaction", onclick: (e) => pickEmoji(e.currentTarget, (emoji) => said(data.react(activeTeam().id, where, line.id, emoji))) }, icon("smile")) : null,
        );

    /** One line. `where`: its conversation. `inThread`: drawn in the thread's panel (no thread summary under it). */
    const drawLine = (line: Line, where: string, compact: boolean, inThread: boolean) => {
        const author = person(line.author);
        const actions = h(
            "div",
            { class: "actions" },
            h("button", { "aria-label": "Add a reaction", title: "Add a reaction", onclick: (e) => pickEmoji(e.currentTarget, (emoji) => said(data.react(activeTeam().id, where, line.id, emoji))) }, icon("smile")),
            !inThread ? h("button", { "aria-label": "Reply in a thread", title: "Reply in a thread", onclick: () => openThread(where, line.parent || line.id) }, icon("reply")) : null,
            h("button", { class: line.saved ? "on" : "", "aria-label": line.saved ? "Remove from saved" : "Save", title: line.saved ? "Remove from saved" : "Save", onclick: () => said(data.save(activeTeam().id, where, line.id, !line.saved)) }, icon("saved")),
            line.author === viewer().account ? h("button", { "aria-label": "Edit", title: "Edit", onclick: () => editLine(where, line) }, icon("edit")) : null,
        );
        return h(
            "article",
            { class: `line${compact ? " compact" : ""}${line.mentions.includes(viewer().account) ? " to-me" : ""}`, "data-line": line.id, tabindex: "0", onfocus: () => actions.scrollIntoView({ block: "nearest" }) },
            compact ? h("time", { class: "gutter" }, rows.clock(line.at)) : avatar(author),
            h(
                "div",
                { class: "body" },
                !inThread && line.parent ? h("button", { class: "replied", onclick: () => line.parent && openThread(where, line.parent) }, "replied to a thread: ", h("span", { "data-civility": "preview", "data-civ-author": state.lines.find(l => l.id === line.parent)?.author }, excerpt(where, line.parent))) : null,
                compact ? null : h("header", {}, h("b", { "data-civility": "preview", "data-civ-author": line.author }, author.name), h("time", {}, rows.clock(line.at))),
                h("p", { "data-civility": "message", "data-civ-author": line.author, "data-civ-item": line.author === viewer().account ? "" : line.id }, textOf(line), line.edited ? h("span", { class: "edited" }, " (edited)") : null),
                line.pictures.map((p) => h("figure", {}, h("img", { src: p.src, alt: p.name, width: p.width, height: p.height, loading: "lazy" }), h("figcaption", { "data-civility": "preview", "data-civ-author": line.author }, p.name))),
                line.reactions.length ? reactions(line, where) : null,
                !inThread && line.thread
                    ? h(
                          "button",
                          { class: "thread-summary", onclick: () => openThread(where, line.id) },
                          line.thread.people.slice(0, 3).map((a) => avatar(person(a), "tiny")),
                          h("b", {}, `${line.thread.count} ${line.thread.count === 1 ? "reply" : "replies"}`),
                          h("span", {}, rows.ago(line.thread.last, "Last reply ")),
                      )
                    : null,
            ),
            actions,
        );
    };
    const excerpt = (where: string, rootId: string) => {
        const first = state.lines.find((l) => l.id === rootId);
        const text = first ? first.text : "an earlier message";
        return text.length > 60 ? `${text.slice(0, 60)}…` : text;
    };

    /** Lines with a rule at each new day; a line right after one of the same author is drawn without the name again. */
    // How long a conversation may keep its messages: days -> the words for it (0: forever).
    const KEEP: Record<number, string> = { 0: "Forever", 365: "1 year", 90: "90 days", 30: "30 days", 7: "7 days", 1: "1 day" };
    const KEEP_ORDER = [0, 365, 90, 30, 7, 1];
    const keepSelect = (days: number) => h("select", { name: "keep", "aria-label": "Keep messages for" }, KEEP_ORDER.map((d) => h("option", Object.assign({ value: String(d) }, d === days ? { selected: "" } : {}), KEEP[d])));
    const keepSays = (days: number) => (days ? `Messages older than ${KEEP[days] || `${days} days`} are removed.` : "Messages are kept forever.");
    const sizeOf = (bytes: number) => (bytes < 1024 ? `${bytes} bytes` : bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
    const drawLines = (lines: Line[], where: string, inThread: boolean) => {
        const out = [];
        let before = null;
        // The day the lines are under (null: none yet). A line whose time is no date has no day line of its own.
        let under = null;
        for (const line of lines) {
            const day = rows.day(line.at);
            if (!inThread && day !== null && day !== under) {
                out.push(h("div", { class: "day", role: "separator" }, h("span", {}, rows.dayLabel(line.at))));
                before = null;
            }
            if (day !== null) under = day;
            const days = line.history;
            if (days !== null && days !== undefined) {
                // No message: somebody set how long this conversation keeps its messages.
                out.push(drawnOr("message", plainLine, () => h("p", { class: "event", "data-line": line.id }, `${person(line.author).name} set history to ${KEEP[days] ? KEEP[days].toLowerCase() : `${days} days`}`)));
                before = null;
                under = null;
                continue;
            }
            const compact = !!before && before.author === line.author && rows.soon(before.at, line.at) && !line.parent && !before.parent;
            out.push(drawnOr("message", plainLine, () => drawLine(line, where, compact, inThread)));
            before = line;
        }
        return out;
    };

    // A picture as it is sent: no larger than 1280 on its longer side and no more than 400 KB, drawn again by the
    // browser (so nothing but the picture itself is in the file), WebP where the browser makes it, else JPEG.
    const PICTURE_SIDE = 1280;
    const PICTURE_BYTES = 400 * 1024;
    const smaller = async (file: File) => {
        const bitmap = await createImageBitmap(file);
        try {
            const scale = Math.min(1, PICTURE_SIDE / Math.max(bitmap.width, bitmap.height));
            let [width, height] = [Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale))];
            for (let attempt = 0; attempt < 8; attempt++) {
                const canvas = document.createElement("canvas");
                [canvas.width, canvas.height] = [width, height];
                canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
                for (const type of ["image/webp", "image/jpeg"]) {
                    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.82));
                    if (blob && blob.type === type && blob.size <= PICTURE_BYTES) {
                        if (!window.Veil) throw Error("Veil is unavailable. Nothing was uploaded.");
                        await window.Veil.requireUpload(blob);
                        return { name: file.name, mime: type, width, height, blob, src: URL.createObjectURL(blob) };
                    }
                }
                [width, height] = [Math.max(1, Math.round(width * 0.75)), Math.max(1, Math.round(height * 0.75))];
            }
            throw new Error("too large");
        } finally {
            bitmap.close();
        }
    };

    // ---- the composer ----
    // A touch screen with nothing that hovers: what is typed comes from a keyboard on the screen.
    const onScreenKeys = () => window.matchMedia("(pointer: coarse) and (hover: none)").matches;
    const draftSync = new WeakMap<Element, (text: string) => void>();
    const composer = (where: string, options: Compose) => {
        const pictures: Upload[] = [];
        const tray = h("div", { class: "tray" });
        const field = h("textarea", { rows: "1", placeholder: options.placeholder, "aria-label": options.placeholder, enterkeyhint: onScreenKeys() ? "enter" : "send" });
        const popup = h("ul", { class: "mentions", role: "listbox", hidden: true });
        const also = options.also ? h("input", { type: "checkbox", id: "also" }) : null;
        const drawTray = () =>
            tray.replaceChildren(
                ...pictures.map((p, i) =>
                    h("span", { class: "chip" }, h("img", { src: p.src, alt: "" }), p.name, h("button", { "aria-label": `Remove ${p.name}`, onclick: () => (pictures.splice(i, 1), drawTray()) }, icon("close"))),
                ),
            );
        const grow = () => {
            field.style.height = "auto";
            field.style.height = `${Math.min(field.scrollHeight, 200)}px`;
        };
        // Coalesce rapid input. Serialize the writes so an older reply
        // cannot restore a draft after it has been sent.
        const team = activeTeam().id;
        let pending = 0;
        let writing = Promise.resolve();
        let dirty = false;
        const save = () => {
            if (options.parent) return;
            if (pending) clearTimeout(pending);
            pending = 0;
            const text = field.value;
            dirty = true;
            writing = writing.then(() => data.setDraft(team, where, text)).then(
                () => { if (!pending && field.value === text) dirty = false; },
                error => notice("Draft could not be saved.", error.message),
            );
        };
        const edit = () => {
            if (options.parent) return;
            dirty = true;
            if (pending) clearTimeout(pending);
            pending = window.setTimeout(save, 250);
        };
        field.addEventListener("blur", () => { if (pending) save(); });
        const syncDraft = (text: string) => {
            if (!dirty && document.activeElement !== field && field.value !== text) {
                field.value = text;
                grow();
            }
        };
        draftSync.set(field, syncDraft);
        // The word being typed, if it begins with @.
        const typed = () => /(^|\s)@([a-z0-9-]*)$/.exec(field.value.slice(0, field.selectionStart));
        const choose = (account: string) => {
            const found = typed();
            if (!found) return;
            const start = field.selectionStart - found[2].length;
            field.value = `${field.value.slice(0, start)}${account} ${field.value.slice(field.selectionStart)}`;
            edit();
            popup.hidden = true;
            field.focus();
        };
        const suggest = () => {
            const found = typed();
            const who = found ? people().filter((p) => p.account !== viewer().account && (p.account.startsWith(found[2]) || p.name.toLowerCase().startsWith(found[2]))) : [];
            popup.hidden = !who.length;
            popup.replaceChildren(...who.slice(0, 6).map((p, i) => h("li", { role: "option", class: i === 0 ? "first" : "", "data-account": p.account, onmousedown: (e) => (e.preventDefault(), choose(p.account)) }, avatar(p, "tiny"), h("b", {}, p.name), h("span", {}, `@${p.account}`), dot(p))));
        };
        const send = async () => {
            const text = field.value.trim();
            if (!text && !pictures.length) return;
            const accounts = people().map((p) => p.account);
            const mentions = [...new Set((text.match(/(^|\s)@[a-z][a-z0-9-]*/g) || []).map((m) => m.trim().slice(1)).filter((a) => accounts.includes(a)))];
            const sending = pictures.slice();
            try {
                await data.send(team, where, { text, mentions, pictures: sending, parent: options.parent || null, also: !!(also && also.checked) });
            } catch (error) {
                return notice(reason(error).message, reason(error).detail);
            }
            pictures.splice(0, sending.length);
            if (field.value.trim() === text) {
                field.value = "";
                save();
            }
            // ("Also send to the channel" is asked of each answer anew.)
            if (also) also.checked = false;
            drawTray();
            grow();
        };
        field.addEventListener("input", () => (grow(), suggest(), edit()));
        field.addEventListener("keydown", (e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
                const first = popup.hidden ? null : popup.querySelector("li");
                // (On a phone's keyboard Return is a new line, as in every messenger there: the arrow sends.)
                if (!first && onScreenKeys()) return;
                e.preventDefault();
                if (first) choose(first.getAttribute("data-account") ?? "");
                else send();
            } else if (e.key === "Escape") popup.hidden = true;
        });
        // (Safari gives a ticked box and a pressed button no focus: the person goes on typing, and Enter sends, only
        // if the field is given it back.)
        if (also) also.addEventListener("change", () => field.focus());
        const file = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp", hidden: true, multiple: true });
        file.addEventListener("change", async () => {
            const chosen = Array.from(file.files ?? []);
            file.value = "";
            for (const f of chosen) {
                try {
                    pictures.push(await smaller(f));
                } catch (error) {
                    notice(`${f.name} could not be attached.`, reason(error).message);
                }
            }
            drawTray();
            field.focus();
        });
        if (!options.parent) {
            if (state.team?.drafts) syncDraft(state.team.drafts.get(where) || "");
            else said(data.draft(team, where).then(syncDraft));
        }
        return h(
            "form",
            { class: "composer", onsubmit: (e) => (e.preventDefault(), send()) },
            popup,
            h(
                "div",
                { class: "box" },
                field,
                tray,
                h(
                    "div",
                    { class: "tools" },
                    file,
                    h("button", { type: "button", "aria-label": "Add a picture", title: "Add a picture", onclick: () => file.click() }, icon("picture")),
                    h("button", { type: "button", "aria-label": "Add an emoji", title: "Add an emoji", onclick: (e) => pickEmoji(e.currentTarget, (emoji) => ((field.value += emoji), edit(), field.focus())) }, icon("smile")),
                    h("button", { type: "button", "aria-label": "Mention a teammate", title: "Mention a teammate", onclick: () => ((field.value += (field.value && !/\s$/.test(field.value) ? " " : "") + "@"), edit(), field.focus(), (field.selectionStart = field.value.length), suggest()) }, icon("at")),
                    also ? h("label", { class: "also", for: "also" }, also, `Also send to ${options.also}`) : h("span", { class: "grow" }),
                    h("button", { type: "submit", class: "send", "aria-label": "Send", title: "Send" }, icon("send")),
                ),
            ),
        );
    };

    // ---- small windows ----
    let popover: HTMLDivElement | null = null;
    const closePopover = () => (popover && popover.remove(), (popover = null));
    const pickEmoji = (anchor: EventTarget | null, chosen: (emoji: string) => void) => {
        if (!anchor || !("getBoundingClientRect" in anchor) || typeof anchor.getBoundingClientRect !== "function") return;
        closePopover();
        popover = h("div", { class: "emoji-picker", role: "dialog", "aria-label": "Choose an emoji" }, EMOJI.map((emoji) => h("button", { type: "button", onclick: () => (closePopover(), chosen(emoji)) }, emoji)));
        document.body.append(popover);
        const at = anchor.getBoundingClientRect();
        const box = popover.getBoundingClientRect();
        popover.style.left = `${Math.max(8, Math.min(at.left, window.innerWidth - box.width - 8))}px`;
        popover.style.top = `${at.top - box.height - 6 > 8 ? at.top - box.height - 6 : at.bottom + 6}px`;
    };
    document.addEventListener("mousedown", (e) => popover && e.target instanceof Node && !popover.contains(e.target) && closePopover());

    const dialog = (title: string, body: Sheet, done?: Sheet, onClose?: Close) => {
        const close = () => {
            state.dialog = null;
            sheet.remove();
            onClose?.();
        };
        const sheet: HTMLDivElement = h(
            "div",
            { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": title, onmousedown: (e) => e.target === sheet && close() },
            h("div", { class: "card" }, h("header", {}, h("h2", {}, title), h("button", { class: "plain", "aria-label": "Close", onclick: close }, icon("close"))), body(close), done ? done(close) : null),
        );
        state.dialog = title;
        document.body.append(sheet);
        const first = sheet.querySelector<HTMLElement>("input, textarea");
        if (first) first.focus();
        return close;
    };
    // Chat owns the call, including confirmation, local device permissions,
    // incoming calls and hangup. Teams only reviews which people to pass on.
    let closeCall: Close | null = null;
    const chooseCall = (mode: ways.CallMode, trigger: HTMLElement) => {
        if (state.dialog || state.view?.kind !== "conversation") return;
        const c = conversation(state.view.id);
        if (!c || !data.openCall) return;
        const openCall = data.openCall;
        const owner = viewer().account, team = activeTeam().id;
        const { MAX_CALL_PEERS, callAccount } = ways;
        const visible = new Set(people().map((p) => p.account));
        const choices = [...new Set(c.members)].filter((p) => p !== owner && visible.has(p) && callAccount(p));
        if (!choices.length) return notice("There are no other members to call here.");
        const selected = new Set(c.direct ? choices : []);
        const controller = new AbortController();
        const title = mode === "video" ? "Video call" : "Voice call";
        let first: HTMLButtonElement | undefined;
        closeCall = dialog(title, (close) => {
            const problem = h("p", { class: "problem", role: "alert" });
            const summary = h("p", { class: "call-summary", role: "status" });
            const go = h("button", { type: "button", class: "primary" }, "Open Chat");
            const options = new Map<string, HTMLButtonElement>();
            let busy = false;
            const paint = () => {
                go.disabled = busy || !selected.size;
                go.replaceChildren(busy ? "Checking…" : "Open Chat");
                for (const [account, choice] of options) {
                    const yes = selected.has(account);
                    choice.setAttribute("aria-pressed", yes ? "true" : "false");
                    choice.disabled = busy || (!yes && selected.size >= MAX_CALL_PEERS);
                }
                const who = [...selected].map((p) => "@" + p).join(", ");
                summary.replaceChildren(selected.size ? "Share " + who + " with Chat. " : "",
                    selected.size > 1 ? "Chat will ask before creating a new group and starting the call."
                        : selected.size ? "Confirm the call in Chat." : "Select up to three people.");
            };
            const option = (account: string) => {
                const p = person(account);
                const label = [avatar(p, "small"), h("span", {}, h("b", {}, p.name), h("small", {}, "@" + account))];
                if (c.direct) return h("div", { class: "call-person" }, label);
                const choice: HTMLButtonElement = h("button", {
                    type: "button", class: "call-person", "data-call-peer": account, onclick: () => {
                        if (busy || choice.disabled) return;
                        if (!selected.delete(account)) selected.add(account);
                        problem.replaceChildren();
                        paint();
                    },
                }, label, icon("check"));
                options.set(account, choice);
                return choice;
            };
            go.addEventListener("click", async () => {
                if (busy || !selected.size || controller.signal.aborted) return;
                busy = true;
                problem.replaceChildren();
                paint();
                try {
                    await openCall({ owner, team, conversation: c.id, mode, peers: [...selected] }, controller.signal);
                    if (!controller.signal.aborted) close();
                } catch (error) {
                    if (controller.signal.aborted) return;
                    busy = false;
                    paint();
                    problem.replaceChildren(...wordsOf(error));
                }
            });
            const list = h("div", { class: "call-list" }, choices.map(option));
            first = options.values().next().value || go;
            paint();
            return h("div", { class: "details call-picker" },
                c.direct ? null : h("h3", {}, "Call people in ", label(c)),
                list, summary, problem,
                h("footer", {}, h("button", { type: "button", class: "quiet", onclick: close }, "Cancel"), go));
        }, undefined, () => {
            controller.abort();
            closeCall = null;
            trigger.focus();
        });
        first?.focus();
    };
    const callButtons = (c: Conversation) => {
        if (!data.openCall || !c.members.some((p) => p !== viewer().account)) return null;
        return h("div", { class: "call-actions", role: "group", "aria-label": "Call in Chat" },
            (["voice", "video"] as const).map((mode) => {
                const title = mode === "voice" ? "Voice call" : "Video call";
                return h("button", {
                    type: "button", class: "plain", "aria-label": title, title, "data-call": mode,
                    onclick: (e) => chooseCall(mode, e.currentTarget as HTMLButtonElement),
                }, icon(mode));
            }));
    };
    const formDialog = (title: string, fields: HTMLElement[], button: string, submit: (values: Record<string, string>, close: Close, form: HTMLFormElement) => Promise<void>) =>
        dialog(title, (close) => {
            const problem = h("p", { class: "problem", role: "alert" });
            const form = h(
                "form",
                {
                    onsubmit: async (e) => {
                        e.preventDefault();
                        try {
                            const values: Record<string, string> = {};
                            for (const [key, value] of new FormData(form)) if (typeof value === "string") values[key] = value;
                            await submit(values, close, form);
                        } catch (error) {
                            problem.replaceChildren(...wordsOf(error));
                        }
                    },
                },
                fields,
                problem,
                h("footer", {}, h("button", { type: "button", class: "quiet", onclick: close }, "Cancel"), h("button", { type: "submit", class: "primary" }, button)),
            );
            return form;
        });
    // A field whose value has a form (`convert`: ui/typed.ts) shows it in that form as the person types: nobody is
    // asked to fix capitals or spaces.
    const fieldOf = (name: string, text: string, attrs: Attrs, hint?: string, convert?: typeof typed.channelName) => {
        // (`name` is the form's own word for the value, never one a password manager reads as a sign-in's: "team", "channel", "about".)
        const input = h("input", Object.assign({ name, autocomplete: "off", "data-1p-ignore": "true", "data-lpignore": "true", "data-bwignore": "true", "data-form-type": "other" }, attrs));
        if (convert) typed.attach(input, convert);
        return h("label", { class: "field" }, h("span", {}, text), input, hint ? h("small", {}, hint) : null);
    };
    // A field that takes a teammate's account is nobody's sign-in: what it says to a browser is the network
    // library's (`data.field`: an example for a placeholder, no `name`), so no password manager lays its list
    // of saved accounts over it. Its value is read from the field itself (`accountField.value`).
    const accountField = (which: FieldKind, text: string) => {
        const input = data.field(h("input", { required: true, class: "person" }), which);
        typed.attach(input, typed.accountName);
        return h("label", { class: "field" }, h("span", {}, text), input);
    };
    const accountIn = (form: HTMLFormElement) => accountTyped(form.querySelector<HTMLInputElement>("input.person")!.value);
    const accountTyped = (text: string) => {
        const account = typed.done(typed.accountName(text).text);
        if (!account) throw new Error("Type who it is: for example alice");
        return account;
    };

    const createTeam = () => {
        const close = formDialog(
            "Create a team",
            [
                h("p", {}, "A team is a group of people with its own channels. You can invite people once it is made."),
                fieldOf("team", "Team name", { required: true, maxlength: "40", placeholder: "Fractally" }),
                h("button", { type: "button", class: "link", id: "have-invitation", onclick: () => (close(), joinTeam()) }, "Were you invited to a team? Join it"),
            ],
            "Create team",
            async ({ team }, done) => {
                const id = await data.createTeam(team.trim());
                done();
                await refresh();
                await openTeam(id);
            },
        );
    };
    const joinTeam = () =>
        formDialog("Join a team", [h("p", {}, "Type who invited you, as they are known on this network."), accountField("inviter", "Invited by")], "Join", async (_, close, form) => {
            const id = await data.join(accountIn(form));
            close();
            await refresh();
            await openTeam(id);
        });
    const createChannel = () =>
        formDialog(
            "Create a channel",
            [
                fieldOf("channel", "Name", { required: true, placeholder: "design" }, "Names are lower-case, with hyphens for spaces.", typed.channelName),
                fieldOf("about", "What it is for (optional)", { maxlength: "80" }),
                h("details", { class: "more" }, h("summary", {}, "History"), h("label", { class: "field" }, h("span", {}, "Keep messages for"), keepSelect(0), h("small", {}, "Older messages are removed for everyone. You can change this later."))),
            ],
            "Create channel",
            async ({ channel: asTyped, about, keep }, close) => {
                const name = typed.done(typed.channelName(asTyped).text);
                if (!name) throw new Error("Give the channel a name");
                if (activeTeam().channels.some((c) => c.name === name)) throw new Error(`There is a channel named ${name} already`);
                const id = await data.createChannel(activeTeam().id, name, about, Number(keep) || 0);
                close();
                await openConversation(id);
            },
        );
    const invitePeople = () =>
        formDialog(`Invite people to ${activeTeam().name}`, [h("p", {}, "They get an invitation the next time they open Teams. Only people on the team can read its channels."), accountField("invitee", "Invite")], "Send invitation", async (_, close, form) => {
            const said = await data.invite(activeTeam().id, accountIn(form));
            close();
            notice(said);
        });
    // How long the conversation keeps its messages, in its details: said to everyone, changed by those who may.
    // Making it shorter removes messages for good, so that is asked once more before it is done.
    const historyOf = (c: Conversation, close: Close) => {
        const box = h("section", { class: "history" }, h("h3", {}, "History"), h("p", { class: "says" }, "…"));
        // (What is not there is left out: `replaceChildren` would write the word "null" for it.)
        const show = (...children: (HTMLElement | null)[]) => box.replaceChildren(h("h3", {}, "History"), ...children.filter(child => child !== null));
        const done = async (promise: Promise<string>) => {
            try {
                const sentence = await promise;
                close();
                notice(sentence);
                await refresh();
            } catch (error) {
                show(h("p", { class: "problem", role: "alert" }, ...wordsOf(error)));
            }
        };
        const draw = (now: History) => {
            const names = now.managers.map((a) => person(a).name).join(" and ");
            const select = now.mayChange ? keepSelect(now.days) : null;
            if (select)
                select.onchange = () => {
                    const days = Number(select.value);
                    const shorter = days !== 0 && (now.days === 0 || days < now.days);
                    if (!shorter) return done(data.setHistory(activeTeam().id, c.id, days));
                    show(
                        h("p", { class: "warning", role: "alert" }, `Messages older than ${KEEP[days]} will be removed for everyone. This cannot be undone.`),
                        h("footer", {}, h("button", { type: "button", class: "quiet", onclick: () => draw(now) }, "Cancel"), h("button", { type: "button", class: "primary danger", id: "remove-older", onclick: () => done(data.setHistory(activeTeam().id, c.id, days)) }, "Remove older messages")),
                    );
                };
            show(
                h("p", { class: "says" }, keepSays(now.days)),
                select ? h("label", { class: "field" }, h("span", {}, "Keep messages for"), select, h("small", {}, "A longer time does not bring back messages that were already removed.")) : h("small", {}, `${names || "Whoever made this channel"} can change this.`),
                h("p", { class: "storage" }, `Your messages here use about ${sizeOf(now.usedBytes)} of your storage${now.usedBytes ? " (pictures not counted)" : ""}.`),
                now.pastLimit ? h("button", { type: "button", class: "quiet", id: "free-space", onclick: () => done(data.freeSpace(activeTeam().id, c.id)) }, `Free up space: ${now.pastLimit} ${now.pastLimit === 1 ? "message" : "messages"} past the limit`) : null,
            );
        };
        data.history(activeTeam().id, c.id).then(draw, (error) => show(h("p", { class: "problem" }, ...wordsOf(error))));
        return box;
    };
    const details = (c: Conversation) =>
        dialog(label(c), (close) =>
            h(
                "div",
                { class: "details" },
                c.direct ? presenceText("p", c.person) : c.about ? h("p", { "data-civility": "channel" }, c.about) : null,
                h("h3", {}, `${c.members.length} ${c.members.length === 1 ? "member" : "members"}`),
                h("ul", { class: "members" }, c.members.map((a) => person(a)).map((p) => h("li", {}, avatar(p, "small"), h("b", {}, p.name), h("span", {}, `@${p.account}`), dot(p), presenceText("span", p)))),
                historyOf(c, close),
                h(
                    "details",
                    {},
                    h("summary", {}, "Details"),
                    h("p", {}, "Messages here are kept in each member's own files, locked with a key that only the members of this team hold."),
                    h("p", {}, "A dot beside a name says the person has Teams open now. It is shown for teammates who have you in their contacts; of anybody else nothing is known."),
                    h("p", {}, "When messages are kept for a limited time, older ones stop being shown to everyone at once. Each person's own copies are taken out of their own files the next time they write in this team, or when they press \"Free up space\". Nobody can delete another member's files: a teammate who does not open Teams keeps their old messages stored, hidden from everyone and still using their storage, until they open it again."),
                ),
            ),
        );
    const editLine = (where: string, line: Line) =>
        dialog("Edit message", (close) => {
            const field = h("textarea", { rows: "4" }, line.text);
            return h("form", { onsubmit: async (e) => (e.preventDefault(), await data.edit(activeTeam().id, where, line.id, field.value.trim()), close()) }, field, h("footer", {}, h("button", { type: "button", class: "quiet", onclick: close }, "Cancel"), h("button", { type: "submit", class: "primary" }, "Save")));
        });
    // What a refusal says: its sentence, and what lies behind it (the words of the machinery) only under "Details".
    const wordsOf = (error: unknown) => {
        const { message, detail } = reason(error);
        return detail ? [message, h("details", { class: "behind" }, h("summary", {}, "Details"), h("p", {}, detail))] : [message];
    };
    const notice = (text: string, detail?: string) => {
        state.notice = text;
        state.noticeDetail = detail || "";
        drawNotice();
        // (One with Details stays long enough to open them.)
        window.setTimeout(() => state.notice === text && ((state.notice = ""), drawNotice()), detail ? 20000 : 5000);
    };
    const drawNotice = () => {
        const old = document.getElementById("notice");
        if (old) old.remove();
        if (state.notice) document.body.append(h("div", { id: "notice", role: "status" }, ...wordsOf({ message: state.notice, detail: state.noticeDetail })));
    };

    // Live text is intentionally separate from the durable composer.
    // Joining never enables capture. Even an incoming session starts muted.
    if (data.live) {
        const live = data.live;
        const title = h("strong", { role: "status" });
        const call = h("section", { class: "live-panel", "aria-label": "Live chat and audio", hidden: true });
        const actions = h("div", { class: "live-actions" });
        const list = h("div", { class: "live-lines", role: "log", "aria-label": "Live messages" });
        const input = h("input", { type: "text", maxlength: 2000, autocomplete: "off", placeholder: "Live message", "aria-label": "Live message" });
        const speaker = h("audio", {});
        const listen = h("button", { class: "quiet", hidden: true, onclick: () => said(play()) }, "Play audio");
        const play = async () => {
            await speaker.play();
            listen.hidden = true;
        };
        let newest: LiveLine | undefined, sent: LiveLine | undefined, read: Receipt | undefined, sending = false;
        const mark = () => {
            if (!newest || call.hidden || list.hidden || !data.visible?.() || !document.hasFocus?.()) return;
            const line = newest.row.getBoundingClientRect();
            const pane = list.getBoundingClientRect();
            if (!line.height || line.bottom > Math.min(window.innerHeight, pane.bottom) + 1 || line.bottom <= Math.max(0, pane.top)) return;
            const { id, number } = newest;
            newest = undefined;
            void live.acknowledge(id, number).catch(() => {});
        };
        const check = () => { if (newest) window.requestAnimationFrame?.(mark); };
        window.addEventListener("focus", check);
        document.addEventListener("visibilitychange", check);
        list.addEventListener("scroll", check);
        call.addEventListener("focusin", check);
        const append = (who: string, text: string, author: string) => {
            const row = h("p", {}, h("b", {}, who + " "), h("span", { "data-civility": "message", "data-civ-author": author }, text));
            list.append(row);
            while (list.childElementCount > 100) list.firstElementChild!.remove();
            list.scrollTop = list.scrollHeight;
            return row;
        };
        const showRead = () => {
            if (sent && read && sent.id === read.id && sent.number <= read.number) {
                sent.row.append(h("small", { role: "status" }, " · Read"));
                sent = undefined;
            }
        };
        const chat = h("form", { onsubmit: async e => {
            e.preventDefault();
            const text = input.value.trim();
            if (!text || sending) return;
            sending = true;
            try {
                const result = await live.send(text);
                if (!result.current || call.hidden) return;
                sent = { ...result, row: append("You", text, viewer().account) };
                showRead();
                if (input.value.trim() === text) input.value = "";
                input.focus();
            } catch (error) { notice(reason(error).message); }
            finally { sending = false; }
        } }, input, h("button", { type: "submit", class: "primary" }, "Send"));
        call.append(title, h("small", {}, "Live messages disappear when you leave."), actions, speaker, listen, list, chat);
        document.body.append(call);
        data.on("liveText", ({ from, text, id, number }) => {
            newest = { id, number, row: append("@" + from, text, from) };
            check();
        });
        data.on("liveRead", value => { read = value; showRead(); });
        data.on("liveVisible", check);
        data.on("liveAudio", ({ track }) => {
            speaker.srcObject = new MediaStream([track]);
            void play().catch(() => { if (speaker.srcObject) listen.hidden = false; });
        });
        data.on("live", ({ phase, account, unmuted, reason }) => {
            call.hidden = phase === "idle";
            if (phase === "idle") {
                if (speaker.srcObject) speaker.pause();
                speaker.srcObject = null;
                listen.hidden = true;
                input.value = "";
                list.replaceChildren();
                sent = read = newest = undefined;
                if (reason) notice(reason);
                return;
            }
            const incoming = phase === "incoming";
            const connected = phase === "live";
            title.textContent = {
                incoming: `@${account} invited you to a live chat`,
                inviting: `Inviting @${account}…`,
                connecting: `Connecting to @${account}…`,
                live: `Live with @${account}`,
            }[phase];
            chat.hidden = list.hidden = !connected;
            if (connected) check();
            actions.replaceChildren();
            if (incoming) actions.append(h("button", { class: "primary", onclick: () => said(live.accept()) }, "Join muted"));
            if (connected) actions.append(h("button", {
                class: unmuted ? "primary" : "quiet",
                onclick: async () => {
                    try { await live.microphone(!unmuted); }
                    catch { notice("Allow microphone access for Teams in Home settings and in your browser, then try again."); }
                },
            }, unmuted ? "Mute" : "Enable mic"));
            actions.append(h("button", { class: "quiet", onclick: () => live.leave() }, incoming ? "Decline" : connected ? "Leave" : "Cancel"));
        });
    }

    // ---- the panes ----
    const rail = () =>
        h(
            "nav",
            { class: "rail", "aria-label": "Your teams" },
            state.teams.map((t) =>
                drawnOr(
                    "team",
                    (words) => h("button", { class: "team unshown", title: words, "aria-label": words, disabled: true }, "?"),
                    () => h("button", { class: `team${state.team && t.id === activeTeam().id ? " current" : ""}`, title: t.name, "aria-label": t.name, "data-team": t.id, onclick: () => openTeam(t.id) }, initials(t.name)),
                ),
            ),
            !state.team && data.gitHub ? h("button", { class: "team", title: "GitHub commits", "aria-label": "GitHub commits", onclick: data.gitHub }, icon("branch")) : null,
            h("button", { class: "team new", title: "Create a team", "aria-label": "Create a team", onclick: createTeam }, icon("plus")),
        );
    const row = (attrs: Attrs, ...children: Content[]) => h("li", {}, h("button", attrs, ...children));
    const plainRow = (words: string) => row({ class: "unshown", disabled: true }, h("span", { class: "name" }, words));
    const isView = (kind: View["kind"], id?: string) => state.view && state.view.kind === kind && (id === undefined || (state.view.kind === "conversation" && state.view.id === id));
    const side = () => {
        const { callAlerts } = data;
        const t = activeTeam();
        return h(
            "aside",
            { class: "side" },
            h("header", {}, h("h1", { "data-civility": "team" }, t.name), h("button", { class: "plain", "aria-label": "Invite people", title: "Invite people", onclick: invitePeople }, icon("people"))),
            data.sample ? h("p", { class: "sample" }, "Sample team. Nothing here is sent.") : null,
            h(
                "div",
                { class: "scroll" },
                h(
                    "ul",
                    { class: "nav" },
                    row({ class: isView("threads") ? "current" : "", onclick: () => openList("threads") }, icon("threads"), "Threads"),
                    row({ class: isView("drafts") ? "current" : "", onclick: () => openList("drafts") }, icon("drafts"), "Drafts & sent"),
                    row({ class: isView("saved") ? "current" : "", onclick: () => openList("saved") }, icon("saved"), "Saved"),
                    data.live && callAlerts ? row({ onclick: () => said(callAlerts().then(state => {
                        if (state === "allowed") notice("Home can now show calls when Teams is closed.");
                        else if (state === "denied") notice("You can enable call alerts in Home → Settings → Apps.");
                        else if (state === "unavailable") notice("Call alerts are unavailable. Check your privacy settings in Home.");
                    })) }, icon("alerts"), "Call alerts") : null,
                    data.gitHub ? row({ onclick: data.gitHub }, icon("branch"), "GitHub commits") : null,
                ),
                h("h2", {}, "Channels"),
                h(
                    "ul",
                    { class: "channels" },
                    t.channels.map((c) => drawnOr("channel", plainRow, () => row({ class: `${isView("conversation", c.id) ? "current" : ""}${c.unread ? " unread" : ""}`, "data-conversation": c.id, onclick: () => openConversation(c.id) }, h("span", { class: "hash" }, "#"), h("span", { class: "name", "data-civility": "channel" }, c.name), c.draft ? icon("drafts") : null, c.unread ? h("span", { class: "badge" }, String(c.unread)) : null))),
                    row({ class: "add", onclick: createChannel }, h("span", { class: "hash" }, icon("plus")), "Add channels"),
                ),
                h("h2", {}, "Direct messages"),
                h(
                    "ul",
                    { class: "direct" },
                    t.direct.map((d) => drawnOr("person", plainRow, () => row({ class: `${isView("conversation", d.id) ? "current" : ""}${d.unread ? " unread" : ""}`, "data-conversation": d.id, onclick: () => openConversation(d.id) }, h("span", { class: "who" }, avatar(d, "small"), dot(d)), h("span", { class: "name", "data-civility": "preview", "data-civ-author": d.account }, d.name), d.draft ? icon("drafts") : null, d.unread ? h("span", { class: "badge" }, String(d.unread)) : null))),
                    row({ class: "add", onclick: invitePeople }, h("span", { class: "hash" }, icon("plus")), "Invite people"),
                ),
            ),
            h(
                "nav",
                { class: "tabs", "aria-label": "Sections" },
                h("button", { class: "current", onclick: () => pane("side") }, icon("home"), h("span", {}, "Home")),
                h("button", { onclick: () => openList("threads") }, icon("threads"), h("span", {}, "Threads")),
                h("button", { onclick: () => openList("drafts") }, icon("drafts"), h("span", {}, "Drafts")),
                h("button", { onclick: () => openList("saved") }, icon("saved"), h("span", {}, "Saved")),
            ),
        );
    };
    const back = (to: Pane) => h("button", { class: "plain back", "aria-label": "Back", onclick: () => front(to) }, icon("back"));
    // A BOX THE PERSON TYPES IN IS MADE ONCE AND STAYS. The lists and the lines are drawn again whenever something
    // arrives (a teammate's message, who is here); the box a person is typing in is not: its words, its caret, its
    // focus, the pictures waiting in it and its list of names stay as they are. A pane that is drawn again for the
    // conversation it already shows gets an empty stand-in where its box is, and `draw` keeps the one on the page.
    const boxFor = (key: string, where: string, options: Compose) => {
        const there = [...root.querySelectorAll("form.composer")].some((form) => form.getAttribute("data-key") === key);
        const box = there ? h("form", { class: "composer" }) : composer(where, options);
        box.setAttribute("data-key", key);
        return box;
    };
    // At the newest line, the person follows what arrives, and stays there when the box below grows or the
    // on-screen keyboard takes room; once they scroll up to read, they stay where they are.
    const tracking = new WeakMap<Element, { newest(): void; readingUp(): boolean }>();
    const following = (lines: HTMLDivElement) => {
        let put: number | undefined;
        // (Whether the person scrolled up is read from where the list is, not from scroll events, which a browser
        // sends when it pleases: they are reading further up if the list is away from its end AND not where this
        // page last put it.)
        const newest = () => ((lines.scrollTop = lines.scrollHeight), (put = lines.scrollTop));
        const readingUp = () => lines.scrollHeight - lines.scrollTop - lines.clientHeight >= 60 && lines.scrollTop !== put;
        tracking.set(lines, { newest, readingUp });
        const follow = () => readingUp() || newest();
        queueMicrotask(newest);
        if (window.ResizeObserver) new window.ResizeObserver(follow).observe(lines);
        // (A picture takes its room when it has loaded, which is after its line was drawn.)
        lines.addEventListener("load", follow, true);
        return lines;
    };
    const main = () => {
        if (!state.view) return h("main", { class: "main" });
        if (state.view.kind !== "conversation") return listView();
        const c = conversation(state.view.id);
        const { live } = data;
        // No such conversation, and none to show in its place (`refresh` goes to the team's first one): the pane
        // says so, and has the way back.
        if (!c) return h("main", { class: "main" }, h("header", {}, back("side")), h("p", { class: "empty" }, "No channels yet."));
        const lines = h("div", { class: "lines", role: "log", "aria-label": `Messages in ${label(c)}` }, state.lines.length ? drawLines(state.lines, c.id, false) : h("p", { class: "empty", "data-civility": "preview" }, c.direct ? `This is the start of your messages with ${c.name}.` : `This is the start of # ${c.name}.`));
        following(lines);
        const key = `${activeTeam().id}/${c.id}`;
        return h(
            "main",
            { class: "main", "data-key": key },
            h(
                "header",
                {},
                back("side"),
                c.direct ? h("span", { class: "who" }, avatar(c.person, "small"), dot(c.person)) : null,
                h("div", { class: "title" }, h("h2", { "data-civility": c.direct ? "preview" : "channel", "data-civ-author": c.direct ? c.person.account : undefined }, label(c)), c.direct ? presenceText("small", c.person) : c.about ? h("small", { "data-civility": "channel" }, c.about) : null),
                callButtons(c),
                c.direct && live ? h("button", { class: "quiet go-live", title: "Live chat and audio", "aria-label": "Go live", onclick: () => said(live.invite(c.person.account)) }, icon("waveform"), h("span", {}, "Go live")) : null,
                h("button", { class: "plain members", "aria-label": "Members and details", title: "Members and details", onclick: () => details(c) }, icon("people"), h("span", {}, String(c.members.length))),
            ),
            lines,
            boxFor(key, c.id, { placeholder: `Message ${label(c)}` }),
        );
    };
    const LISTS = { threads: ["Threads", "No threads yet. Answer a message to start one."], drafts: ["Drafts & sent", "Nothing waiting to be sent."], saved: ["Saved", "Nothing saved. Save a message to find it here."] };
    const listView = () => {
        if (!state.view || state.view.kind === "conversation") throw Error("Choose a list to view.");
        const [title, none] = LISTS[state.view.kind];
        const item = (entry: ListItem) => {
            const c = conversation(entry.conversation);
            const open = "root" in entry ? () => openConversation(entry.conversation).then(() => openThread(entry.conversation, entry.root.id)) : () => openConversation(entry.conversation);
            const shown = "root" in entry ? entry.root : "line" in entry ? entry.line : null;
            return h(
                "li",
                {},
                h(
                    "button",
                    { class: "entry", onclick: open },
                    h("small", { "data-civility": "preview" }, c ? label(c) : `# ${entry.conversation}`),
                    shown ? h("span", { class: "first", "data-civility": "preview", "data-civ-author": shown.author }, h("b", {}, person(shown.author).name), " ", shown.text) : h("span", { class: "first" }, "text" in entry ? entry.text : ""),
                    "last" in entry && entry.last ? h("span", { class: "last", "data-civility": "preview", "data-civ-author": entry.last.author }, h("b", {}, person(entry.last.author).name), " ", entry.last.text, h("time", {}, rows.ago(entry.last.at, " · "))) : null,
                ),
            );
        };
        const what = ({ threads: "thread", drafts: "draft", saved: "message" } as const)[state.view.kind];
        return h("main", { class: "main list" }, h("header", {}, back("side"), h("div", { class: "title" }, h("h2", {}, title))), state.list.length ? h("ul", { class: "entries" }, state.list.map((entry) => drawnOr(what, (words) => h("li", {}, plainLine(words)), () => item(entry)))) : h("p", { class: "empty" }, none));
    };
    const threadPane = () => {
        if (!state.thread) return null;
        const thread = state.thread;
        const c = conversation(thread.conversation);
        if (!c) return null;
        const count = state.thread.replies.length;
        const lines = h("div", { class: "lines" }, drawnOr("message", plainLine, () => drawLine(thread.root, c.id, false, true)), h("div", { class: "day", role: "separator" }, h("span", {}, `${count} ${count === 1 ? "reply" : "replies"}`)), drawLines(state.thread.replies, c.id, true));
        following(lines);
        const key = `${activeTeam().id}/${c.id}/${state.thread.root.id}`;
        return h(
            "aside",
            { class: "thread", "aria-label": "Thread", "data-key": key },
            h("header", {}, back("main"), h("div", { class: "title" }, h("h2", {}, "Thread"), h("small", { "data-civility": "preview" }, label(c))), h("button", { class: "plain close", "aria-label": "Close thread", onclick: closeThread }, icon("close"))),
            lines,
            boxFor(key, c.id, { placeholder: "Reply…", parent: state.thread.root.id, also: label(c) }),
        );
    };
    const draw = () => {
        root.removeAttribute("aria-busy");
        root.classList.toggle("with-thread", !!state.thread);
        const next = [rail(), state.team ? side() : h("aside", { class: "side" }), main(), threadPane()] as const;
        const old = [...root.children];
        if (old.length < 3) return root.replaceChildren(...next.filter(child => child !== null));
        put(old[0], next[0]);
        put(old[1], next[1]);
        put(old[2], next[2]);
        if (old[3] && next[3]) put(old[3], next[3]);
        else if (old[3]) old[3].remove();
        else if (next[3]) root.append(next[3]);
    };
    // Puts what was just built where the old one is, changing as little as there is to change: nothing where they
    // are the same; a pane that shows the same conversation keeps its box and gets a new title and new lines; a
    // list keeps how far the person scrolled it.
    const put = (old: Element, next: HTMLElement) => {
        if (old.outerHTML === next.outerHTML) return;
        const key = old.getAttribute("data-key");
        if (key && key === next.getAttribute("data-key") && old.children.length === 3 && next.children.length === 3) {
            if (old.children[0].outerHTML !== next.children[0].outerHTML) old.children[0].replaceWith(next.children[0]);
            const [lines, fresh] = [old.children[1], next.querySelector(":scope > .lines")];
            const tracker = tracking.get(lines);
            if (!fresh || !tracker) return old.replaceWith(next);
            if (lines.innerHTML !== fresh.innerHTML) {
                // Line by line: a line that reads the same stays (with the words a person has selected in it, the
                // button they tabbed to, its picture already loaded); only what changed or is new is put in.
                const [up, top] = [tracker.readingUp(), lines.scrollTop];
                const [had, now] = [[...lines.children], [...fresh.children]];
                now.forEach((line, i) => (had[i] ? had[i].outerHTML === line.outerHTML || had[i].replaceWith(line) : lines.append(line)));
                had.slice(now.length).forEach((line) => line.remove());
                if (up) lines.scrollTop = top;
                else tracker.newest();
            }
            return;
        }
        const scrolled = new Map<string, number>();
        for (const selector of [".scroll", ".entries"]) {
            const top = old.querySelector(selector)?.scrollTop;
            if (top && top > 0) scrolled.set(selector, top);
        }
        old.replaceWith(next);
        for (const [selector, top] of scrolled) {
            const element = next.querySelector(selector);
            if (element) element.scrollTop = top;
        }
    };

    // ---- what the person does ----
    // Reads again what is on screen. The person may have moved on while an answer was on its way (another team,
    // another conversation): an answer is kept only if it is still the answer to what is shown.
    const refresh = async (): Promise<void> => {
        const teams = await data.teams();
        state.teams = teams;
        const team = state.team && activeTeam().id;
        const view = state.view;
        const thread = state.thread;
        const still = () => state.team && activeTeam().id === team && state.view === view;
        // The lines first: a conversation that is drawn is seen, which is what clears its count in the lists.
        if (team && view) {
            if (view.kind === "conversation") {
                const answer = await data.lines(team, view.id, drawn());
                if (still()) state.lines = answer;
            } else {
                const answer = await data[view.kind](team);
                if (still()) state.list = answer;
            }
        }
        if (team) {
            const answer = await data.team(team);
            if (still()) state.team = answer;
        }
        // A CONVERSATION THAT IS NOT THERE (a draft kept for a channel the team has not now; a channel whose
        // maker's files could not be read this time): the one the team opens in is shown in its place (ui/ways.ts
        // `opens`). Nothing kept for it (what was typed and not sent) is touched.
        const first = still() && view && view.kind === "conversation" && !conversation(view.id) ? ways.opens(activeTeam(), "") : "";
        if (first) return leaveThread(), openConversation(first, true);
        if (team && thread) {
            const answer = await data.thread(team, thread.conversation, thread.root.id);
            // (A thread goes with its first message: once that is past the conversation's limit, its pane is closed.)
            if (still() && state.thread === thread) answer ? (state.thread = Object.assign({ conversation: thread.conversation }, answer)) : leaveThread();
        }
        draw();
    };
    // A thread's pane closed by no press of the person's (its conversation or its first message is not there any
    // more). A narrow screen draws one pane: where that was the thread's, it is the conversation's now.
    const leaveThread = () => {
        state.thread = null;
        if (root.getAttribute("data-pane") === "thread") pane("main");
    };
    // `conversation`: the one the address asks for (ui/ways.ts `place`); where the team has no such one, and
    // without it, the team opens in its first channel. Nothing else is opened on the way: what is opened is read.
    const openTeam = async (id: string, conversation?: string) => {
        state.team = await data.team(id);
        state.thread = null;
        state.view = null;
        if (!state.team) { draw(); return false; }
        const first = ways.opens(state.team, conversation);
        const asked = !!conversation && first === conversation;
        await openConversation(first, !asked);
        return asked;
    };
    const openConversation = async (id: string, quiet?: boolean) => {
        state.view = { kind: "conversation", id };
        state.thread = null;
        if (!quiet) pane("main");
        await refresh();
    };
    const openList = async (kind: ListKind) => {
        state.view = { kind };
        state.thread = null;
        pane("main");
        await refresh();
    };
    const openThread = async (where: string, rootId: string) => {
        const thread = await data.thread(activeTeam().id, where, rootId);
        // (What an answer answers is its writer's word: the first message it names may not be there.)
        if (!thread) return notice(rows.UNSHOWN.thread);
        state.thread = Object.assign({ conversation: where }, thread);
        pane("thread");
        draw();
    };
    const closeThread = () => {
        state.thread = null;
        front("main");
        draw();
    };

    // A change the data layer tells of: read again what is on screen. A
    // composer that is being typed in keeps its words (they are the draft).
    let again: Promise<void> | null = null;
    const changed = () => {
        if (again) return;
        again = Promise.resolve().then(async () => {
            again = null;
            await refresh();
            // A retained composer already has its focus, selection and
            // current edits. Only update an idle field from another device.
            if (state.view?.kind === "conversation" && state.team?.drafts) {
                const field = root.querySelector(".main textarea");
                if (field) draftSync.get(field)?.(state.team.drafts.get(state.view.id) || "");
            }
        });
    };
    data.on("changed", changed);
    data.on("teams", changed);
    // A dock presence event changes only the badge and status text. Keep the
    // active conversation, scroll position, draft, selection and thread intact.
    data.on("presence", ({ account, here }) => {
        const member = people().find((p) => p.account === account);
        if (!member || member.here === here) return;
        member.here = here;
        const direct = activeTeam().direct.find((p) => p.account === account);
        if (direct) direct.here = here;
        for (const node of document.body.querySelectorAll("[data-presence]")) {
            if (node.getAttribute("data-presence") !== account) continue;
            if (node.className === "presence")
                node.replaceWith(presenceText(node.tagName === "SMALL" ? "small" : node.tagName === "P" ? "p" : "span", member));
            else node.replaceWith(dot(member));
        }
    });
    // (Where the person has to decide something in another app first (room in their files, say), Home shows that
    // app's page over this one and the call waits: nothing for this page to draw.)
    window.addEventListener("pagehide", () => closeCall?.());
    document.addEventListener("keydown", e => {
        if (e.key !== "Escape") return;
        if (closeCall) return closeCall();
        closePopover();
        if (state.thread && !state.dialog) closeThread();
    });
    // A press whose reading was refused (a conversation that cannot be opened, say): said in words here, wherever
    // the press was, so that nothing fails silently with the old picture left on screen.
    window.addEventListener("unhandledrejection", (e) => (e.preventDefault(), notice(String((e.reason && e.reason.message) || e.reason), e.reason && e.reason.detail)));

    (async () => {
        // Where the page is: in Home with somebody signed in, or a sentence in place of the app (ui/ways.ts).
        const at = await data.start();
        if (!at.ask) {
            root.removeAttribute("aria-busy");
            return root.replaceChildren(h("p", { class: "empty", id: "cannot-start" }, ...wordsOf({ message: at.sentence, detail: at.detail })));
        }
        try {
            state.me = await data.session();
            state.teams = await data.teams();
        } catch (error) {
            root.removeAttribute("aria-busy");
            return root.replaceChildren(h("p", { class: "empty", id: "cannot-start" }, ...wordsOf(error)));
        }
        // (The page has started: from here it reads again by itself.) A narrow window made wide draws the
        // conversation beside the lists (a phone turned on its side, say): it is seen from then.
        narrow.addEventListener("change", changed);
        if (!state.teams.length) return draw(), createTeam();
        pane("side");
        // What the address asks for: a conversation's own place, ?team=<id>&open=<conversation> (a notice of the
        // app's icon leads there; ui/ways.ts `place`). (The mock's pictures use ?open=<conversation> alone.)
        const ask = ways.place(window.location.search, state.teams);
        if (!(await openTeam(ask.team, ask.open))) pane(window.matchMedia("(max-width: 700px)").matches ? "side" : "main");
    })();
    return { state, openConversation, openThread, openList, createTeam, createChannel, invitePeople, joinTeam };
}
