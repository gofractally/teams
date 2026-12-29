import type { Check, Register } from "./fixture.ts";
import { supervisorPeer, type PeerEvent } from "../ui/supervisor-peer.ts";

function bridge(reply: (op: string) => unknown) {
    const { port1, port2 } = new MessageChannel();
    const peer = supervisorPeer(port1);
    port2.onmessage = ({ data }: MessageEvent<{ op: string; id: number }>) => {
        if (data.op === "absent") return;
        const value = data.op === "present" ? "0000000000000001" : reply(data.op);
        port2.postMessage({ dock: 1, type: "peer-live-result", id: data.id, value });
    };
    return {
        peer,
        event(event: unknown) { port2.postMessage({ dock: 1, type: "peer-live-event", event }); },
        close() { peer.absent(); port1.close(); port2.close(); },
    };
}

export function peerEnvelopeCases(test: Register, assert: Check) {
    test("the peer accepts a binary message and discards invalid envelopes", async () => {
        const host = bridge(() => "away");
        try {
            const received: PeerEvent[] = [];
            host.peer.onMessage(value => received.push(value));
            await host.peer.present();
            const event: PeerEvent = {
                from: "alice", instance: "0000000000000002", kind: "message",
                call: "", data: Uint8Array.of(12, 34, 56),
            };
            host.event({ ...event, instance: null });
            host.event({ ...event, kind: "unknown" });
            host.event({ ...event, data: "not binary" });
            host.event(event);
            // This response follows the events on the same FIFO channel.
            assert.equal(await host.peer.status("alice"), "away");
            assert.deepEqual(received, [event]);
        } finally { host.close(); }
    });

    test("the peer checks each host reply before exposing permissions and routes", async () => {
        const instance = "0000000000000002";
        const route = { instance, local: new Uint8Array(32), remote: new Uint8Array(32) };
        let valid = false;
        const host = bridge(op => {
            if (op === "connect") return valid ? route : { instance };
            return valid ? true : "false";
        });
        try {
            const invalid = { message: "Invalid peer response from Home." };
            await assert.rejects(host.peer.receipts("alice"), invalid);
            await assert.rejects(host.peer.connect("alice"), invalid);
            valid = true;
            assert.equal(await host.peer.receipts("alice"), true);
            assert.deepEqual(await host.peer.connect("alice"), route);
        } finally { host.close(); }
    });
}
