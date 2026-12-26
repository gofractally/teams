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
    const app = JSON.parse(read("psibase.json"));
    const project = JSON.parse(read("pside.json"));
    const profile = JSON.parse(read("profile.json"));
    assert.equal(project.format, "units-v1");
    assert.equal(project.name, profile.name);
    assert.equal(profile.category, "social");
    assert.ok(profile.summary && Buffer.byteLength(profile.summary) <= 100);
    assert.ok(profile.name && Buffer.byteLength(profile.name) <= 40);
    for (const file of ["appstore/img/icon.svg", "appstore/listing.md", "terms-of-service.md", "site/message-schema", project.entry])
        assert.ok(existsSync(at(file)), file);
    for (const role of ["service", "plugin", "cli"]) {
        const matches = project.units.filter(u => u.role === role);
        assert.equal(matches.length, 1);
        const unit = matches[0];
        const code = read(unit.root, "src", "lib.rs");
        if (role === "service") {
            assert.equal(unit.name, app.account);
            assert.ok(code.includes('service(name = "' + app.account + '")'));
            assert.ok(code.includes("serve_site"));
        } else assert.ok(code.includes("psibase_client_plugin::export!"));
    }
});

test("the site's policy: Home may frame the pages, and the pages frame nothing", () => {
    assert.equal(JSON.parse(read("psibase.json")).site["content-policy"].trim(), read("site", "_csp").trim());
    const policy = Object.fromEntries(
        read("site", "_csp")
            .trim()
            .split(";")
            .filter(Boolean)
            .map((part) => [part.split(" ")[0], part.split(" ").slice(1)]),
    );
    assert.deepEqual(policy["frame-src"], ["'none'"]);
    assert.deepEqual(policy["frame-ancestors"], ["'self'", "home.{{root}}"]);
    assert.deepEqual(policy["script-src"], ["'self'"]);
});

test("the document says host-only, and every file it names is in the site", () => {
    const html = read("site", "index.html");
    assert.match(html, /<meta name="psibase-plugins" content="host-only" \/>/);
    const named = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
    const own = named.filter((name) => !name.startsWith("/common/"));
    assert.deepEqual(named.filter((name) => name.startsWith("/common/")).sort(), ["/common/common-lib.js", "/common/preferences.js"]);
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
