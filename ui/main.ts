// The browser compiler's built-in client predates typed PSSZ replies. Load
// the same pinned module as the moderation listener, even on older SDKs.
const { account, clientPlugin, dock, onlyInHome, quietField }: typeof import("@psibase/common-lib") =
    await import(new URL("/teams-client.js", location.origin).href);
import { startPage } from "./app.ts";
import { createData } from "./data.ts";
import type { Methods, Events } from "./teams.ts";

type Calls = { [K in keyof Methods]: { args: Methods[K][0]; result: Methods[K][1] } };
type Notifications = { [K in keyof Events]: Events[K] };

const layer = createData({
    account, dock, onlyInHome, quietField,
    clientPlugin: options => clientPlugin<Calls, Notifications>(options),
}, window, document);
startPage(window, document, layer);
