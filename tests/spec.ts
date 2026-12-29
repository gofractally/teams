// Browser adapter for the subset of node:test and node:assert/strict used by
// the suites. Each parent reports its children's outcome, as in Node.
type Task = () => unknown;
type Test = { name: string; run: Task; children?: Test[] };
type Outcome = { name: string; error: string; assertions: number };
const suites = new Map<string, Test[]>();
let assertions = 0;

function equal(a: unknown, b: unknown): boolean {
    if (Object.is(a, b)) return true;
    if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
    if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
    if (Array.isArray(a) && (!Array.isArray(b) || a.length !== b.length)) return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b, k) && equal(Reflect.get(a, k), Reflect.get(b, k)));
}
function show(value: unknown) {
    try { return (JSON.stringify(value) ?? String(value)).slice(0, 280); }
    catch { return String(value).slice(0, 280); }
}
function check(ok: boolean, message: string) {
    assertions++;
    if (!ok) throw Error(message);
}
export const assert = {
    ok: (value: unknown, msg?: string) => check(Boolean(value), msg ?? "Expected a truthy value"),
    equal: (a: unknown, b: unknown, msg?: string) => check(Object.is(a, b), msg ?? show(a) + " should equal " + show(b)),
    notEqual: (a: unknown, b: unknown, msg?: string) => check(!Object.is(a, b), msg ?? "Unexpected " + show(b)),
    deepEqual: (a: unknown, b: unknown, msg?: string) => check(equal(a, b), msg ?? show(a) + " should match " + show(b)),
    match: (a: string, re: RegExp, msg?: string) => check(typeof a === "string" && re.test(a), msg ?? "Expected " + re),
    doesNotMatch: (a: string, re: RegExp, msg?: string) => check(typeof a === "string" && !re.test(a), msg ?? "Unexpected " + re),
    async rejects(task: Promise<unknown>, expected: Record<string, unknown>) {
        try { await task; }
        catch (error) {
            return check(Object.entries(expected).every(([k, v]) => error instanceof Object && equal(Reflect.get(error, k), v)), "Unexpected refusal " + error);
        }
        check(false, "The request should have been refused");
    },
};

export function suite(name: string) {
    const tests: Test[] = [];
    suites.set(name, tests);
    const test = (name: string, run: Task) => { tests.push({ name, run }); };
    test.group = (name: string, rows: [string, Task][]) => {
        const children = rows.map(([label, run]) => ({ name: name + " › " + label, run }));
        tests.push({ name, children, run: () => {} }, ...children);
    };
    return test;
}

export async function once(discover = false, filter?: [string, string][]) {
    const results = [];
    const errors: string[] = [];
    assertions = 0;
    const start = performance.now();
    const finished = new Map<Test, Outcome>();
    async function run(test: Test): Promise<Outcome> {
        const done = finished.get(test);
        if (done) return done;
        const before = assertions;
        let error = "";
        try {
            if (test.children) {
                const failures = [];
                for (const child of test.children) {
                    const result = await run(child);
                    if (result.error) failures.push(result.error);
                }
                error = failures.join(" · ");
            } else await test.run();
            if (before === assertions && !error) throw Error("No assertions were made");
        } catch (e) { error = String(e); }
        const result = { name: test.name, error, assertions: test.children ? 0 : assertions - before };
        finished.set(test, result);
        return result;
    }
    for (const [name, cases] of suites) {
        const tests = discover || filter === undefined ? cases : cases.filter(
            test => filter.some(([suite, label]) => suite === name && label === test.name)
        );
        if (!tests.length) continue;
        const before = assertions, began = performance.now(), checks = [];
        let passed = 0;
        for (const test of tests) {
            if (discover) checks.push({ name: test.name });
            else {
                const check = await run(test);
                checks.push(check);
                if (check.error) errors.push(name + " › " + test.name + " — " + check.error);
                else passed++;
            }
        }
        results.push({ name, checks, passed, total: checks.length, assertions: assertions - before, ms: performance.now() - began });
    }
    const total = results.reduce((n, x) => n + x.total, 0);
    const failed = errors.length;
    return {
        status: failed ? "failed" : "passed", passed: discover ? 0 : total - failed, failed, total,
        assertions, suites: results, errors, ms: performance.now() - start,
    };
}
