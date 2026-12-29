import type { GitHubCall, Plugin } from "./teams.ts";
import type { Library } from "./model.ts";
// No repository data, request IDs or grants survive closing this private panel.
// The Teams client plugin chooses the permitted operations, GitHub holds access.
const isId = (value: Uint8Array | null): value is Uint8Array => value instanceof Uint8Array && value.length === 16;
const approvalPath = (id: Uint8Array) => "/?request=" + Array.from(id, n => n.toString(16).padStart(2, "0")).join("");
const isCommit = (bytes: Uint8Array) => bytes instanceof Uint8Array && bytes.length === 20;
// Render only the short revision. Never round-trip a commit through the DOM.
const shortRevision = (bytes: Uint8Array) => Array.from(bytes.subarray(0, 4), n => n.toString(16).padStart(2, "0")).join("").slice(0, 7);
const valid = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?\/(?!\.{1,2}$)[a-z0-9_.-]{1,100}$/;
const wait = () => new Promise((resolve) => setTimeout(resolve, 700));
export function privateGitHub(
    call: GitHubCall, dock: Pick<Library["dock"], "open">, plugin: Promise<Pick<Plugin,"onSession"> | null>,
    win: Window = window, doc: Document = document
) {
    const box = doc.querySelector<HTMLDialogElement>("#git-peek")!;
    const form = box.querySelector("form")!;
    const input = form.querySelector("input")!;
    const submit = form.querySelector("button")!;
    const status = box.querySelector<HTMLElement>("#git-status")!;
    const branches = box.querySelector("select")!;
    const commits = box.querySelector("ol")!;
    const hint = "Use the GitHub app in Home to approve read access for one repository. Manage access there anytime.";
    const tips: Uint8Array[] = [];
    let generation = 0;
    function clear() {
        ++generation;
        commits.replaceChildren();
        tips.length = 0;
        branches.replaceChildren();
        branches.hidden = true;
        input.disabled = submit.disabled = branches.disabled = false;
        status.textContent = hint;
    }
    function close() {
        clear();
        input.value = "";
        box.close();
    }
    plugin.then(p => p?.onSession(close));
    box.querySelector<HTMLButtonElement>("#git-close")!.onclick = close;
    box.oncancel = close;
    win.addEventListener("pagehide", close);
    input.oninput = clear;
    branches.onchange = () => void load(tips[branches.selectedIndex]);
    form.onsubmit = (e) => { e.preventDefault(); void load(); };
    async function load(tip?: Uint8Array) {
        if (submit.disabled || !box.open) return;
        if (!tip) clear();
        const repo = input.value.trim().toLowerCase();
        if (!valid.test(repo) || repo.includes("github_pat_")) {
            status.textContent = "Enter one repository as owner/name.";
            return;
        }
        const turn = ++generation;
        const active = () => turn === generation && box.open;
        const check = () => { if (!active()) throw Error(); };
        commits.replaceChildren();
        input.disabled = submit.disabled = branches.disabled = true;
        let failure = "Open or install GitHub in Home and connect your repository, then try again.";
        status.textContent = "Checking access…";
        try {
            const ask: GitHubCall = async (method, args) => {
                check();
                const value = await call(method, args);
                check();
                return value;
            };
            let access = await ask("github_status", {repo});
            if (!access.grant) {
                if (tip) {
                    failure = "Repository access changed. Choose View commits to reconnect.";
                    throw Error();
                }
                const request = await ask("github_ask", {repo});
                if (!isId(request)) throw Error();
                status.textContent = "Approve read access in GitHub, then return here.";
                dock.open("github", approvalPath(request));
                failure = "GitHub approval expired or became unavailable. Try again.";
                const deadline = Date.now() + 600000;
                do {
                    await wait();
                    if (Date.now() >= deadline) throw Error();
                    access = await ask("github_poll", {id: request});
                } while (access.pending);
                if (access.declined) {
                    failure = "Access declined. No commits were loaded.";
                    throw Error();
                }
            }
            if (access.pending || access.declined || !isId(access.grant)) throw Error();
            failure = "Cannot read this repository. Check access in GitHub and try again.";
            const reader = {repo, grant: access.grant};
            if (!tip) {
                status.textContent = "Looking up branches…";
                const rows = await ask("github_branches", reader);
                check();
                for (const row of rows) {
                    if (!isCommit(row.sha) || typeof row.name !== "string") continue;
                    tips.push(row.sha);
                    branches.add(new Option(row.name));
                }
                if (!branches.length) {
                    status.textContent = "No branches found.";
                    return;
                }
                const main = [...branches.options].find(b => b.text === "main") || [...branches.options].find(b => b.text === "master");
                if (main) main.selected = true;
                tip = tips[branches.selectedIndex];
                branches.hidden = false;
            }
            status.textContent = "Reading recent commits…";
            const rows = await ask("github_commits", {...reader, sha: tip});
            check();
            for (const row of rows.slice(0,5)) {
                if (!isCommit(row.sha) || typeof row.summary !== "string") continue;
                const item = doc.createElement("li");
                const revision = doc.createElement("code");
                revision.textContent = shortRevision(row.sha);
                const summary = doc.createElement("bdi");
                summary.textContent = Array.from(row.summary.split(/[\r\n]/, 1)[0]).slice(0,180).join("");
                item.append(revision, summary);
                commits.append(item);
            }
            status.textContent = commits.children.length ? "Recent commits · Only you" : "No commits on this branch.";
        } catch {
            if (active()) { clear(); status.textContent = failure; }
        } finally {
            if (active()) input.disabled = submit.disabled = branches.disabled = false;
        }
    }
    return () => { clear(); box.showModal(); input.focus(); };
}
