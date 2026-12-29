// Each case is registered directly with both PsiDE and Node. No source strings
// are loaded as programs. Browser reads are restricted to the inputs in files.ts.
export type Register = ReturnType<typeof import("./spec.ts").suite>;
export type Check = typeof import("./spec.ts").assert;
export type Files = { read(path: string): string; exists(path: string): boolean };

export function turn() {
    return new Promise<void>(resolve => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => { port1.close(); port2.close(); resolve(); };
        port2.postMessage(0);
    });
}

export function required<T>(v: T | null | undefined, label = "test input"): T {
    if (v == null) throw Error("Missing " + label);
    return v;
}

// Supply a small DOM stand-in to code written for real browser objects.
// Fail immediately at the first unsupported API instead of fabricating values.
export function browserObject<T extends Window | Document>(
    input: Record<string, unknown>, name: "window" | "document",
): T {
    const surface: object = new Proxy(input, {
        get(target, key, receiver) {
            if (!Reflect.has(target,key)) throw Error(`Unexpected ${name}.${String(key)} in test page`);
            return Reflect.get(target, key, receiver);
        }
    });
    return surface as T;
}
