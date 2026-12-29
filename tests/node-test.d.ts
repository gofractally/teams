// The surface used by local runners. The offline PsiDE compiler does not
// install Node modules or expose Node capabilities to browser tests.
declare module "node:process" {
    export const pid: number;
    export const argv: string[], execPath: string;
    export const env: Record<string,string|undefined>;
    export let exitCode: number | string | undefined;
    export function exit(code?: number): never;
    export function cwd(): string;
    export function on(event: string, listener: () => void): void;
    export const stdout: { write(d: string | Uint8Array): boolean };
    const process: { argv: typeof argv; execPath: typeof execPath; env: typeof env; exitCode: typeof exitCode; exit: typeof exit; cwd: typeof cwd; on: typeof on; stdout: typeof stdout }; export default process;
}
declare module "node:fs" {
    type Path = string | URL;
    export function existsSync(path: Path): boolean;
    export function readFileSync(path: Path): import("node:buffer").Buffer;
    export function readFileSync(path: Path, enc: "utf8"): string;
    export function writeFileSync(path: Path, data: string | Uint8Array, enc?: "utf8"): void;
    export function cpSync(from: Path, to: Path, options?: { recursive?: boolean }): void;
    export function mkdirSync(path: Path, options?: { recursive?: boolean }): void;
    export function mkdtempSync(prefix: string): string;
    export function rmSync(path: Path, options?: {recursive?: boolean; force?: boolean}): void;
}
declare module "node:fs/promises" {
    export function readFile(path: string | URL): Promise<import("node:buffer").Buffer>;
    export function readFile(path: string | URL, enc: "utf8"): Promise<string>;
    export function writeFile(path: string | URL, data: string | Uint8Array, enc?: "utf8"): Promise<void>;
}
declare module "node:os" {
    export function tmpdir(): string;
}
declare module "node:path" {
    export function resolve(...parts: string[]): string;
    export function join(...parts: string[]): string;
    export function dirname(path: string): string;
    export function basename(path: string, suffix?: string): string;
    export const sep: string;
}
declare module "node:url" {
    export function fileURLToPath(path: string | URL): string;
    export function pathToFileURL(path: string): URL;
}
declare module "node:assert/strict" {
    const assert: {
        (condition: unknown, message?: string): asserts condition;
        ok(condition: unknown, message?: string): asserts condition;
        equal(actual: unknown, expected: unknown, message?: string): void;
        notEqual(actual: unknown, expected: unknown, message?: string): void;
        deepEqual(actual: unknown, expected: unknown, message?: string): void;
        match(actual: string, pattern: RegExp, message?: string): void;
        doesNotMatch(actual: string, pattern: RegExp, message?: string): void;
        rejects(operation: Promise<unknown>, expected?: Record<string, unknown>): Promise<void>;
    };
    export default assert;
}
declare module "node:buffer" {
    export interface Buffer extends Uint8Array<ArrayBuffer> {
        toString(encoding?: "utf8" | "hex" | "base64" | "base64url", start?: number, end?: number): string;
    }
    export const Buffer: {
        alloc(size: number, fill?: number): Buffer;
        concat(bytes: readonly Uint8Array[]): Buffer;
        from(bytes: string | Uint8Array | readonly number[] | ArrayBuffer, encoding?: "utf8" | "hex" | "base64" | "base64url"): Buffer;
    };
}
declare module "node:module" {
    interface Loader {
        (name: "playwright-core" | "playwright"): typeof import("playwright-core");
        resolve(name: string): string;
    }
    export function createRequire(path: string | URL): Loader;
}
declare module "node:timers" {
    interface Timer { unref(): Timer }
    export function setTimeout(run: () => void, delay: number): Timer;
    export function clearTimeout(timer: Timer): void;
}
declare module "node:test" {
    interface Context { test: typeof test }
    export function test(name: string, task: (ctx: Context) => void | Promise<void>): Promise<void>;
}
declare module "node:module" {
    export function stripTypeScriptTypes(source: string, options?: {mode?: "strip"; sourceUrl?: string}): string;
}
declare module "node:fs" {
    export function renameSync(from: string, to: string): void;
}
