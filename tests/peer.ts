// One real Teams adapter and one client plugin per user. Only the loaded
// roster, microphone source and playout sink are test inputs. No speakers,
// camera, physical microphone or provider credentials are used.
import { liveSession } from "../ui/live.ts";

import { supervisorPeer } from "../ui/supervisor-peer.ts";

type Options = Parameters<typeof liveSession>[0];
type Status = Parameters<Options["status"]>[0];
type Frame = {
    user: string;
    dock: { live: MessagePort; peer: { iceServers: Options["iceServers"] } };
    plugin: Options["call"];
};
type Peer = { account: string };

export default function run({ user, dock, plugin }: Frame) {
    const tones: Record<string, number> = { alice: 540, bob: 980 };
    const lines: { from: string; text: string; id: Uint8Array; number: number }[] = [];
    const reads: number[] = [];
    const route = supervisorPeer(dock.live);
    const sources: MediaStreamTrack[] = [];
    let value: Status = { phase: "idle", account: "", unmuted: false };
    let remote: MediaStreamTrack | undefined;
    let context: AudioContext | undefined;
    let oscillator: OscillatorNode | undefined;
    let tracks = 0;
    let invitations = 0;
    let opened = 0;
    let signalFailure = "";

    const until = async (what: string, check: () => boolean) => {
        const end = performance.now() + 20000;
        do {
            if (signalFailure || value.reason) throw Error(user + " · " + (signalFailure || value.reason));
            if (check()) return;
            await new Promise<void>(resolve => setTimeout(resolve, 40));
        } while (performance.now() < end);
        throw Error(user + " timed out waiting for " + what + " (" + value.phase + ", audio " + context?.state + ")");
    };

    const live = liveSession({
        peer: route,
        iceServers: () => dock.peer.iceServers(),
        async call(method, args) {
            try { return await plugin(method, args); }
            catch (error) { signalFailure = method + " failed"; throw error; }
        },
        // All three are in the same team. Carol is an eligible bystander.
        allowed: account => ["alice", "bob", "carol"].includes(account) && account !== user,
        status(next) {
            if (next.phase === "incoming") invitations++;
            if (next.phase === "live" && value.phase !== "live") opened++;
            value = next;
        },
        message(from, text, id, number) { lines.push({ from, text, id, number }); },
        read(_id, number) { reads.push(number); },
        audio(track) { remote = track; tracks++; },
        async capture() {
            if (!context || !tones[user]) throw Error("No test audio source for this participant");
            await until("a running audio context", () => context?.state === "running");
            const output = context.createMediaStreamDestination();
            oscillator = context.createOscillator();
            oscillator.frequency.value = tones[user];
            oscillator.connect(output);
            oscillator.start();
            sources.push(...output.stream.getAudioTracks());
            return output.stream;
        },
    });

    return {
        async start() { await route.present(); },
        async presence({ account }: Peer) { return { status: await route.status(account) }; },
        invite({ account }: Peer) { return live.invite(account); },
        async incoming({ account }: Peer) {
            await until("an invitation", () => value.phase === "incoming" && value.account === account);
            return { invitations, captures: sources.length, tracks };
        },
        join() { return live.accept(); },
        async connected({ account }: Peer) {
            await until("an accepted media session", () => value.phase === "live" && value.account === account);
            return { opened, captures: sources.length, unmuted: value.unmuted };
        },
        async send({ text }: { text: string }) { await live.send(text); },
        async read() {
            const last = lines[lines.length - 1];
            return { sent: await live.acknowledge(last.id, last.number) };
        },
        async seen() {
            await until("a read receipt", () => reads.length > 0);
            return { through: reads[0], count: reads.length };
        },
        async received({ account, text }: Peer & { text: string }) {
            await until("live text", () => lines.some(line => line.from === account && line.text === text));
            return { count: lines.length };
        },
        async enable() {
            context ??= new AudioContext();
            void context.resume();
            await live.microphone(true);
            return { unmuted: value.unmuted, captures: sources.length };
        },
        async hear({ account }: Peer) {
            if (!context) throw Error("Start the test audio source first");
            await until("a remote audio track", () => remote?.readyState === "live");
            const stream = new MediaStream([remote!]);
            const input = context.createMediaStreamSource(stream);
            // Chromium decodes incoming WebRTC audio once a media element
            // owns it. It stays detached and muted for the entire test.
            const silent = new Audio();
            silent.muted = true;
            silent.srcObject = stream;
            await silent.play();
            const spectrum = context.createAnalyser();
            spectrum.fftSize = 2048;
            spectrum.smoothingTimeConstant = 0;
            const bins = new Float32Array(spectrum.frequencyBinCount);
            const hz = context.sampleRate / spectrum.fftSize;
            input.connect(spectrum);
            try {
                // Check decoded samples at the other user's frequency. A local
                // loopback, a silent track and empty RTP packets all fail.
                await until("decoded audio from " + account, () => {
                    spectrum.getFloatFrequencyData(bins);
                    const peak = Math.max(...bins);
                    return peak > -55 && Math.abs(bins.indexOf(peak) * hz - tones[account]) < 45;
                });
                return { decoded: true, tracks };
            } finally {
                input.disconnect();
                silent.pause();
                silent.srcObject = null;
            }
        },
        async mute() {
            if (value.phase !== "live" || !value.unmuted) throw Error("Session ended before mute");
            await live.microphone(false);
            return { phase: value.phase, unmuted: value.unmuted, stopped: sources.every(s => s.readyState === "ended") };
        },
        activity() { return { invitations, opened, messages: lines.length, tracks, captures: sources.length, reads: reads.length }; },
        leave() { live.leave(); },
        async ended() {
            await until("hangup", () => value.phase === "idle" && (!remote || remote.readyState === "ended"));
            return { stopped: sources.every(s => s.readyState === "ended"), remoteEnded: remote?.readyState === "ended", phase: value.phase };
        },
        async close() {
            live.dispose();
            route.absent();
            oscillator?.stop();
            await context?.close();
            return { closed: !context || context.state === "closed" };
        },
    };
}
