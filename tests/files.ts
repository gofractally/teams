// Explicit project inputs. The test compiler resolves these before replacing
// the app manifest with its own scratch entry. Binary assets stay out of JS.
import project from "../app.toml?raw";
import lock from "../pside.lock?raw";
import profile from "../profile.json?raw";
import service from "../rust/teams/src/lib.rs?raw";
import api from "../rust/teams-client-api/src/lib.rs?raw";
import plugin from "../rust/teams-client-plugin/src/lib.rs?raw";
import cli from "../rust/teams-cli-view/src/lib.rs?raw";
import policyOverride from "../site/_csp?exists";
import serviceCrate from "../rust/teams/Cargo.toml?raw";
import pluginCrate from "../rust/teams-client-plugin/Cargo.toml?raw";
import cliCrate from "../rust/teams-cli-view/Cargo.toml?raw";
import page from "../site/index.html?raw";
import app from "../site/js/app.js?raw";
import rows from "../site/js/rows.js?raw";
import ways from "../site/js/ways.js?raw";
import typed from "../site/js/typed.js?raw";
import data from "../site/js/data.js?raw";
import kinds from "./runtime-kinds.txt?raw";
import calls from "./calls.users.json?raw";

import icon from "../appstore/img/icon.svg?exists";
import listing from "../appstore/listing.md?exists";
import terms from "../terms-of-service.md?exists";
import schema from "../site/message-schema?exists";
import logo from "../site/icon.svg?exists";
import touch from "../site/apple-touch-icon.png?exists";
import manifest from "../site/manifest.webmanifest?raw";
import postScript from "../site/civility-post.js?exists";
import postStyle from "../site/civility-post.css?exists";
import style from "../site/style.css?raw";

const text = new Map<string, string>([
    ["app.toml", project], ["pside.lock", lock], ["profile.json", profile],
    ["rust/teams/Cargo.toml", serviceCrate], ["rust/teams-client-plugin/Cargo.toml", pluginCrate],
    ["rust/teams-cli-view/Cargo.toml", cliCrate],
    ["rust/teams/src/lib.rs", service], ["rust/teams-client-plugin/src/lib.rs", plugin],
    ["rust/teams-client-api/src/lib.rs", api], ["tests/calls.users.json", calls],
    ["site/manifest.webmanifest", manifest],
    ["rust/teams-cli-view/src/lib.rs", cli], ["tests/runtime-kinds.txt", kinds],
    ["site/style.css", style], ["site/index.html", page], ["site/js/app.js", app], ["site/js/data.js", data],
    ["site/js/rows.js", rows], ["site/js/typed.js", typed], ["site/js/ways.js", ways],
]);
const exists = new Map<string, boolean>([
    ["site/civility-post.js", postScript], ["site/civility-post.css", postStyle],
    ["site/_csp", policyOverride], ["appstore/img/icon.svg", icon], ["appstore/listing.md", listing], ["terms-of-service.md", terms],
    ["site/message-schema", schema], ["site/icon.svg", logo], ["site/apple-touch-icon.png", touch],
]);

export function join(...parts: string[]) {
    const path: string[] = [];
    for (const part of parts.join("/").split("/")) {
        if (part === "..") {
            if (!path.pop()) throw Error("Path leaves the project");
        } else if (part && part !== ".") path.push(part);
    }
    return path.join("/");
}
export function readFileSync(path: string) {
    const source = text.get(path);
    if (source === undefined) throw Error("Missing test input " + path);
    return source;
}
export function existsSync(path: string) {
    return text.has(path) || exists.get(path) === true;
}
