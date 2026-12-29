// Review Chat call routing alongside the in-Teams live controls. The dock
// is simulated and no camera, microphone, or external service is requested.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { join } from "node:path";
import process from "node:process";
import { buildPreview } from "./build-preview.mts";
import type {} from "./github-fixture.ts";

const require = createRequire(join(process.env.PLAYWRIGHT ?? process.cwd(), "package.json"));
const { chromium, webkit }: typeof import("playwright-core") = require("playwright-core");
const engine = process.env.ENGINE === "webkit" ? webkit : chromium;
const browser = await engine.launch();
const local = mkdtempSync(join(tmpdir(),"teams-calls-"));
const origin = "https://teams.test";
const failures: string[] = [];
try {
    buildPreview(local, "github");
    const page = await browser.newPage({serviceWorkers:"block",viewport:{width:1060,height:740}});
    page.setDefaultTimeout(4000);
    page.on("pageerror", error => failures.push(error.message));
    await page.route("**/*", async route => {
        const url = new URL(route.request().url());
        const path = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
        if (url.origin !== origin || !/^(?:[\w-]+\/)*[\w-]+\.[\w-]+$/.test(path)) {
            failures.push("Unexpected request " + url.origin);
            return route.abort();
        }
        await route.fulfill({path:join(local, path)});
    });
    await page.goto(origin + "/?appearance=light");
    const button = (name: string) => page.getByRole("button", { name, exact:true });
    const choose = (name: string) => page.locator('[data-call-peer="' + name + '"]').click();
    const opened = () => page.evaluate(() => window.ipc);
    await button("Video call").click();
    assert(await button("Open Chat").isDisabled());
    for (const name of ["bob","carol","dan"]) await choose(name);
    assert(await page.locator('[data-call-peer="ed"]').isDisabled());
    await choose("dan");
    assert.deepEqual(await opened(), []);
    await button("Open Chat").click();
    await page.locator(".call-picker").waitFor({state:"detached"});
    assert.deepEqual(await opened(), [["chat","/new?call=video&peer=bob&peer=carol&as=tester"]]);
    await page.locator('[data-conversation="@bob"]').click();
    await page.setViewportSize({width:320,height:600});
    await button("Voice call").click();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    assert.equal(await page.locator(".call-person").count(), 1);
    await page.keyboard.press("Escape");
    assert(!(await page.locator(".call-picker").isVisible()));
    assert(await button("Go live").isVisible());
    assert(await page.locator(".main > header").evaluate(h => h.scrollWidth <= h.clientWidth));
    if (process.env.TEAMS_CALL_MOBILE) await page.screenshot({path:process.env.TEAMS_CALL_MOBILE});
    await button("Video call").click();
    await page.evaluate(() => { window.removed = "bob"; });
    await button("Open Chat").click();
    await page.getByRole("alert").filter({hasText:"members changed"}).waitFor();
    await page.evaluate(() => { delete window.removed; window.switched = true; });
    await button("Open Chat").click();
    await page.getByRole("alert").filter({hasText:"account has changed"}).waitFor();
    assert.equal((await opened()).length, 1);
    await button("Cancel").click();
    await page.evaluate(() => { window.switched = false; });
    await button("Voice call").click();
    await button("Open Chat").click();
    await page.locator(".call-picker").waitFor({state:"detached"});
    assert.deepEqual((await opened())[1], ["chat","/new/bob?call=voice&as=tester"]);
    assert.deepEqual(failures, []);
    console.log("PASS Teams group video and direct voice handoffs, stale roster and account guards, mobile controls alongside Go live");
} finally {
    await browser.close();
    rmSync(local,{recursive:true,force:true});
}
