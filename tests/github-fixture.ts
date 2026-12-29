// Only the browser walk uses this stand-in for CommonApi. It records the
// actual method and strongly typed request supplied by the production UI.
import type { Library } from "../ui/model.ts";
import type { Methods } from "../ui/teams.ts";
type Request = { [K in keyof Methods]: [K, Methods[K][0]] }[keyof Methods];
export type Mode = "grant" | "decline" | "absent" | "ready" | "invalid" | "revoked";
declare global {
    interface Window {
        calls: Request[];
        ipc: [string,string][];
        mode: Mode;
        relogin(): void;
        removed?: string;
        switched?: boolean;
    }
}
window.calls = [];
window.ipc = [];
window.mode = "grant";
export const onlyInHome = () => false;
export const quietField: Library["quietField"] = input => input;
export const account = { ready: Promise.resolve("tester") };
export const dock: Library["dock"] = {
    visible: () => true, onVisibility() {}, every() {},
    ready: Promise.resolve({supervisor:true,account:"tester"}),
    open(app, path) { window.ipc.push([app,path]); },
    peer: { async iceServers() { return {stun:[],turn:[]}; } },
};
async function call(...request: Request) {
    const [k,v] = request;
    const mode = window.mode;
    if (k === "session") return {account:window.switched ? "bob" : "tester",name:"Tester"};
    if (k === "teams") return [{id:new Uint8Array(16),name:"Sandbox"}];
    if (k === "team") {
        if (!(v.team instanceof Uint8Array) || v.team.length !== 16) throw Error("Expected a binary team ID");
        const people = ["tester","bob","carol","dan","ed"].filter(name=>name!==window.removed)
            .map(account=>({account,name:account[0].toUpperCase()+account.slice(1)}));
        return { id:v.team,name:"Sandbox",people,
            channels:[{id:"x",name:"general",about:""}],direct:people.slice(1).map(p=>p.account),unread_from:[] };
    }
    if (k === "names") return false;
    if (k === "lines" || k === "unread" || k === "drafts") return [];
    if (k === "draft") return "";
    window.calls.push(request);
    if (k === "github_status") {
        if (mode === "absent") throw Error("not installed");
        return {grant:["ready","revoked"].includes(mode) ? new Uint8Array(16).fill(0xbb) : null,pending:false,declined:false};
    }
    if (k === "github_ask") return new Uint8Array(16).fill(0xaa);
    if (k === "github_poll") return {
        grant:mode === "decline" ? null : new Uint8Array(16).fill(0xbb),pending:false,declined:mode === "decline",
    };
    if (k === "github_branches" || k === "github_commits") {
        if (mode === "revoked") throw Error("revoked");
        if (!(v.grant instanceof Uint8Array) || v.grant.length !== 16 ||
            !v.grant.every(b => b === 0xbb) || v.repo !== "acme/repo") throw Error("bad args");
        if (k === "github_branches") return [{name:"dev",sha:new Uint8Array(20).fill(0xca)},{name:"main",sha:new Uint8Array(20).fill(0x11)}];
        if (!(v.sha instanceof Uint8Array) || v.sha.length !== 20) throw Error("bad SHA");
        return Array.from({length:5},(_,i) => ({
            sha:new Uint8Array(20).fill(i === 0 ? 0xac : i),
            summary:i === 0 ? "<img src=x> summary" : "Summary " + i,
        }));
    }
    throw Error("Unexpected " + k);
}
export function clientPlugin(options: Parameters<Library["clientPlugin"]>[0]) {
    if (options.transport !== "pssz" || options.bytes !== "binary") throw Error("Expected binary PSSZ");
    return { on() {}, onSession(cb: () => void) { window.relogin = cb; }, call };
}
