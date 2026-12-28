// Standalone UI check. Intercept every request and use an in-memory Teams
// plugin and Home dock. This test never opens Chat or a media device.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
const { chromium } = await import("playwright-core").catch(() => import("playwright"));
const browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : existsSync(chromium.executablePath()) ? {} : { channel: "chrome" }),
    args: ["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"],
});
const fake = `
    window.opened = [];
    const watchers = [];
    window.switchAccount = () => watchers.forEach(receive => receive());
    export const onlyInHome = () => false, quietField = () => {}, account = {ready: Promise.resolve()};
    export const dock = {
        ready: Promise.resolve({supervisor:true,account:"alice"}),
        open(...args){opened.push(args)},
        peer:{onMessage(){},present:async()=>{},isPresent:async()=>false},every(){}
    };
    const people = ["alice","bob","carol","dan","ed"].map((account,i)=>({account,name:["Alice","Bob","Carol","Dan","Ed"][i]}));
    export const clientPlugin = () => ({on(){},onSession(cb){watchers.push(cb)},async call(method){
        if(method==="session")return people[0];
        if(method==="teams")return [{id:"t1",name:"Design"}];
        if(method==="team")return {id:"t1",name:"Design",people,
            channels:[{id:"x",name:"general",about:"Design and engineering"}],
            direct:people.slice(1).map(p=>p.account)};
        if(method==="names")return false;
        if(method==="lines")return [];
        throw Error("Unexpected call "+method);
    }});
`;
const origin = "https://teamlab.example.test";
const failures = [];
try {
    const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: 1060, height: 740 } });
    page.setDefaultTimeout(4000);
    page.on("pageerror", (e) => failures.push(e.message));
    await page.route("**/*", async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) {
            failures.push("Unexpected request " + url.origin);
            return route.abort();
        }
        const path = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
        const body = path === "common/common-lib.js" ? fake : path.startsWith("common/") ? "" :
            await readFile(new URL("../site/" + path, import.meta.url));
        const contentType = path.endsWith(".html") ? "text/html" : path.endsWith(".css") ? "text/css" :
            path.endsWith(".js") ? "text/javascript" : "image/svg+xml";
        await route.fulfill({ contentType, body });
    });
    await page.goto(origin);
    const button = (name) => page.getByRole("button", { name, exact: true });
    const choose = (name) => page.locator('[data-call-peer="' + name + '"]').click();
    const opened = () => page.evaluate(() => window.opened);
    await button("Video call").click();
    assert(await button("Open Chat").isDisabled());
    for (const name of ["bob", "carol", "dan"]) await choose(name);
    assert(await page.locator('[data-call-peer="ed"]').isDisabled());
    await choose("dan");
    if (process.env.TEAMS_CALL_SCREENSHOT) await page.screenshot({ path: process.env.TEAMS_CALL_SCREENSHOT });
    assert.deepEqual(await opened(), []);
    await button("Open Chat").click();
    assert.deepEqual(await opened(), [["chat", "/new?call=video&peer=bob&peer=carol&as=alice"]]);
    await page.locator('[data-conversation="@bob"]').click();
    await page.setViewportSize({ width: 320, height: 600 });
    await button("Voice call").click();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    if (process.env.TEAMS_CALL_MOBILE) await page.screenshot({ path: process.env.TEAMS_CALL_MOBILE });
    assert.equal(await page.locator(".call-person").count(), 1);
    await page.keyboard.press("Escape");
    assert(await page.locator(".call-picker").isHidden());
    await button("Video call").click();
    await page.evaluate(() => window.switchAccount());
    assert(await page.locator(".call-picker").isHidden());
    assert.equal((await opened()).length, 1);
    await button("Voice call").click();
    await button("Open Chat").click();
    assert.deepEqual((await opened())[1], ["chat", "/new/bob?call=voice&as=alice"]);
    assert.deepEqual(failures, []);
    console.log("PASS Teams voice and video handoff to a simulated dock, desktop and mobile");
} finally {
    await browser.close();
}
