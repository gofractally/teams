// The editor and Node run the same seven Home badge scenarios.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ways from "../site/js/ways.js";
import { badgeCases } from "./badge-cases.ts";

badgeCases(test, assert, ways, readFileSync(new URL("./data/badge-played.json", import.meta.url), "utf8"));
