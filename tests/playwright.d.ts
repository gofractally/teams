// Offline signatures for the subset of Playwright used by the optional
// browser walks. Only the native runner loads playwright-core.
declare module "playwright-core" {
  interface Size { width: number; height: number }
  interface Box extends Size { x: number; y: number }
  interface Timeout { timeout?: number }
  interface Navigation extends Timeout { waitUntil?: 'commit'|'load'|'domcontentloaded'|'networkidle' }
  interface BrowserContextOptions {
    viewport?: Size | null;
    colorScheme?: "light"|"dark"|"no-preference"|null;
    ignoreHTTPSErrors?: boolean;
    proxy?: {server: string};
    deviceScaleFactor?: number;
    isMobile?: boolean;
    hasTouch?: boolean;
    permissions?: string[];
    reducedMotion?: "reduce"|"no-preference";
  }
  interface LaunchOptions {
    executablePath?: string;
    headless?: boolean;
    proxy?: {server: string};
    args?: string[];
  }
  interface BrowserType {
    launch(options?: LaunchOptions): Promise<Browser>;
    launchPersistentContext(dir: string, options?: LaunchOptions & BrowserContextOptions): Promise<BrowserContext>;
    executablePath(): string;
  }
  export const chromium: BrowserType;
  export const webkit: BrowserType;
  interface Browser {
    newContext(options?: BrowserContextOptions): Promise<BrowserContext>;
    newPage(options?: BrowserContextOptions): Promise<Page>;
    close(): Promise<void>;
    version(): string;
  }
  interface Request {
    url(): string;
    method(): string;
    headers(): Record<string,string>;
    postData(): string|null;
  }
  interface Response {
    url(): string;
    status(): number;
    request(): Request;
    json(): Promise<unknown>;
    text(): Promise<string>;
  }
  interface Route {
    request(): Request;
    abort(): Promise<void>;
    continue(): Promise<void>;
    fulfill(response: {path?:string;status?: number;body?: string | Uint8Array;contentType?: string;headers?: Record<string,string>}): Promise<void>;
  }
  interface ContextMethods {
    route(pattern: string|RegExp, callback: (route: Route, request: Request) => void | Promise<void>): Promise<void>;
    addInitScript<T = void>(script: (arg: T) => unknown, arg?: T): Promise<void>;
    exposeBinding(name: string, callback: (source: {page: Page; frame: Frame; context: BrowserContext},text: string) => unknown): Promise<void>;
    on(type: "request",callback: (r: Request) => void): void;
    on(type: "response",callback: (r: Response) => void): void;
    on(type: "console",callback: (m: { type(): string; text(): string }) => void): void;
    close(): Promise<void>;
  }
  export type BrowserContext = ContextMethods & {
    pages(): Page[];
    newPage(): Promise<Page>;
    on(type: "page",callback: (p: Page) => void): void;
  };
  interface Find {
    locator(selector: string,options?: {hasText?: string|RegExp;has?: Locator}): Locator;
    getByText(text: string|RegExp, options?: {exact?:boolean}): Locator;
    getByRole(role: string, options?: {name?:string|RegExp;exact?:boolean}): Locator;
  }
  interface Locator extends Find {
    first(): Locator;
    last(): Locator;
    nth(index: number): Locator;
    filter(options: {hasText?:string|RegExp;has?:Locator;visible?:boolean}): Locator;
    innerText(options?: Timeout): Promise<string>;
    textContent(options?: Timeout): Promise<string|null>;
    allInnerTexts(): Promise<string[]>;
    all(): Promise<Locator[]>;
    inputValue(options?: Timeout): Promise<string>;
    getAttribute(name: string,options?: Timeout): Promise<string|null>;
    isVisible(options?: Timeout): Promise<boolean>;
    isEnabled(options?: Timeout): Promise<boolean>;
    isDisabled(options?: Timeout): Promise<boolean>;
    count(): Promise<number>;
    click(options?: Timeout & {force?:boolean;position?:{x:number;y:number};trial?:boolean}): Promise<void>;
    press(key:string,options?:Timeout): Promise<void>;
    pressSequentially(text:string,options?: Timeout & {delay?:number}): Promise<void>;
    fill(text:string,options?:Timeout): Promise<void>;
    boundingBox(options?:Timeout): Promise<Box|null>;
    scrollIntoViewIfNeeded(options?:Timeout): Promise<void>;
    waitFor(options?: Timeout & {state?: "attached"|"detached"|"visible"|"hidden"}): Promise<void>;
    setInputFiles(files: string | string[] | {name:string;mimeType:string;buffer:Uint8Array},options?: Timeout): Promise<void>;
    evaluate<R, T = void>(fn: (node: HTMLElement | SVGElement, arg: T) => R, arg?: T, options?:Timeout): Promise<Awaited<R>>;
    evaluateAll<R, T = void>(fn: (nodes: (HTMLElement | SVGElement)[], arg: T) => R, arg?: T): Promise<Awaited<R>>;
  }
  interface DocumentMethods extends Find {
    url(): string;
    evaluate<R,T = void>(fn: (arg: T) => R,arg?: T): Promise<Awaited<R>>;
    waitForSelector(selector:string,options?:Timeout & { state?: "attached"|"detached"|"visible"|"hidden" }):Promise<unknown>;
    waitForFunction<R,T = void>(fn: (arg: T) => R,arg?: T,options?: Timeout): Promise<unknown>;
    waitForTimeout(ms:number): Promise<void>;
    waitForURL(url:string|RegExp|((url:URL) => boolean),options?:Navigation): Promise<void>;
    waitForLoadState(state?: "load"|"domcontentloaded"|"networkidle",options?:Timeout): Promise<void>;
    goto(url:string,options?:Navigation): Promise<Response|null>;
    content(): Promise<string>;
    setContent(html:string,options?:Navigation): Promise<void>;
  }
  interface Frame extends DocumentMethods {
    parentFrame(): Frame|null;
    isDetached(): boolean;
    page(): Page;
  }
  export type Page = DocumentMethods & ContextMethods & {
    on(type: "pageerror",callback:(e:Error) => void): void;
    on(type: "framenavigated",callback:(f:Frame) => void): void;
    mainFrame(): Frame;
    frames(): Frame[];
    context(): BrowserContext;
    viewportSize(): Size|null;
    setViewportSize(size:Size): Promise<void>;
    emulateMedia(options: {colorScheme?:"light"|"dark"|"no-preference"|null}): Promise<void>;
    isClosed(): boolean;
    reload(options?: Navigation): Promise<Response|null>;
    screenshot(options?: {path?:string;fullPage?:boolean;timeout?:number;clip?:Box;animations?:"disabled"|"allow"}): Promise<Uint8Array>;
    keyboard: {press(key:string):Promise<void>;type(text:string,options?:{delay?:number}):Promise<void>};
    mouse: {click(x:number,y:number):Promise<void>};
    clock: {install(options?:{time?:Date|number|string}):Promise<void>;fastForward(t:number|string):Promise<void>;runFor(t:number|string): Promise<void>};
  };
}
declare module "playwright-core" {
  interface LaunchOptions { channel?: string }
  interface BrowserContextOptions { serviceWorkers?: "allow"|"block" }
  interface DocumentMethods {
    click(selector:string, options?:Timeout): Promise<void>;
    type(selector:string, text:string, options?: Timeout & {delay?:number}): Promise<void>;
    fill(selector:string, text:string):Promise<void>;
    inputValue(selector:string):Promise<string>;
    check(selector:string):Promise<void>;
    isChecked(selector:string):Promise<boolean>;
    setInputFiles(selector:string, file:{name:string; mimeType:string; buffer:Uint8Array}):Promise<void>;
    tap(selector:string, options?:Timeout):Promise<void>;
    press(selector:string,key:string):Promise<void>;
    selectOption(selector:string,value:string):Promise<string[]>;
    getAttribute(selector:string,name:string):Promise<string|null>;
    innerText(selector:string):Promise<string>;
    setDefaultTimeout(ms:number):void;
  }
  interface Locator {
    tap(options?:Timeout):Promise<void>;
    hover(options?:Timeout):Promise<void>;
    isChecked():Promise<boolean>;
    isHidden():Promise<boolean>;
  }
}
