// Minimal fake document for the shared page tests. Real layout and rendering
// live in preview.mts. No script strings, eval or shared global window.
import { startPage } from "../ui/app.ts";
import type { TeamsData } from "../ui/model.ts";
import { browserObject, required, turn } from "./fixture.ts";

const escaped = (text: unknown) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

class Text {
    text: string;
    parent: Element | null;
    constructor(text: unknown) {
        this.text = String(text);
        this.parent = null;
    }
    get textContent(): string {
        return this.text;
    }
    get outerHTML(): string {
        return escaped(this.text);
    }
    remove() {
        if (this.parent) this.parent.nodes.splice(this.parent.nodes.indexOf(this), 1);
        this.parent = null;
    }
}

// One simple selector: a tag, classes, attributes (`li.first`, `[data-line]`, `button[aria-label="Edit"]`).
const simple = (el: Element, word: string) => {
    const [, tag, classes, attrs] = /^([a-z0-9]*)((?:\.[\w-]+)*)((?:\[[^\]]+\])*)$/.exec(word) || [];
    if (tag === undefined) throw new Error(`a selector this stand-in does not read: ${word}`);
    if (tag && el.tagName !== tag.toUpperCase()) return false;
    if (!classes.split(".").filter(Boolean).every((name) => el.className.split(/\s+/).includes(name))) return false;
    return [...attrs.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)].every(([, name, value]) => el.hasAttribute(name) && (value === undefined || el.getAttribute(name) === value));
};
// A selector as its simple ones, each with whether it must be a CHILD of the one before (`a > b`).
const steps = (selector: string) => {
    const out = [];
    let child = false;
    for (const word of selector.trim().split(/\s+/)) {
        if (word === ">") child = true;
        else (out.push({ word, child }), (child = false));
    }
    return out;
};
const fits = (el: Element, list: ReturnType<typeof steps>, i: number, scope: Element): boolean => {
    if (!(list[i].word === ":scope" ? el === scope : simple(el, list[i].word))) return false;
    if (i === 0) return true;
    if (list[i].child) return !!el.parent && fits(el.parent, list, i - 1, scope);
    for (let up = el.parent; up; up = up.parent) if (fits(up, list, i - 1, scope)) return true;
    return false;
};

type Listener = (event?: { currentTarget?: Element; target?: Element; preventDefault(): void }) => unknown;
export class Element {
    tagName: string;
    attrs: Map<string,string>;
    nodes: (Element | Text)[];
    parent: Element | null;
    listeners: Record<string, Listener[]>;
    style: Record<string, string>;
    value: string;
    hidden: boolean;
    scrollTop: number;
    scrollHeight: number;
    clientHeight: number;
    constructor(tag: string) {
        this.tagName = tag.toUpperCase();
        this.attrs = new Map();
        this.nodes = [];
        this.parent = null;
        this.listeners = {};
        this.style = {};
        this.value = "";
        this.hidden = false;
        this.scrollTop = 0;
        this.scrollHeight = 0;
        this.clientHeight = 0;
    }
    get children() {
        return this.nodes.filter((node) => node instanceof Element);
    }
    get className() {
        return this.attrs.get("class") || "";
    }
    set className(value: string) {
        this.attrs.set("class", String(value));
    }
    get classList() {
        const names = () => this.className.split(/\s+/).filter(Boolean);
        return {
            contains: (name: string) => names().includes(name),
            toggle: (name: string, on: boolean) => (this.className = [...names().filter((n) => n !== name), ...(on ? [name] : [])].join(" ")),
        };
    }
    setAttribute(name: string, value: unknown) {
        this.attrs.set(name, String(value));
    }
    getAttribute(name: string) {
        return this.attrs.has(name) ? this.attrs.get(name) : null;
    }
    hasAttribute(name: string) {
        return this.attrs.has(name);
    }
    removeAttribute(name: string) {
        this.attrs.delete(name);
    }
    append(...nodes: unknown[]) {
        for (const given of nodes) {
            const node = given instanceof Element ? given : new Text(given);
            node.remove();
            node.parent = this;
            this.nodes.push(node);
        }
    }
    remove() {
        if (this.parent) this.parent.nodes.splice(this.parent.nodes.indexOf(this), 1);
        this.parent = null;
    }
    replaceChildren(...nodes: unknown[]) {
        for (const node of this.nodes) node.parent = null;
        this.nodes = [];
        this.append(...nodes);
    }
    replaceWith(node: Element) {
        const parent = required(this.parent, "parent");
        node.remove();
        parent.nodes[parent.nodes.indexOf(this)] = node;
        node.parent = parent;
        this.parent = null;
    }
    contains(node: Element) {
        for (let at: Element | null = node; at; at = at.parent) if (at === this) return true;
        return false;
    }
    addEventListener(type: string, handler: Listener) {
        (this.listeners[type] = this.listeners[type] || []).push(handler);
    }
    set textContent(value: string) {
        this.replaceChildren(String(value));
    }
    get textContent(): string {
        return this.nodes.map((node) => node.textContent).join("");
    }
    get innerHTML(): string {
        return this.nodes.map((node) => node.outerHTML).join("");
    }
    get outerHTML(): string {
        return `<${this.tagName}${[...this.attrs].map(([name, value]) => ` ${name}="${escaped(value)}"`).join("")}>${this.innerHTML}</${this.tagName}>`;
    }
    /** Every element inside this one, in the document's order. */
    inside(): Element[] {
        return this.children.flatMap((child) => [child, ...child.inside()]);
    }
    querySelectorAll(selector: string) {
        const lists = selector.split(",").map(steps);
        return this.inside().filter((el) => lists.some((list) => fits(el, list, list.length - 1, this)));
    }
    querySelector(selector: string): Element | null {
        return this.querySelectorAll(selector)[0] || null;
    }
    closest(selector: string) {
        for (let at: Element | null = this; at; at = at.parent) if (simple(at, selector)) return at;
        return null;
    }
    focus() {}
    scrollIntoView() {}
    getBoundingClientRect(): Partial<DOMRect> {
        return { left: 0, top: 0, bottom: 0, width: 0, height: 0 };
    }
}

