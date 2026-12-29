// ONLY IN THE LOCAL PREVIEW. On a network this address (/common/preferences.js)
// is the network's own script, which says the appearance the person chose in
// their settings. Here there is no network, so this stand-in keeps a choice
// for the preview and draws a small switch for it. No part of the app.
(function () {
    "use strict";
    const KEY = "teams-preview-appearance";
    const root = document.documentElement;
    const device = window.matchMedia("(prefers-color-scheme: dark)");
    const choice = function () {
        const asked = new URLSearchParams(location.search).get("appearance");
        let kept: string | null = null;
        try { kept = localStorage.getItem(KEY); } catch (e) { kept = null; }
        const value = asked || kept || "auto";
        return value === "dark" || value === "light" ? value : "auto";
    };
    const apply = function () {
        const value = choice();
        const scheme = value === "auto" ? (device.matches ? "dark" : "light") : value;
        root.setAttribute("data-scheme", scheme);
        root.style.colorScheme = scheme;
    };
    apply();
    device.addEventListener("change", apply);
    document.addEventListener("DOMContentLoaded", function () {
        if (new URLSearchParams(location.search).has("appearance")) return;
        const sheet = document.createElement("link");
        sheet.rel = "stylesheet";
        sheet.href = "/common/preview.css";
        document.head.appendChild(sheet);
        const box = document.createElement("div");
        box.id = "preview-appearance";
        box.setAttribute("role", "group");
        box.setAttribute("aria-label", "Preview appearance");
        ["auto", "light", "dark"].forEach(function (value) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = value[0].toUpperCase() + value.slice(1);
            button.setAttribute("aria-pressed", String(choice() === value));
            button.addEventListener("click", function () {
                try { localStorage.setItem(KEY, value); } catch (e) { /* kept for this page only */ }
                apply();
                box.querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", String(b === button)); });
            });
            box.appendChild(button);
        });
        document.body.appendChild(box);
    });
})();
