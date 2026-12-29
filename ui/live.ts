// Only accepted calls have a direct media connection. Supervisor authenticates
// the sender and carries every app frame, including SDP, over its own channel.

export type Kind = "data"|"signal"|"invite"|"cancel"|"accept"|"decline"|"message"|"receipt";
export type Note = {from:string,instance:string,data:Uint8Array,kind:Kind,call:string};
export type Peer = {
   onMessage:(receive:(note:Note)=>void)=>()=>void,
   onClose:(receive:(note:{account:string,instance:string})=>void)=>()=>void,
   connect:(account:string)=>Promise<{instance:string}>,
   send:(account:string,data:Uint8Array,instance?:string,kind?:Kind,call?:string)=>Promise<void>,
   receipts:(account:string)=>Promise<boolean>,
   status:(account:string)=>Promise<"online"|"away"|"hidden">
 };
export type Phase = 'incoming'|'inviting'|'connecting'|'live';
export type Session = {
   account:string, instance?:string, id:Uint8Array, phase:Phase, timer:number,
   outgoing:boolean, pc?:RTCPeerConnection,
   parts?:string[], mic?:MediaStreamTrack, attaching?:MediaStreamTrack, requesting?:boolean,
   sent:number, received:number, seen:number, acknowledged:number
 };
export type Status = {phase:Phase|'idle',account:string,unmuted:boolean,reason?:string};
export type Options = {
   peer:Peer, call:import("./teams.ts").LiveCall,
   iceServers:()=>Promise<{stun:string[],turn:RTCIceServer[]}>,
   allowed:(account:string)=>boolean, status:(value:Status)=>void,
   message:(account:string,text:string,id:Uint8Array,number:number)=>void,
   read:(id:Uint8Array,number:number)=>void, audio:(track:MediaStreamTrack)=>void,
   capture:()=>Promise<MediaStream>
 };

const INVITE = 1, ACCEPT = 2, OFFER = 3, ANSWER = 4, LEAVE = 5;
const FRAGMENT = 3000, MAX_TEXT = 2000;

// Supervisor uses a textual invitation handle for the Home call UI only.
// Message IDs inside TeamsWire stay binary, even for invitations.
const supervisorCallToken = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");

const sameId = (a: Uint8Array, b: Uint8Array) => a.length === 16 && b.length === 16 && a.every((v, i) => v === b[i]);

async function description(pc: RTCPeerConnection) {
    if (pc.iceGatheringState !== "complete") {
        await new Promise(resolve => {
            const done = () => {
                clearTimeout(timer);
                pc.removeEventListener("icegatheringstatechange", check);
                resolve(null);
            };
            const check = () => { if (pc.iceGatheringState === "complete" || pc.signalingState === "closed") done(); };
            const timer = setTimeout(done, 2500);
            pc.addEventListener("icegatheringstatechange", check);
        });
    }
    const sdp = pc.localDescription?.sdp;
    if (!sdp || sdp.length > FRAGMENT * 8) throw Error("No usable WebRTC description.");
    return sdp;
}


