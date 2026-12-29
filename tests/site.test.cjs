// What the package and its pages say of themselves, held together: the store's listing, the site's policy, the
// document, and the words of the fields that take somebody's account.
//   node --test tests/site.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const at = (...path) => join(__dirname, "..", ...path);
const read = (...path) => readFileSync(at(...path), "utf8");

test("the standalone listing and project agree on the app, site and components", () => {
    // Inspect the project's own declaration. The SDK generates psibase.json later.
    const project = read("app.toml");
    const lock = JSON.parse(read("pside.lock"));
    const profile = JSON.parse(read("profile.json"));
    assert.equal(lock.format, 2);
    assert.equal(lock.profile, "pside-units");
    assert.match(lock.handle, /^b[a-z2-7]{58}$/);
    assert.match(project, /^account = "teams"$/m);
    assert.match(project, /^\[pages\]\s+source = "site"$/m);
    assert.equal(profile.name, "Teams");
    assert.equal(profile.category, "social");
    assert.ok(profile.summary && Buffer.byteLength(profile.summary) <= 100);
    assert.ok(profile.name && Buffer.byteLength(profile.name) <= 40);
    for (const file of ["appstore/img/icon.svg", "appstore/listing.md", "terms-of-service.md", "site/message-schema", "site/index.html"])
        assert.ok(existsSync(at(file)), file);
    for (const [role, name] of [["service", "teams"], ["plugin", "teams-client-plugin"], ["cli", "teams-cli-view"]]) {
        const root = "rust/" + name;
        assert.equal(project.split("[" + role + "]").length, 2);
        assert.ok(project.includes("[" + role + "]\nsource = \"" + root + "\""));
        assert.ok(read(root, "Cargo.toml").includes('name = "' + name + '"'));
        const code = read(root, "src", "lib.rs");
        if (role === "service") {
            assert.ok(code.includes('service(name = "' + name + '")'));
            assert.ok(code.includes("serve_site"));
        } else assert.ok(code.includes("psibase_client_plugin::export!"));
    }
});

test("the installed app, live notes, events and call handoff share the Teams identity", () => {
    const manifest = JSON.parse(read("site", "manifest.webmanifest"));
    const calls = JSON.parse(read("tests", "calls.users.json"));
    const api = read("rust", "teams-client-api", "src", "lib.rs");
    assert.equal(manifest.name, "Teams");
    assert.equal(manifest.short_name, "Teams");
    assert.match(read("site", "index.html"), /<title>Teams<\/title>/);
    assert.match(api, /enum TeamsWire:\s*app\s*=\s*"teams"/);
    assert.match(api, /pub trait Api\s*=\s*"teams"/);
    assert.match(api, /pub trait Api\s*=\s*"teams\.events"/);
    assert.equal(calls.app, "teams");
    assert.equal(calls.frame.schema, "site/message-schema");
});

test("only the site policy overrides live in the project and pages frame nothing", () => {
    const project = read("app.toml");
    const policy = project.split("[pages.policy]")[1].split("\n[")[0].trim();
    assert.deepEqual(policy.split("\n").sort(), [
        'connect-src = "\'self\' blob: data:"',
        'frame-src = "\'none\'"',
        'img-src = "\'self\' data: blob:"',
        'manifest-src = "\'self\'"',
        'script-src = "\'self\' \'wasm-unsafe-eval\'"',
        'style-src = "\'self\'"',
        'worker-src = "\'self\'"',
    ]);
    // Embedding stays subject to the SDK defaults. Only a deliberate opt-out should override them.
    assert.doesNotMatch(policy, /^frame-ancestors\s*=/m);
    assert.equal(existsSync(at("site", "_csp")), false);
});

test("the startup notice stays visible across all columns even when the mobile pane switcher hides other children", () => {
    const css = read("site", "style.css");
    const app = read("site", "js", "app.js");
    assert.match(app, /root\.replaceChildren\(h\("p", \{ class: "empty", id: "cannot-start" \}/);
    // Two IDs outrank the mobile #app > * rule. A normal first grid cell is only 64px wide.
    const notice = /#app\s*>\s*#cannot-start\s*\{([^}]*)\}/.exec(css);
    assert.ok(notice, "Give the startup notice its own visible grid area");
    assert.match(notice[1], /display:\s*block\b/);
    assert.match(notice[1], /grid-column:\s*1\s*\/\s*-1\b/);
});

test("the document says host-only, and every file it names is in the site", () => {
    const html = read("site", "index.html");
    assert.match(html, /<meta name="psibase-plugins" content="host-only" \/>/);
    const named = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
    const own = named.filter((name) => !name.startsWith("/common/"));
    assert.deepEqual(named.filter((name) => name.startsWith("/common/")).sort(), ["/common/civility.css", "/common/civility.js", "/common/common-lib.js", "/common/preferences.js", "/common/veil.js"]);
    for (const name of own) assert.ok(existsSync(at("site", name)), name);
    // The order the page needs: the decisions, then the layer that acts on them, then the page.
    const scripts = [...html.matchAll(/<script[^>]* src="(js\/[^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(scripts, ["js/typed.js", "js/ways.js", "js/rows.js", "js/data.js", "js/app.js"]);
});

test("no field of the page says a word a password manager reads as a sign-in's", () => {
    // Pinned WORDS_A_MANAGER_READS from CommonApi's quiet-field.ts.
    const words = /user|name|account|log[\s-]?in|sign[\s-]?in|e-?mail|password|passkey/i;
    const { FIELDS } = require("../site/js/ways.js");
    for (const [which, said] of Object.entries(FIELDS)) for (const word of Object.values(said)) assert.ok(!words.test(word), `${which}: ${word}`);
    const page = read("site", "js", "app.js");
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
