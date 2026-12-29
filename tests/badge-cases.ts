// Follow private notices through the Home test double and open their routes
// with the same logic as the Teams page. Fixtures cover short and long names.
//   node --test tests/badge.test.mjs (Node 22.18 or newer)
import { placeOf } from "./common/badge.ts";
import { homeStandIn } from "./common/badge-stand-in.ts";

type Notice = { title: string; text: string; path: string };
type Message = { notices: Notice[] };
type Play = {
    account: string;
    teams: { id: string }[];
    first: Message;
    then: { badge: Message }[];
    eight: Message;
};
type Ways = {
    place(search: string, teams: Play["teams"]): { team: string; open: string };
    opens(team: { channels: { id: string }[]; direct: { id: string }[] }, asked: string): string;
};
type Check = (a: unknown, b: unknown, message?: string) => void;
type Assert = { equal: Check; deepEqual: Check; ok(value: unknown, message?: string): void };
type Test = (name: string, run: () => void | Promise<void>) => void;

export function badgeCases(test: Test, assert: Assert, ways: Ways, fixture: string) {
    const { plays }: { plays: Play[] } = JSON.parse(fixture);

    /** Who bobby is in each play (carol is carol-5503 in both). */
    const BOBBY: Record<string, string> = { "alice-4821": "bobby-7302", "alexandra-whitfield-4821": "bartholomew-quince-7302" };
    const CAROL = "carol-5503";
    /** The time of the newest block Home knows: after everything here that says a time that has come. */
    const NOW = 1_800_000_500;
    /** Where the app is served, for a notice's address. */
    const TEAMS = "https://teams.example.org";

    /** The app's channel, played: it answers `badge` with `first`, and raises what a test hands `raise`. */
    const channelOf = (first: Message) => {
        const handlers = new Set<(args: unknown) => void>();
        return {
            call: async (method: string) => (assert.equal(method, "badge"), first),
            on: (event: string, handler: (args: unknown) => void) => (assert.equal(event, "badge_changed"), handlers.add(handler), () => void handlers.delete(handler)),
            raise: (said: unknown) => handlers.forEach((handler) => handler(said)),
        };
    };
    const said = (notices: Notice[]) => notices.map((notice) => [notice.title, notice.text]);

    test("the played file is two plays, each of an account of its own", () => {
        assert.deepEqual(plays.map((play) => play.account).sort(), Object.keys(BOBBY).sort());
    });

    for (const play of plays) {
        const bobby = BOBBY[play.account];
        const as = `signed in as ${play.account}: `;

        test(`${as}all notice titles and summaries are private, even when held back`, () => {
            for (const badge of [play.first, ...play.then.map(event => event.badge), play.eight]) {
                for (const notice of badge.notices) {
                    assert.equal(notice.title, "Teams");
                    assert.equal(notice.text, notice.path.includes("&open=@") ? "New direct message" : "You were mentioned");
                }
            }
        });

        test(`${as}the icon says how many conversations wait, a message from a year that has not come is held back, and only what arrives later is announced`, async () => {
            const channel = channelOf(play.first);
            const home = homeStandIn(channel, { account: play.account, notAfter: NOW });
            await home.settled();
            // THE PAGE STARTS: three conversations wait. The one from the year 2100 is counted and not listed.
            assert.equal(home.refused, undefined);
            assert.equal(home.count, 3);
            assert.deepEqual(said(home.notices), [
                ["Teams", "You were mentioned"],
                ["Teams", "New direct message"],
            ]);
            assert.deepEqual(home.announced, []);

            // CAROL WRITES TO THE PERSON: four wait, and hers is announced as new. The one from 2100 never is.
            channel.raise(play.then[0]);
            assert.equal(home.refused, undefined);
            assert.equal(home.count, 4);
            assert.deepEqual(said(home.notices), [
                ["Teams", "New direct message"],
                ["Teams", "You were mentioned"],
                ["Teams", "New direct message"],
            ]);
            assert.deepEqual(said(home.announced), [["Teams", "New direct message"]]);

            // THE PERSON SEES #plans IN TEAMS: three wait, its notice is gone, and nothing is announced for that.
            channel.raise(play.then[1]);
            assert.equal(home.refused, undefined);
            assert.equal(home.count, 3);
            assert.deepEqual(said(home.notices), [
                ["Teams", "New direct message"],
                ["Teams", "New direct message"],
            ]);
            assert.deepEqual(said(home.announced), [["Teams", "New direct message"]]);
        });

        test(`${as}eight messages from a year that has not come: the icon says nine, and no notice is listed or announced, carol's among them`, async () => {
            const home = homeStandIn(channelOf(play.eight), { account: play.account, notAfter: NOW });
            await home.settled();
            assert.equal(home.refused, undefined);
            assert.equal(home.count, 9);
            assert.deepEqual(said(home.notices), []);
            assert.deepEqual(home.announced, []);
        });

        test(`${as}a press on a notice opens the conversation it is about, in the team it is in`, () => {
            const [team] = play.teams;
            // The team as the page lists it: every conversation the notices here are about.
            const listed = {
                channels: ["general", "plans", "far-1", "far-2", "far-3", "far-4", "far-5", "far-6", "far-7"].map((id) => ({ id, name: id })),
                direct: [bobby, CAROL].map((account) => ({ id: `@${account}` })),
            };
            const opened = (notices: Notice[]) =>
                notices.map((notice) => {
                    const address = placeOf(TEAMS, notice.path);
                    assert.ok(address, `no address for ${notice.path}`);
                    const at = ways.place(new URL(address!).search, [{ id: "ffffffffffffffffffffffffffffffff" }, team]);
                    assert.equal(at.team, team.id, notice.path);
                    return ways.opens(listed, at.open);
                });
            assert.deepEqual(opened(play.first.notices), ["general", "plans", `@${bobby}`]);
            assert.deepEqual(opened(play.then[0].badge.notices), ["general", `@${CAROL}`, "plans", `@${bobby}`]);
            assert.deepEqual(opened(play.eight.notices), ["far-7", "far-6", "far-5", "far-4", "far-3", "far-2", "far-1", `@${bobby}`]);
        });
    }
}
