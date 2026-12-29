// Run with node tests/github.mts and playwright-core.
// Uses installed Chromium or Chrome. Set CHROME_PATH for a different executable.
// Every page request is intercepted. No GitHub account or network connection is used.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { join } from "node:path";
import process from "node:process";
import type { Mode } from "./github-fixture.ts";
import { buildPreview } from "./build-preview.mts";
const require = createRequire(join(process.env.PLAYWRIGHT ?? process.cwd(), "package.json"));
const { chromium }: typeof import("playwright-core") = require("playwright-core");
const local = mkdtempSync(join(tmpdir(), "teams-github-"));
process.on("exit", () => rmSync(local,{recursive:true,force:true}));
buildPreview(local, "github");
const origin = "https://teams.test";
const executable = process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} :
  existsSync(chromium.executablePath()) ? {} : {channel:'chrome'};
const browser=await chromium.launch({...executable,args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
const errors: string[]=[];
try{
const p=await browser.newPage({serviceWorkers:'block',viewport:{width:1060,height:740}})
p.setDefaultTimeout(10000)
p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
await p.route('**/*', async r=>{
 const {pathname,origin:host}=new URL(r.request().url())
 if(host!==origin) {errors.push(host);return r.abort()}
 const path=pathname==='/'?'index.html':pathname.slice(1);
 assert.match(path,/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\.[a-zA-Z0-9]+$/);
 await r.fulfill({path:join(local,path)})
})
await p.goto(origin)
const calls=()=>p.evaluate(()=>window.calls.map(([k])=>k))
const status=(text:string)=>p.locator('#git-status').filter({hasText:text}).waitFor()
const submit=async(mode:Mode,value='Acme/Repo')=>{
 await p.evaluate(m=>{window.mode=m;window.calls.length=0;window.ipc.length=0},mode)
 await p.fill('#git-repo',value)
 await p.click('#git-peek form button')
}
const open=()=>p.getByRole('button',{name:'GitHub commits'}).click()
await open()
assert.deepEqual(await calls(),[])
await submit('invalid','*')
await status('Enter one')
assert.deepEqual(await calls(),[])
await submit('absent')
await status('Open or install')
assert.deepEqual(await calls(),['github_status'])
await submit('decline')
await status('declined')
assert.deepEqual(await calls(),['github_status','github_ask','github_poll'])
assert.deepEqual(await p.evaluate(()=>window.ipc),[['github','/?request='+'a'.repeat(32)]])
await submit('grant')
await status('Recent commits')
assert.deepEqual(await calls(),['github_status','github_ask','github_poll','github_branches','github_commits'])
assert.equal(await p.locator('#git-peek li').count(),5)
assert.equal(await p.locator('#git-peek li img').count(),0)
assert.equal(await p.locator('#git-peek li code').first().textContent(),'acacaca')
assert.equal(await p.locator('#git-peek li bdi').first().textContent(),'<img src=x> summary')
assert.equal(await p.locator('#git-peek select').inputValue(),'main')
if (process.env.TEAMS_SCREENSHOT) await p.screenshot({path:process.env.TEAMS_SCREENSHOT})
await p.evaluate(()=>{window.mode='ready';window.calls.length=0})
await p.selectOption('#git-peek select','dev')
await status('Recent commits')
assert.deepEqual(await calls(),['github_status','github_commits'])
assert.deepEqual(await p.evaluate(()=>{ const last=window.calls.at(-1); if(last?.[0]!=="github_commits") throw Error("Expected commits"); return Array.from(last[1].sha) }),Array(20).fill(0xca))
await submit('revoked')
await status('Cannot read')
assert.equal(await p.locator('#git-peek li').count(),0)
await submit('ready')
await status('Recent commits')
await p.evaluate(()=>window.relogin())
assert(!(await p.locator('#git-peek').isVisible()))
assert.equal(await p.locator('#git-peek li').count(),0)
assert.equal(await p.inputValue('#git-repo'),'')
await open()
await submit('grant')
await status('Approve read access')
await p.click('#git-close')
await p.waitForTimeout(900)
assert.deepEqual(await calls(),['github_status','github_ask'])
assert(!await p.evaluate(()=>Object.keys(localStorage).some(k=>/git/i.test(k))))
assert.deepEqual(errors,[])
console.log('PASS signed-in Teams UI, explicit consent, malformed repo, provider absent, declined, approved, safe text, 5 commits, branch change, revocation, session reset, cancelled polling. Stub plugin and dock only.')
}finally{await browser.close()}
