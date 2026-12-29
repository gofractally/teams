// Shared TypeScript cases use the production UI modules directly.
import { badgeCases } from "./badge-cases.ts";
import played from "./data/badge-played.json?raw";
import * as ways from "../ui/ways.ts";
import { assert, once, suite } from "./spec.ts";
import { existsSync, readFileSync } from "./files.ts";
import { siteCases } from "./site-cases.ts";
import { typedCases } from "./typed-cases.ts";
import { waysCases } from "./ways-cases.ts";
import { peerEnvelopeCases } from "./peer-envelope-cases.ts";
import { rowsCases } from "./rows-cases.ts";

const host = globalThis as typeof globalThis & {
    __psideTests?: unknown;
    __psideDiscover?: boolean;
    __psideFilter?: [string, string][];
};
const files = { read: readFileSync, exists: existsSync };
siteCases(suite("site"), assert, files);
typedCases(suite("typed"), assert);
waysCases(suite("ways"), assert, files);
rowsCases(suite("rows"), assert, files);
peerEnvelopeCases(suite("peer envelope"), assert);
badgeCases(suite("badge"), assert, ways, played);
host.__psideTests = await once(host.__psideDiscover, host.__psideFilter);