/** A turn of everything that is already on its way: the layer's answers are made at once, so nothing here waits on a clock. */
export const settle = async () => {
    for (let n = 0; n < 50; n++) await turn();
};

/**
 * The page, opened on `layer` (what js/data.js is to it: `window.TeamsData`) at an address whose query is
 * `search`. The answer, once the page has started:
 *   root      the page's own element (`#app`)
 *   body      the document's body (the notice is put there)
 *   page      what the page hands out (`window.TeamsPage`: its state, and what a person's presses call)
 *   all       every element inside `#app` that a selector says
 *   failures  what the page wrote to the console as an error
 *   press     a press on an element: its listeners for a click are called, and what they started is let finish
 */
export const open = async (layer: TeamsData, search = "") => {
    const body = new Element("body");
    const root = new Element("div");
    root.setAttribute("id", "app");
    root.setAttribute("aria-busy", "true");
    body.append(root);
    const failures: string[] = [];
    const document = {
        body,
        activeElement: null,
        hasFocus: () => true,
        createElement: (tag: string) => new Element(tag),
        createElementNS: (_: string, tag: string) => new Element(tag),
        getElementById: (id: string) => [body, ...body.inside()].find((el) => el.getAttribute("id") === id) || null,
        addEventListener() {},
    };
    const window = {
        location: { search },
        console: { error: (...said: unknown[]) => failures.push(said.map(String).join(" ")) },
        innerHeight: 800,
        ResizeObserver: undefined,
        requestAnimationFrame: (handler: () => void) => handler(),
        setTimeout: later,
        innerWidth: 1280,
        // (A wide window with a pointer: every pane is drawn at once.)
        matchMedia: () => ({ matches: false, addEventListener() {} }),
        addEventListener() {},
    };
    // A notice must not hold a Node process open after a test.
    function later(handler: () => void, ms: number) {
        const timer: unknown = setTimeout(handler, ms);
        if (typeof timer === "object" && timer !== null && "unref" in timer &&
            typeof timer.unref === "function") timer.unref();
        return timer;
    }
    const page = startPage(browserObject<Window>(window, "window"), browserObject<Document>(document, "document"), layer);
    await settle();
    const press = async (element?: Element) => {
        const el = required(element, "element to press");
        for (const handler of el.listeners.click || []) await handler({ currentTarget: el, target: el, preventDefault() {} });
        await settle();
    };
    return { root, body, document, window, page, all: (selector: string) => root.querySelectorAll(selector), failures, press, settle };
};

/** What an element says, as a person reads it: its text with every run of spaces one space. */
export const words = (el: Element | undefined | null) => required(el, "element for text").textContent.replace(/\s+/g, " ").trim();

export type Page = Awaited<ReturnType<typeof open>>;
