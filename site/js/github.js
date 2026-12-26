// No repository data, request IDs or grants survive closing this private panel.
// The Teams client plugin chooses the permitted operations, GitHub holds access.
const id = /^[a-f0-9]{32}$/;
const sha = /^[a-f0-9]{40}$/;
const valid = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?\/(?!\.{1,2}$)[a-z0-9_.-]{1,100}$/;
const wait = () => new Promise((resolve) => setTimeout(resolve, 700));
export function privateGitHub(call, dock, plugin) {
    const box = document.querySelector("#git-peek");
    const form = box.querySelector("form");
    const input = form.querySelector("input");
    const submit = form.querySelector("button");
    const status = box.querySelector("#git-status");
    const branches = box.querySelector("select");
    const commits = box.querySelector("ol");
    const hint = "Use the GitHub app in Home to approve read access for one repository. Manage access there anytime.";
    let generation = 0;
    function clear() {
        ++generation;
        commits.replaceChildren();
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
    box.querySelector("#git-close").onclick = close;
    box.oncancel = close;
    window.addEventListener("pagehide", close);
    input.oninput = clear;
    branches.onchange = () => void load(branches.value);
    form.onsubmit = (e) => { e.preventDefault(); void load(""); };
    async function load(tip) {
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
            const ask = async (method, args) => {
                check();
                const value = await call(method, args);
                check();
                return value;
            };
            let access = JSON.parse(await ask("github_status", {repo}));
            if (!access.ready) {
                if (tip) {
                    failure = "Repository access changed. Choose View commits to reconnect.";
                    throw Error();
                }
                const request = await ask("github_ask", {repo});
                if (!id.test(request)) throw Error();
                status.textContent = "Approve read access in GitHub, then return here.";
                dock.open("github", "/?request=" + request);
                failure = "GitHub approval expired or became unavailable. Try again.";
                const deadline = Date.now() + 600000;
                do {
                    await wait();
                    if (Date.now() >= deadline) throw Error();
                    access = JSON.parse(await ask("github_poll", {id: request}));
                } while (access.pending);
                if (access.state === "declined") {
                    failure = "Access declined. No commits were loaded.";
                    throw Error();
                }
            }
            if (access.ready !== true || !id.test(access.grant)) throw Error();
            failure = "Cannot read this repository. Check access in GitHub and try again.";
            const read = async (revision) => {
                const reply = JSON.parse(await ask("github_read", {repo, grant: access.grant, sha:revision}));
                if (reply.status !== 200) throw Error();
                const rows = JSON.parse(reply.body);
                if (!Array.isArray(rows)) throw Error();
                return rows;
            };
            if (!tip) {
                status.textContent = "Looking up branches…";
                const rows = await read("");
                check();
                for (const row of rows) {
                    if (!sha.test(row.commit?.sha) || typeof row.name !== "string") continue;
                    branches.add(new Option(row.name, row.commit.sha));
                }
                if (!branches.length) {
                    status.textContent = "No branches found.";
                    return;
                }
                const main = [...branches.options].find(b => b.text === "main") || [...branches.options].find(b => b.text === "master");
                if (main) main.selected = true;
                tip = branches.value;
                branches.hidden = false;
            }
            status.textContent = "Reading recent commits…";
            const rows = await read(tip);
            check();
            for (const row of rows.slice(0,5)) {
                if (!sha.test(row.sha) || typeof row.commit?.message !== "string") continue;
                const item = document.createElement("li");
                const revision = document.createElement("code");
                revision.textContent = row.sha.slice(0,7);
                const summary = document.createElement("bdi");
                summary.textContent = row.commit.message.split(/[\r\n]/, 1)[0].slice(0,180);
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
