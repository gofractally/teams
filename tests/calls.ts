// Each sandbox gets its own signed-in Teams plugin and the production
// selection validator. Only the team snapshot is synthetic. Stop at the
// route that Home would open, without requesting media or dialing Chat.
import { callPath } from "../ui/ways.ts";

type Frame = { user: string; plugin(method: "session"): Promise<{account:string}> };
type Selection = { conversation: string; mode: "voice" | "video"; peers: string[]; owner?: string };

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
            const { account } = await plugin("session");
            if (account !== user) throw Error("Wrong Teams session for this frame");
            const request = { ...selection, owner: selection.owner ?? user, team: team.id };
            const path = callPath(account, team, request);
            return { path };
        },
    };
}
