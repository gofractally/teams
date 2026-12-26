// The same site scripts run against the same fake page in Node and PsiDE.
// Data modules inherit the sandbox policy. Nothing is requested from a server.
const scripts = new Map();
async function invoke(source, scope) {
    const signature = Object.keys(scope).join(",");
    let versions = scripts.get(source);
    if (!versions) scripts.set(source, versions = new Map());
    if (!versions.has(signature)) {
        const body = "export default async function (" + signature + ") {\n" + source + "\n}";
        versions.set(signature, import("data:text/javascript;charset=utf-8," + encodeURIComponent(body)));
    }
    const loaded = await versions.get(signature);
    return loaded.default(...Object.values(scope));
}

// Node reports a parent test as well as each subtest. Expose both for the
// browser's test picker without running the bodies while inspecting them.
function group(test, name, children) {
    if (test.group) return test.group(name, children);
    test(name, async t => {
        for (const [label, run] of children) await t.test(label, run);
    });
}

module.exports = { invoke, group };
