import { where } from "./ways.ts";
import { startPage } from "./app.ts";
import { createData } from "./data.ts";
import type { Methods, Events } from "./teams.ts";

type Calls = { [K in keyof Methods]: { args: Methods[K][0]; result: Methods[K][1] } };
type Notifications = { [K in keyof Events]: Events[K] };

// A standalone preview has no app origin to serve the pinned runtime.
// Show the same outside-Home message without contacting a plugin.
if (location.origin === "null") {
    const root = document.getElementById("app")!;
    const notice = document.createElement("p");
    notice.id = "cannot-start";
    notice.className = "empty";
    notice.textContent = where(false, null).sentence ?? "";
    root.removeAttribute("aria-busy");
    root.replaceChildren(notice);
} else {
    // The browser compiler's built-in client predates typed PSSZ replies. Load
    // the same pinned module as the moderation listener, even on older SDKs.
    const { account, clientPlugin, dock, onlyInHome, quietField }: typeof import("@psibase/common-lib") =
        await import(new URL("/teams-client.js", location.origin).href);
    const layer = createData({
        account, dock, onlyInHome, quietField,
        clientPlugin: options => clientPlugin<Calls, Notifications>(options),
    }, window, document);
    startPage(window, document, layer);
}
