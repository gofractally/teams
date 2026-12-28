// Each sandbox gets its own signed-in Teams plugin and the production
// selection validator. Only the team snapshot is synthetic. Stop at the
// route that Home would open, without requesting media or dialing Chat.
import "../site/js/ways.js";

type Frame = { user: string; plugin(method: string): Promise<unknown> };
type Selection = { conversation: string; mode: "voice" | "video"; peers: string[]; owner?: string };

declare global {
    interface Window {
        TeamsWays: {
            callPath(owner: string, team: object, request: Selection & { owner: string; team: string }): string;
        };
    }
}

export default function calls({ user, plugin }: Frame) {
    const members = ["alice", "bob", "carol"];
    const team = {
        id: "studio",
        people: members.map((account) => ({ account })),
        direct: members.filter((name) => name !== user),
        channels: [{ id: "general" }, { id: "restricted", members: ["alice", "bob"] }],
    };
    return {
        async route(selection: Selection) {
            const { account } = await plugin("session") as { account: string };
            if (account !== user) throw Error("Wrong Teams session for this frame");
            const request = { ...selection, owner: selection.owner ?? user, team: team.id };
            const path = window.TeamsWays.callPath(account, team, request);
            return { path };
        },
    };
}
