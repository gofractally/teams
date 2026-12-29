import type { LiveSession, Status } from "./live.ts";
import type { Plugin } from "./teams.ts";
import type { Arrival, FIELDS, CallRequest } from "./ways.ts";
export type FieldKind = keyof typeof FIELDS;
export type Person = { account: string; name: string; here?: boolean | null };
export type TeamSummary = { id: string; name: string };
export type Channel = TeamSummary & { about: string; joined: boolean; members: string[]; unread: number; draft?: boolean };
export type Direct = Person & { id: string; unread: number; draft?: boolean };
export interface Team extends TeamSummary {
    people: Person[];
    channels: Channel[];
    direct: Direct[];
    drafts?: Map<string, string> | null;
    mine?: boolean;
}
export interface Picture { name: string; src: string; width: number | null; height: number | null }
export interface Upload extends Picture { mime: string; blob: Blob }
export interface Line {
    id: string; author: string; at: number; text: string; edited: boolean;
    mentions: string[]; reactions: { emoji: string; by: string[] }[];
    pictures: Picture[]; parent: string | null; also: boolean; saved?: boolean;
    thread: { count: number; last: number; people: string[] } | null;
    history?: number | null;
}
export interface Message {
    text: string; mentions?: string[]; pictures?: Upload[]; parent?: string | null; also?: boolean;
}
export type Draft = { conversation: string; text: string };
export type Found = { conversation: string; line: Line };
export type Thread = { conversation: string; root: Line; last: Line | null };
export type Replies = { root: Line; replies: Line[] };
export type History = { days: number; managers: string[]; mayChange: boolean; usedBytes: number; pastLimit: number };
export type Receipt = { id: Uint8Array; number: number };
export interface Updates {
    changed: { team: string; conversation?: string };
    teams: undefined;
    presence: { account: string; here: boolean | null };
    live: Status;
    liveText: Receipt & { from: string; text: string };
    liveRead: Receipt;
    liveAudio: { track: MediaStreamTrack };
    liveVisible: undefined;
}
export function notifications() {
    type Listeners = { [K in keyof Updates]: ((detail: Updates[K]) => void)[] };
    const handlers: Listeners = {
        changed: [], teams: [], presence: [], live: [], liveText: [], liveRead: [], liveAudio: [], liveVisible: [],
    };
    function on<K extends keyof Updates>(name: K, handler: (detail: Updates[K]) => void) {
        handlers[name].push(handler);
    }
    function tell<K extends keyof Updates>(name: K, detail: Updates[K]) {
        handlers[name].forEach(handler => handler(detail));
    }
    return { on, tell };
}
export interface TeamsData {
    sample: boolean;
    live?: LiveSession | null;
    visible?(): boolean;
    callAlerts?(): Promise<string | undefined>;
    gitHub?(): void;
    openCall?(request: CallRequest, signal: AbortSignal): Promise<void>;
    start(): Promise<Arrival>;
    field(input: HTMLInputElement, which: FieldKind): HTMLInputElement;
    on: ReturnType<typeof notifications>["on"];
    session(): Promise<Person>;
    teams(): Promise<TeamSummary[]>;
    team(team: string): Promise<Team | null>;
    lines(team: string, conversation: string, seen?: boolean): Promise<Line[]>;
    thread(team: string, conversation: string, root: string): Promise<Replies | null>;
    threads(team: string): Promise<Thread[]>;
    saved(team: string): Promise<Found[]>;
    drafts(team: string): Promise<Draft[]>;
    draft(team: string, conversation: string): Promise<string>;
    setDraft(team: string, conversation: string, text: string): Promise<null | void>;
    send(team: string, conversation: string, message: Message): Promise<void>;
    edit(team: string, conversation: string, line: string, text: string): Promise<string | void>;
    react(team: string, conversation: string, line: string, emoji: string): Promise<string | void>;
    save(team: string, conversation: string, line: string, on: boolean): Promise<string | void>;
    createTeam(name: string): Promise<string>;
    createChannel(team: string, name: string, about: string, days: number): Promise<string>;
    history(team: string, conversation: string): Promise<History>;
    setHistory(team: string, conversation: string, days: number): Promise<string>;
    freeSpace(team: string, conversation: string): Promise<string>;
    invite(team: string, account: string): Promise<string>;
    join(inviter: string): Promise<string>;
    openDirect(team: string, account: string): Promise<string>;
}
export interface Library {
    clientPlugin(options: { transport: "pssz"; bytes: "binary" }): Plugin;
    account: { ready: Promise<unknown> };
    dock: {
        ready: Promise<{ account?: string | null; supervisor?: boolean } | null>;
        visible(): boolean;
        every(ms: number, callback: () => void): void;
        onVisibility(handler: (visible: boolean) => void): void;
        peer: { iceServers(): Promise<{ stun: string[]; turn: RTCIceServer[] }> };
        open(app: string, path: string): void;
    };
    onlyInHome(): boolean;
    quietField(input: HTMLInputElement, options: { example: string; label: string }): HTMLInputElement;
}
