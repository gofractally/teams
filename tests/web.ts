// The original CommonJS suites and fake document run here as local data
// modules. The tests see only explicit project files and the fake Home broker.
import { badgeCases } from "./badge-cases";
import played from "./data/badge-played.json?raw";
import fixture from "./fixture.cjs?raw";
import page from "./page.cjs?raw";
import rows from "./rows.test.cjs?raw";
import site from "./site.test.cjs?raw";
import typed from "./typed.test.cjs?raw";
import ways from "./ways.test.cjs?raw";
import { assert, once, suite } from "./spec";
import { existsSync, join, readFileSync } from "./files";

const host = globalThis as typeof globalThis & {
    __psideTests?: unknown;
    __psideDiscover?: boolean;
    __psideFilter?: [string, string][];
};
const loader = "const module = { exports: {} };\n" + fixture + "\nexport default module.exports;";
const tools = (await import("data:text/javascript;charset=utf-8," + encodeURIComponent(loader))).default;

// Give queued promises a whole turn to finish, like Node's setImmediate.
const channel = new MessageChannel();
const queue: (() => void)[] = [];
channel.port1.onmessage = () => queue.shift()?.();
function setImmediate(run: () => void) {
    queue.push(run);
    channel.port2.postMessage(0);
}

const inputs = new Map<string, unknown>([
    ["node:assert/strict", assert], ["node:path", { join }], ["node:fs", { existsSync, readFileSync }],
    ["./fixture.cjs", tools],
]);
async function load(source: string, name?: string) {
    const module = { exports: {} };
    const test = name ? suite(name) : undefined;
    await tools.invoke(source, {
        module, __dirname: "tests", setImmediate,
        Buffer: { byteLength: (s: string) => new TextEncoder().encode(s).length },
        require(id: string) {
            if (test && id === "node:test") return test;
            if (!inputs.has(id)) throw Error("Unknown test input " + id);
            return inputs.get(id);
        },
    });
    return module.exports;
}

try {
    for (const file of ["site/js/typed.js", "site/js/ways.js", "site/js/rows.js"]) {
        inputs.set("../" + file, await load(readFileSync(file)));
    }
    inputs.set("./page.cjs", await load(page));
    for (const [name, source] of Object.entries({ site, typed, ways, rows })) await load(source, name);
    badgeCases(suite("badge"), assert, inputs.get("../site/js/ways.js") as Parameters<typeof badgeCases>[2], played);
    host.__psideTests = await once(host.__psideDiscover, host.__psideFilter);
} finally {
    channel.port1.close();
    channel.port2.close();
}
