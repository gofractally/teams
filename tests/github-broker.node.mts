// Test compiled plugins over the real Supervisor broker. No GitHub credential,
// network, development chain or deployment is needed.
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { argv } from "node:process";
import { clearTimeout, setTimeout } from "node:timers";
import { pathToFileURL } from "node:url";
import type { GitHub } from "../ui/teams.ts";

// The owner approval UI and Teams are separate page channels. Bind each
// method name to its own arguments and result before crossing the broker.
type Apps = {
    teams: GitHub;
    github: {
        decide: [{ id: string, allow: boolean }, void];
        repository_access: GitHub["github_status"];
        repository_branches: [GitHub["github_branches"][0] & { job: Uint8Array }, GitHub["github_branches"][1]];
        recent_commits: [GitHub["github_commits"][0] & { job: Uint8Array }, GitHub["github_commits"][1]];
    };
};
type App = keyof Apps;
type Input<F> = F extends [infer A, infer _R] ? A : never;
type Output<F> = F extends [infer _A, infer R] ? R : never;
interface ResultCodec<T> {
    resultToPsszChecked(value: T): Uint8Array;
    resultFromPssz(bytes: Uint8Array, options?: { rejectUnknown: true }): T;
}
interface Api<A extends App> {
    method<K extends keyof Apps[A]>(name: K): ResultCodec<Output<Apps[A][K]>> & {
        args: { encodeChecked(value: Input<Apps[A][K]>): Uint8Array };
    };
}
interface SchemaModule {
    PsszSchema: {
        decode(bytes: Uint8Array): { interface<A extends App>(app: A): Api<A> };
    };
}

type Message =
    | { kind: "state" | "event" }
    | { kind: "reply", id: number, ok: false, message: string }
    | { kind: "reply", id: number, ok: true, json: string, packed?: Uint8Array };
interface Page {
    app: App;
    shell: "home";
    page: true;
    packed: true;
    send(reply: Message): void;
}
interface Host {
    attach(page: Page): void;
    detach(page: Page): void;
    schema(page: Page, id: number): void;
    call(page: Page, id: number, method: string, input: Uint8Array): void;
    close?(): void;
}
type Backend = (app: string, table: string) => { get(key: Uint8Array): Promise<Uint8Array | null> };
interface MemoryStores {
    memoryBackend(): Backend;
    createTableStore(user: string, backend: Backend): {
        get(app: string, table: string, key: Uint8Array): Promise<Uint8Array | null>;
    };
    memorySubscribed(): { get(app: string): Promise<boolean> };
    memoryOutside(): { has(chain: string, user: string, app: string, via: string, host: string): Promise<boolean> };
}

const [sdk, teams, github] = argv.slice(2);
assert(sdk && teams && github, "Pass directories for the SDK and both builds.");
const modulePath = (name: string) => pathToFileURL(resolve(sdk, "sdk", name)).href;
const { PsszSchema }: SchemaModule = await import(modulePath("pql/pssz.js"));
const runtime: MemoryStores & {
    ClientHost: new(options: ReturnType<typeof hostOptions>) => Host;
} = await import(modulePath("live-host.mjs"));

const plugins = new Map<string, WebAssembly.Module>();
for (const [app, dir] of [["teams", teams], ["github", github]])
    plugins.set(app, await WebAssembly.compile(await readFile(resolve(dir, "client/client-plugin.wasm"))));
