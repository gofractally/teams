import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import type { Check, Register, Files } from "./fixture.ts";

const file = (path: string) => new URL("../" + path, import.meta.url);
export const inputs: Files = {
    read: path => readFileSync(file(path), "utf8"),
    exists: path => existsSync(file(path)),
};
export const register: Register = Object.assign(
    (label: string, task: () => unknown) => { void test(label, async () => { await task(); }); },
    { group(name: string, children: [string, () => unknown][]) {
        void test(name, async ctx => {
            for (const [label, task] of children) await ctx.test(label, async () => { await task(); });
        });
    } },
);
export const check: Check = assert;
