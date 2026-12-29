import type { Register, Check, Files } from "./fixture.ts";
import { FIELDS } from "../ui/ways.ts";

export function siteCases(test: Register, assert: Check, files: Files) {
    const read = (...path: string[]) => files.read(path.join("/"));

    const project = read("app.toml");
    const entry = "ui/main.ts";
    test("Teams has one identity for its service, binary interfaces, live notes and listings", () => {
        const profile = JSON.parse(read("profile.json"));
        const lock = JSON.parse(read("pside.lock"));
        assert.match(project, /^account = "teams"$/m);
        assert.match(project, /\[pages\]\s+source = "site"\s+entry = "ui\/main.ts"/);
        assert.equal(lock.format, 2);
        assert.equal(lock.profile, "pside-units");
        assert.equal(profile.name, "Teams");
        assert.equal(profile.category, "social");
        assert.ok(profile.summary && new TextEncoder().encode(profile.summary).length <= 100);
        for (const file of ["appstore/img/icon.svg", "appstore/listing.md", "terms-of-service.md", "site/message-schema", entry])
            assert.ok(files.exists(file), file);
        for (const [role, name] of [["service","teams"], ["plugin","teams-client-plugin"], ["cli","teams-cli-view"]]) {
            assert.ok(project.includes("[" + role + "]\nsource = \"rust/" + name + "\""));
            const code = read("rust", name, "src", "lib.rs");
            assert.ok(code.includes(role === "service" ? 'service(name = "teams")' : "psibase_client_plugin::export!"));
        }
        const api = read("rust","teams-client-api","src","lib.rs");
        assert.match(api, /enum TeamsWire: app = "teams", version = 3/);
        for (const kind of ["wrote","link","live"]) assert.ok(api.includes('("' + kind + '")'));
        for (const scenario of ["devices","peer"]) {
            const session = JSON.parse(read("tests", scenario+".users.json"));
            assert.equal(session.app, "teams");
            assert.equal(session.transport, "pssz");
        }
    });
    test("page policy keeps scripts local and permits audio and image checks", () => {
        assert.ok(project.includes('script-src = "\'self\' \'wasm-unsafe-eval\'"'));
        assert.ok(project.includes('frame-src = "supervisor.{{root}}"'));
        assert.ok(project.includes('media-src = "\'self\' blob: mediastream:"'));
    });
    test("the host-only page loads the typed entry and shared moderation controls", () => {
        const html = read("site", "index.html");
        assert.match(html, /<meta name="psibase-plugins" content="host-only" \/>/);
        const named = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
        for (const name of named.filter(n=>!n.startsWith("/common/")))
            assert.ok(name === "/"+entry || files.exists("site/" + name), name);
        for (const lib of ["preferences.js","veil.js","civility.css","civility.js"])
            assert.ok(named.includes("/common/"+lib),lib);
        assert.ok(named.includes("civility-post.js"));
        const main = read(entry);
        assert.ok(main.includes('new URL("/teams-client.js", location.origin)'));
        assert.ok(files.exists("site/teams-client.js"));
        assert.ok(main.indexOf("createData(") >= 0 && main.indexOf("startPage(") > main.indexOf("createData("));
    });

    test("no field of the page says a word a password manager reads as a sign-in's", () => {
        // Pinned WORDS_A_MANAGER_READS from CommonApi's quiet-field.ts.
        const words = /user|name|account|log[\s-]?in|sign[\s-]?in|e-?mail|password|passkey/i;
        for (const [which, said] of Object.entries(FIELDS)) for (const word of Object.values(said)) assert.ok(!words.test(word), `${which}: ${word}`);
        const page = read("ui", "app.ts");
        const fields = [...page.matchAll(/fieldOf\("([^"]*)", "[^"]*", \{([^}]*)\}/g)];
        assert.ok(fields.length >= 3);
        for (const [, name, attrs] of fields) {
            assert.ok(!words.test(name), `a field named ${name}`);
            const example = (attrs.match(/placeholder: "([^"]*)"/) || [])[1];
            if (example !== undefined) assert.ok(!words.test(example) && !/example|:/i.test(example), `a placeholder that is not an example: ${example}`);
        }
        // A teammate's account is typed into the library's quiet field, and into no other.
        assert.equal((page.match(/data\.field\(/g) || []).length, 1);
        assert.ok(!/placeholder: "[^"]*alice/.test(page));
    });
}