const broker = await WebAssembly.compile(await readFile(resolve(sdk, "sdk/supervisor.wasm")));
const offline = async (): Promise<never> => { throw Error("Offline"); };
function hostOptions(stores: MemoryStores) {
    const user = "alice";
    return {
        user, session: 1, chain: "0".repeat(64), now: Date.now,
        setTimeout: (run: () => void, ms: number) => setTimeout(run, ms).unref(), clearTimeout, log: console.log,
        broker: async () => broker, loadPlugin: async (name: string) => plugins.get(name),
        pluginAgain: async () => ({file: "same", block: 0}), token: () => undefined,
        tables: stores.createTableStore(user, stores.memoryBackend()), subscribed: stores.memorySubscribed(),
        outsideStore: stores.memoryOutside(), outside: offline, query: offline, read: offline,
        stamped: offline, submit: offline, headStamp: async () => 0,
        localEvents: async () => [], localVerifiers: async () => [],
    };
}
const host = new runtime.ClientHost(hostOptions(runtime));
assert.equal(typeof host.schema, "function", "Use a PsiDE runtime SDK with binary PSSZ page calls.");
const pages = new Set<Page>();
const calls = new Map<number, { resolve(bytes: Uint8Array): void, reject(error: Error): void }>();
let sequence = 0;
async function attach<A extends App>(app: A) {
    const page: Page = {
        app, shell: "home", page: true, packed: true,
        send(reply) {
            if (reply.kind !== "reply") return;
            const waiter = calls.get(reply.id);
            if (!waiter) return;
            calls.delete(reply.id);
            if (!reply.ok) waiter.reject(Error(reply.message));
            else if (!(reply.packed instanceof Uint8Array) || reply.json)
                waiter.reject(Error("Expected binary reply"));
            else waiter.resolve(reply.packed);
        }
    };
    pages.add(page);
    host.attach(page);
    const ask = (send: (id: number) => void) => new Promise<Uint8Array>((resolve, reject) => {
        calls.set(++sequence, {resolve, reject});
        send(sequence);
    });
    const bytes = await ask(n => host.schema(page, n));
    const api = PsszSchema.decode(bytes).interface(app);
    async function call<K extends keyof Apps[A] & string>(name: K, args: Input<Apps[A][K]>) {
        const method = api.method(name);
        const input = method.args.encodeChecked(args);
        const result = await ask(n => host.call(page, n, name, input));
        return method.resultFromPssz(result, {rejectUnknown: true});
    }
    return {call, api};
}
function projection<T>(provider: ResultCodec<T>, page: ResultCodec<T>, expected: T) {
    const encoded = provider.resultToPsszChecked(expected);
    assert.deepEqual(page.resultFromPssz(encoded, {rejectUnknown: true}), expected);
}
try {
    const { call, api } = await attach("teams");
    const provider = await attach("github");
    const repo = "acme/repo";
    const grant = new Uint8Array(16).fill(0xaa);
    const sha = new Uint8Array(20).fill(0xbb);
    // Success projections can be verified against both compiled schemas
    // offline. Actual approval remains impossible without a reviewed grant.
    projection(provider.api.method("repository_access"), api.method("github_status"), {grant, pending: false, declined: false});
    projection(provider.api.method("repository_branches"), api.method("github_branches"), [{name: "main", sha}]);
    projection(provider.api.method("recent_commits"), api.method("github_commits"), [{sha, summary: "A commit"}]);
    const missing = {grant: null, pending: false, declined: false};
    assert.deepEqual(await call("github_status", {repo}), missing);
    const id = await call("github_ask", {repo});
    assert(id instanceof Uint8Array && id.length === 16);
    assert.deepEqual(await call("github_poll", {id}), {...missing, pending: true});
    // The existing owner approval page gets its ID from the URL.
    const route = Buffer.from(id).toString("hex");
    await assert.rejects(provider.call("decide", {id: route, allow: true}));
    await provider.call("decide", {id: route, allow: false});
    assert.deepEqual(await call("github_poll", {id}), {...missing, declined: true});
    await assert.rejects(call("github_poll", {id}));
    await assert.rejects(call("github_status", {repo: "*"}));
    await assert.rejects(call("github_ask", {repo: "*"}));
    await assert.rejects(call("github_branches", {repo, grant}));
    await assert.rejects(call("github_commits", {repo, grant, sha}));
    await assert.rejects(call("github_poll", {id: id.subarray(1)}));
    await assert.rejects(call("github_commits", {repo, grant, sha: sha.subarray(1)}));
    await assert.rejects(provider.call("repository_access", {repo}));
    console.log("Passed packed Teams and GitHub calls, typed previews and authorization failures.");
} finally {
    for (const page of pages.values()) host.detach(page);
    host.close?.();
}
