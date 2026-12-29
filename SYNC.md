# Teams on multiple devices

Sign in to the same account on the same chain and unlock Vault on both devices. Leave Home open on each. Supervisor discovers that account’s other devices and transfers changed rows directly over WebRTC. Teams can stay closed. A draft written offline reaches another device when both Homes are connected. Until then, deleting local storage may lose that draft.

## Storage format

Teams uses fixed 16-byte team, line and picture identifiers and typed retention events. The plugin also reads existing version 1 records under the same Teams account, preserving the original context when opening them. Reads leave Files unchanged. Edits write the changed part in the current format. Older clients cannot read those new parts, so update all devices before editing.

The plugin scans table key ranges in bounded pages, checks the prefix, order and row key, and reads sealed values in place. It keeps the previous local writer row for conditional writes and decrypts individual records for display.

## What travels

| Supervisor table | Unit | What happens during a conflict |
| --- | --- | --- |
| `shared/v1/Draft` | One unfinished message per conversation | Supervisor resolves concurrent edits by its row version and writer ordering. Clearing a draft sends a deletion. |
| `shared/v1/Read` | One set of per-author timestamps per conversation and writer | Each device keeps its own row. Teams takes the furthest timestamp per author across those rows. Two tabs on one device use conditional writes. |
| `shared/v1/Recent` | One previously displayed channel or direct message per line ID | A changed line replaces its prior version. The next complete view from Files reconciles the cache. |
| `shared/v1/Profile` | Digest of the sealed Files profile | Invalidate the warm team and bookmark list. Reopen the trusted record in Files on demand. |

The random seed in the private `Writer` table stays local. The shared read key includes a per-conversation discriminator derived from that seed so offline reads on two devices can coexist. The profile digest carries no membership or key material. Each personal content payload is PSSZ sealed under the signed-in account’s Teams Vault scope, with a fresh salt and the table and primary key bound to the seal. The keys use digests of the account, team and conversation. Row sizes, repeated keys and timing remain observable to the local storage host.

Only a Teams view can ask the plugin to open private content. A running plugin receives `shared_changed` after commit, drops affected in-memory indexes and emits `changed(team)` or `teams_changed`. That notification cannot unlock Vault. The next view read obtains the new value.

## Authority and retention

Files authenticates the owners of team files. Team enrollment, invitations, saved messages, edits, reactions and the canonical conversation history continue to live there. Live session state, microphone access, team keys, direct-message keys, Files permissions and GitHub grants are never written to the shared tables. The authenticated cache can show old messages. It cannot authorize sending, carry membership to a different account or join a call.

The normal `lines` call remembers the displayed projection after a complete Files read, up to the latest 500 displayed lines per conversation. A single line larger than 512 KiB is omitted from the cache. Picture descriptors travel with the line. Picture files remain in Files. The plugin honors the last known retention limit even when offline. It learns policy changes when it next reads Files. Expired records disappear from the view, and the next reconciliation removes stale rows. Offline devices may retain encrypted bytes until they reconnect. Drafts have a 64 KiB limit.

The `cached_lines` and `cached_unread` calls read personal history by team ID and channel name or `@peer`. They work without a live Files service. Discovery of teams on a fresh device still requires Files. A cold device with only replicated rows cannot impersonate a team member.

## Verification

[The Home scenario](tests/devices.users.json) starts Alice’s phone offline. Two sealed rows come from a native test in which Bob actually sends a channel message and a DM through Files. The test fixture contains only disposable test Vault responses for Alice’s personal scope. The Mac creates a draft through the compiled plugin and closes Teams. The phone reconnects and both Homes report sync while their plugins are unloaded. Only then does the phone open Teams. Reading a DM and deleting a draft propagate back to the running Mac. The channel remains unread. Carol receives zero introductions, zero rows and no Teams content.

[Native device tests](rust/teams-client-plugin/tests/devices.rs) exercise real application keys and the Files host simulation, including independently written positions, corrupt ciphertext, draft pagination, locked Vault, expiry and denial of writes from replicated data. Setting `TEAMS_TEST_CAPTURE=1` and running the captured display test with Cargo’s `--nocapture` prints fresh disposable fixture rows and corresponding public key, context and decapsulation response. The random team and message IDs must match the scenario’s calls and assertions.

Run both test paths using the commands in [README](README.md). For peer communication and media tests see [Live chat and audio](LIVE.md).
