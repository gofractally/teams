// Run with node tests/github.mjs and Playwright or playwright-core.
// Uses installed Chromium or Chrome. Set CHROME_PATH for a different executable.
// Every page request is intercepted. No GitHub account or network connection is used.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
const {chromium} = await import('playwright-core').catch(() => import('playwright'));
const file = path => readFile(new URL(path, import.meta.url));
const fake = await file('./github-fixture.js');
const origin = 'https://teamlab.test';
const site = path => {
  assert.match(path,/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\.[a-zA-Z0-9]+$/);
  return file('../site/'+path);
};
const executable = process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} :
  existsSync(chromium.executablePath()) ? {} : {channel:'chrome'};
const browser=await chromium.launch({...executable,args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
const errors=[];
try{
const p=await browser.newPage({serviceWorkers:'block',viewport:{width:1060,height:740}})
p.setDefaultTimeout(10000)
p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
await p.route('**/*', async r=>{
 const {pathname,origin:host}=new URL(r.request().url())
 if(host!==origin) {errors.push(host);return r.abort()}
 const path=pathname==='/'?'index.html':pathname.slice(1);
 const body=path==='common/common-lib.js'?fake:path==='common/preferences.js'?'':await site(path);
 const contentType=path.endsWith('html')?'text/html; charset=utf-8':path.endsWith('.js')?'text/javascript; charset=utf-8':path.endsWith('.css')?'text/css':'image/svg+xml'
 await r.fulfill({contentType,body})
})
await p.goto(origin)
const calls=()=>p.evaluate(()=>calls.map(([k,v])=>k))
const status=text=>p.locator('#git-status').filter({hasText:text}).waitFor()
const submit=async(mode,value='Acme/Repo')=>{
 await p.evaluate(m=>{window.mode=m;calls.length=0;ipc.length=0},mode)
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
assert.deepEqual(await p.evaluate(()=>ipc),[['github','/?request='+'a'.repeat(32)]])
await submit('grant')
await status('Recent commits')
assert.deepEqual(await calls(),['github_status','github_ask','github_poll','github_read','github_read'])
assert.equal(await p.locator('#git-peek li').count(),5)
assert.equal(await p.locator('#git-peek li img').count(),0)
assert.equal(await p.locator('#git-peek li bdi').first().textContent(),'<img src=x> summary')
assert.equal(await p.locator('#git-peek select').inputValue(),'1'.repeat(40))
if (process.env.TEAMS_SCREENSHOT) await p.screenshot({path:process.env.TEAMS_SCREENSHOT})
await p.evaluate(()=>{window.mode='ready';calls.length=0})
await p.selectOption('#git-peek select','2'.repeat(40))
await status('Recent commits')
assert.deepEqual(await calls(),['github_status','github_read'])
assert.equal(await p.evaluate(()=>calls.at(-1)[1].sha),'2'.repeat(40))
await submit('revoked')
await status('Cannot read')
assert.equal(await p.locator('#git-peek li').count(),0)
await submit('ready')
await status('Recent commits')
await p.evaluate(()=>window.relogin())
assert(await p.locator('#git-peek').isHidden())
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
