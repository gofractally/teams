// In-process browser fixtures only. The shipping app uses PsiSDK's pages builder.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
export function buildPreview(out: string, mode: "standalone" | "platform" | "github") {
    const write = (name: string, data: Uint8Array | string) => {
        const dest = join(out, name);
        mkdirSync(dirname(dest), {recursive:true});
        writeFileSync(dest, data);
    };
    const script = (file: string, dest = file.replace(/\.ts$/, ".js")) => {
        const js = stripTypeScriptTypes(readFileSync(join(root,file),"utf8"), {mode:"strip"})
            .replace(/(from\s+["'](?:\.\.?\/)[^"']+)\.ts(["'])/g, "$1.js$2")
            .replace('from "@psibase/common-lib"', 'from "/common/common-lib.js"');
        write(dest, js);
    };
    const production = mode === "github";
    for (const name of ["style.css","icon.svg","apple-touch-icon.png","icon-192.png","icon-512.png","manifest.webmanifest","civility-post.css","civility-post.js"])
        write(name, readFileSync(join(root,"site",name)));
    for (const name of ["app","ways","rows","typed","model"]) script("ui/"+name+".ts");
    if (production) for (const name of ["main","data","live","supervisor-peer","github"]) script("ui/"+name+".ts");
    else {
        script("data/mock.ts");
        script("tests/preview-main.ts");
    }
    script("tests/preview-parts/preferences.ts", "common/preferences.js");
    write("common/preview.css", readFileSync(join(root,"tests/preview-parts/preview.css")));
    script("tests/github-fixture.ts", "common/common-lib.js");
    write("teams-client.js", 'export * from "/common/common-lib.js";');
    // These fixtures are outside the release. They never contact a moderation provider.
    write("common/veil.js", `
        window.Veil = { async requireUpload(blob) {
            if (!(blob instanceof Blob) || !blob.size) throw Error("Expected a binary image");
        } };
        document.addEventListener("load", ({target}) => {
            if (target instanceof HTMLImageElement) target.dataset.veilStatus = "pass";
        }, true);
    `);
    write("common/civility.js", "");
    write("common/civility.css", "");
    const html = readFileSync(join(root,"site/index.html"), "utf8");
    if (!html.includes('src="/ui/main.ts"')) throw Error("Unexpected Teams entry");
    write("index.html", html.replace('src="/ui/main.ts"', production ? 'src="/ui/main.js"' : 'src="/tests/preview-main.js"'));
}
