// Explicit project inputs. The test compiler resolves these before replacing
// the app manifest with its own scratch entry. Binary assets stay out of JS.
import project from "../app.toml?raw";
import packageInfo from "../pside.lock?raw";
import profile from "../profile.json?raw";
import service from "../rust/teams/src/lib.rs?raw";
import plugin from "../rust/teams-client-plugin/src/lib.rs?raw";
import cli from "../rust/teams-cli-view/src/lib.rs?raw";
import api from "../rust/teams-client-api/src/lib.rs?raw";
import peer from "./peer.users.json?raw";
import devices from "./devices.users.json?raw";
import post from "../site/civility-post.js?exists";
import page from "../site/index.html?raw";
import app from "../ui/app.ts?raw";
import main from "../ui/main.ts?raw";
import rows from "../ui/rows.ts?raw";
import ways from "../ui/ways.ts?raw";
import typed from "../ui/typed.ts?raw";
import data from "../ui/data.ts?raw";
import kinds from "./runtime-kinds.txt?raw";

import icon from "../appstore/img/icon.svg?exists";
import listing from "../appstore/listing.md?exists";
import terms from "../terms-of-service.md?exists";
import schema from "../site/message-schema?exists";
import logo from "../site/icon.svg?exists";
import touch from "../site/apple-touch-icon.png?exists";
import manifest from "../site/manifest.webmanifest?exists";
import runtime from "../site/teams-client.js?exists";
import review from "../site/civility-post.css?exists";
import style from "../site/style.css?exists";

const text = new Map<string, string>([
    ["app.toml", project], ["pside.lock", packageInfo], ["profile.json", profile],
    ["rust/teams/src/lib.rs", service], ["rust/teams-client-plugin/src/lib.rs", plugin],
    ["rust/teams-cli-view/src/lib.rs", cli], ["tests/runtime-kinds.txt", kinds],
    ["rust/teams-client-api/src/lib.rs", api], ["tests/peer.users.json",peer], ["tests/devices.users.json",devices], ["site/index.html", page], ["ui/app.ts", app], ["ui/data.ts", data],
    ["ui/main.ts", main], ["ui/rows.ts", rows], ["ui/typed.ts", typed], ["ui/ways.ts", ways],
]);
const exists = new Map<string, boolean>([
    ["appstore/img/icon.svg", icon], ["appstore/listing.md", listing], ["terms-of-service.md", terms],
    ["site/message-schema", schema], ["site/icon.svg", logo], ["site/apple-touch-icon.png", touch],
    ["site/civility-post.js",post], ["site/manifest.webmanifest", manifest], ["site/teams-client.js",runtime], ["site/style.css", style], ["site/civility-post.css",review],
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