export function liveSession({ peer, call, allowed, status, message, read, audio, capture, iceServers }: Options) {
    let active: Session | undefined;
    let closed = false;

    function current(s: Session) {
        return !closed && active === s && allowed(s.account);
    }

    function update(s: Session) {
        if (active === s) status({ phase: s.phase, account: s.account, unmuted: !!s.mic });
    }

    async function signal(s: Session, step: number, sdp = "") {
        const kind = step === INVITE ? "invite" : step === ACCEPT ? "accept" :
            step !== LEAVE ? "signal" : s.phase === "incoming" ? "decline" : "cancel";
        const parts = Math.ceil(sdp.length / FRAGMENT) || 1;
        for (let index = 0; index < parts; ++index) {
            const link = { id: s.id, step, index, parts, description: sdp.slice(index * FRAGMENT, (index + 1) * FRAGMENT) };
            const data = await call("pack_link", { link });
            if (!current(s) && step !== LEAVE) return;
            await peer.send(s.account, data, s.instance, kind, kind === "signal" ? "" : supervisorCallToken(s.id));
        }
    }

    function end(s: Session | undefined, reason = "", notify = true) {
        if (!s || s !== active) return;
        active = undefined;
        clearTimeout(s.timer);
        s.mic?.stop();
        s.attaching?.stop();
        for (const receiver of s.pc?.getReceivers() ?? []) receiver.track.stop();
        s.pc?.close();
        if (notify && s.instance && allowed(s.account)) void signal(s, LEAVE).catch(() => {});
        status({ phase: "idle", account: s.account, unmuted: false, reason });
    }

    function begin(account: string, id: Uint8Array, instance?: string) {
        const s: Session = { account, instance, id, outgoing: !instance, phase: instance ? "incoming" : "inviting",
            timer: 0, sent: 0, received: 0, seen: 0, acknowledged: 0 };
        active = s;
        s.timer = window.setTimeout(() => end(s, "Live session timed out."), 40000);
        update(s);
        return s;
    }

    async function connect(s: Session, offer?: string) {
        const { stun, turn } = await iceServers().catch(() => ({ stun: [], turn: [] }));
        if (!current(s) || s.pc) return;
        const pc = s.pc = new RTCPeerConnection({
            iceServers: [...stun.map(urls => ({ urls })), ...turn],
            bundlePolicy: "max-bundle",
        });
        pc.onconnectionstatechange = () => {
            if (pc.connectionState === "failed" || pc.connectionState === "closed") end(s, "Live connection lost.");
            if (current(s) && pc.connectionState === "connected" && s.phase === "connecting") {
                clearTimeout(s.timer);
                s.phase = "live";
                update(s);
            }
        };
        pc.ontrack = ({ track }) => {
            if (current(s) && track.kind === "audio") audio(track);
            else track.stop();
        };
        if (offer === undefined) {
            pc.addTransceiver("audio", { direction: "sendrecv" });
            await pc.setLocalDescription(await pc.createOffer());
        } else {
            await pc.setRemoteDescription({ type: "offer", sdp: offer });
            const tracks = pc.getTransceivers();
            if (tracks.length !== 1 || tracks[0].receiver.track.kind !== "audio") throw Error("Expected one audio transceiver.");
            tracks[0].direction = "sendrecv";
            await pc.setLocalDescription(await pc.createAnswer());
        }
        if (current(s)) await signal(s, s.outgoing ? OFFER : ANSWER, await description(pc));
    }

    async function receive({ from, instance, data, kind, call: token }: Note) {
        if (closed || !from || !instance) return;
        if (kind === "data") {
            // A Wrote notice may belong to another loaded team. The plugin
            // validates the schema, sender and membership before refreshing.
            void call("heard", { from, bytes: data }).catch(() => {});
            return;
        }
        if (!allowed(from)) return;
        const s = active;
        if (kind === "invite") {
            if (s) return;
            const invite = await call("open_link", { bytes: data });
            if (!active && !closed && allowed(from) && invite?.step === INVITE && supervisorCallToken(invite.id) === token)
                begin(from, invite.id, instance);
            return;
        }
        if (!s || s.account !== from || s.instance !== instance) return;
        if (kind === "decline" || kind === "cancel") {
            if (token === supervisorCallToken(s.id) && (kind === "cancel" || s.phase === "inviting")) end(s, "", false);
            return;
        }
        if (kind === "receipt" || kind === "message") {
            if ((s.phase !== "live" && s.phase !== "connecting") || data.length > 8192) return;
            const post = await call("open_live", { bytes: data });
            if (!current(s) || !post || !sameId(post.id, s.id)) return;
            if (kind === "receipt" && post.text == null && post.number > s.acknowledged && post.number <= s.sent) {
                s.acknowledged = post.number;
                read(s.id, post.number);
            } else if (kind === "message" && post.text && post.number > s.received) {
                s.received = post.number;
                message(from, post.text, s.id, post.number);
            }
            return;
        }
        const link = await call("open_link", { bytes: data });
        if (!current(s) || !link || !sameId(s.id, link.id)) return;
        if (kind === "accept" && token === supervisorCallToken(s.id) && link.step === ACCEPT && s.phase === "inviting") {
            s.phase = "connecting";
            update(s);
            await connect(s);
            return;
        }
        if (kind !== "signal" || s.phase !== "connecting" || link.step !== (s.outgoing ? ANSWER : OFFER)) return;
        const parts = s.parts ??= Array(link.parts).fill("");
        if (parts.length !== link.parts || parts[link.index]) return;
        parts[link.index] = link.description;
        if (!parts.every(Boolean)) return;
        const sdp = parts.join("");
        if (sdp.match(/^m=/gm)?.length !== 1 || !/^m=audio /m.test(sdp)) throw Error("Expected audio only.");
        if (s.outgoing) await s.pc?.setRemoteDescription({ type: "answer", sdp });
        else await connect(s, sdp);
    }

    let pending = Promise.resolve();
    const unsubscribe = peer.onMessage(note => {
        pending = pending.then(() => receive(note)).catch(() => {
            if (active?.account === note.from && active.instance === note.instance) end(active, "Could not connect live.");
        });
    });
    const stop = peer.onClose(({ account, instance }) => {
        if (active?.account === account && active.instance === instance) end(active, "", false);
    });

    async function microphone(enable: boolean) {
        const s = active;
        if (!s?.pc || s.phase !== "live" || s.requesting || !!s.mic === enable) return;
        if (!allowed(s.account)) return end(s);
        const sender = s.pc.getTransceivers()[0].sender;
        if (!enable) {
            s.mic?.stop();
            s.mic = undefined;
            update(s);
            await sender.replaceTrack(null);
            return;
        }
        s.requesting = true;
        try {
            const stream = await capture();
            const [track] = stream.getAudioTracks();
            for (const extra of stream.getTracks()) if (extra !== track) extra.stop();
            if (!track) throw Error("No microphone.");
            if (s !== active || !allowed(s.account)) return track.stop();
            s.attaching = track;
            try {
                await sender.replaceTrack(track);
            } catch (error) {
                track.stop();
                throw error;
            } finally {
                s.attaching = undefined;
            }
            if (s !== active || track.readyState === "ended") return track.stop();
            s.mic = track;
            track.onended = () => {
                if (s.mic === track) { s.mic = undefined; update(s); }
            };
            update(s);
        } finally {
            s.requesting = false;
        }
    }

    return {
        async invite(account: string) {
            if (closed || !allowed(account)) throw Error("Choose someone on this team.");
            if (active) throw Error("Leave the current live session first.");
            const s = begin(account, crypto.getRandomValues(new Uint8Array(16)));
            try {
                const route = await peer.connect(account);
                if (!current(s)) return;
                s.instance = route.instance;
                await signal(s, INVITE);
            } catch {
                end(s, "", false);
                throw Error("Unable to reach this teammate.");
            }
        },
        async accept() {
            const s = active;
            if (s?.phase !== "incoming" || !current(s)) return;
            s.phase = "connecting";
            update(s);
            try { await signal(s, ACCEPT); }
            catch { end(s, "Unable to join."); }
        },
        async send(text: string) {
            const s = active;
            if (!s || !current(s) || s.phase !== "live") throw Error("Live chat is not ready.");
            if (!text.trim() || text.length > MAX_TEXT) throw Error("Send between 1 and 2,000 characters.");
            const number = ++s.sent;
            const data = await call("pack_live", { post: { id: s.id, number, text } });
            if (!current(s)) throw Error("Live chat ended.");
            await peer.send(s.account, data, s.instance, "message");
            return { id: s.id, number, current: current(s) };
        },
        async acknowledge(id: Uint8Array, number: number) {
            const s = active;
            if (!s || !current(s) || !sameId(s.id, id) || number <= s.seen || number > s.received) return false;
            s.seen = number;
            if (!await peer.receipts(s.account) || !current(s)) return false;
            const data = await call("pack_live", { post: { id, number, text: null } });
            if (!current(s)) return false;
            await peer.send(s.account, data, s.instance, "receipt");
            return true;
        },
        microphone,
        leave() { end(active); },
        // Supervisor detaches this page. A late send would subscribe it again.
        detach() { end(active, "", false); },
        review() { if (active && !allowed(active.account)) end(active); },
        dispose() { closed = true; unsubscribe(); stop(); end(active, "", false); },
    };
}

export type LiveSession = ReturnType<typeof liveSession>;
