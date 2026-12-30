# Teams

A standalone PsiDE project for team conversations, channels, threads and direct messages. It includes the web interface, a client plugin for sealed member files and GitHub access, the terminal view, the site service and its App Store listing. The service serves files. Conversations stay in participants’ files.

## Run this checkout’s tests

Open the `gofractally/teams` checkout in PsiDE and choose **Tests** → **Run all**. From the same folder, run `psidk test .` or list cases with `psidk test . --list`. Both runners use [tests/suite.json](tests/suite.json) and the sources in this checkout. No deployment is required.

The checks cover rendering, malformed messages, call invitations, typed fields, routing and package metadata. GitHub requests use local fixtures.

## Live messages, calls and device sync

Choose **Go live** in a direct conversation to send temporary messages or share audio. Both participants start muted. TeamsWire v3 uses a 16-byte session ID, authenticated device routes and optional read receipts. See [Live sessions](LIVE.md).

Home can sync private drafts, read positions and recently viewed messages between unlocked devices on the same account and chain. See [Device sync](SYNC.md). The full conversation history and membership remain in Files. Home receives generic notifications for direct messages and mentions. Open Teams to view their contents.

Use a Home and Supervisor build with packed PSSZ, live peers and device sync. Run the three multi-user suites in tests with the matching browser runner. The device and peer suites exercise two devices, isolation, invitations, audio and receipts. For the native tests run `python3 tests/native-check.py --psibase PATH_TO_PSIBASE --psio PATH_TO_PSIO` with the revisions described by the runner.

**Native prerequisite** — Even with `--source`, the runner needs Psinet’s `tools/native-workspace.py` and `tools/app-deps.py`. For a standalone clone, pass `--psinet /path/to/psinet` unless Psibase is checked out at `psinet/psibase`. By default it reads the exact provider commits from the local Psinet mirrors. To supply the libraries yourself, use `--source DIR` with a directory of CID folders or a project containing `libraries/`. Pin verification runs in a temporary cache using `psidk` on PATH or `--psidk /path/to/psidk`.

## Voice and video calls

In a direct message or channel, choose **Voice call** or **Video call**. A channel lets you select up to three other team members. Review their accounts and choose **Open Chat**. Chat asks for confirmation before starting a call or creating a group for multiple participants. The group is a separate Chat conversation. Nobody else in the channel is invited.

Teams rechecks membership and the signed-in account through its existing client plugin before using Home to open Chat. The route carries the caller, the selected accounts and the voice or video choice. Team names, channel identifiers and message contents stay in Teams. Closing the chooser or changing accounts cancels a pending handoff. Chat handles device access, ringing, answering, muting and hanging up. Use a compatible Chat installation in Home for everyone on the call. A call invitation does not grant access to a team.

Run `node tests/calls.mts` with Playwright or playwright-core installed to check the desktop and mobile flows using a simulated dock. The test intercepts page requests locally and uses no camera or microphone.

Use `tests/calls.users.json` with PsiDE's multi-user test runner. Each of three isolated frames checks its signed-in plugin identity before using the production route builder. These 12 checks cover valid handoffs, restricted rooms and stale or invalid selections using a sample roster. They stop before launching Chat. The Chat project has complementary call and media tests.

## Message checks

Home supplies the shared Civility and Veil clients under `/common/`. The plugin checks outgoing text before sending. If Civility flags the wording, **Reconsider** keeps the draft and **Send anyway** continues. If Civility is unavailable, the user gets a notice. Veil requires a successful check before an image can be sent. Readers apply their own text and image preferences on display.

The warning estimates which of three illustrative settings would filter a message. It measures no actual recipients. The choice expires after a minute.

These are personal client settings. They do not enforce a network posting policy. If you choose a remote Civility model, checked text can reach that provider, including private messages.

## Run in PsiDE

Use PsiDE with the **units** SDK installed. In **My projects**, choose **Open from GitHub**, enter `gofractally/teams` on `main` and choose **Clone with Git**. You can also open this folder or clone **Teams**. Choose **Run in Home → Build & run in Home**. The first run includes two Rust compilations for each output and takes several minutes. Use **Build log** to follow the compiler. The signed-in development account is `deskdev`.

The service, plugin, live message schema and member files all use `@teams`. Keep this identity when upgrading an existing Teams installation so members retain access to their team files and invitations. Use test data on a local chain for development.

### Build from the terminal

Install the [PsiSDK](https://github.com/gofractally/psisdk) matching [pside.lock](pside.lock) and put `psidk` on your PATH. From this directory, choose a fresh output path outside the checkout.

```sh
psidk deps check .
psidk test .
psidk build . --profile release --out ../teams-release
psidk verify ../teams-release --report json
```

The lock selects the bundled compiler. The project uses neither a separate Cargo checkout nor a package registry at build time. The release contains the exact source, service, schema, plugin, terminal module, UI and store files. The checked-in `schema.bin` files describe two external data interfaces. `site/message-schema` is the published TeamsWire definition for this app account. Update these data files when changing those interfaces. No compiled application Wasm is checked in.

## GitHub commits

In Teams, select **GitHub commits** and enter one `owner/repository`. The client plugin asks the GitHub app in Home for access to that repository. If needed, review the read request in the GitHub app. The private panel lets you select a branch and displays up to five recent commits. It makes no channel posts or writes to the repository. Closing the panel dismisses the results. To revoke a grant, use the GitHub app.

This optional feature requires a compatible `@github` provider and Vault in the same Home session. On a development network, install the GitHub app with Home, Supervisor and Vault versions that support brokered access. If offered, select public read access for a public repository. Private access requires a connection configured in Vault. The isolated UI test uses a simulated provider to exercise approval, denial, account changes, branch selection, revocation and missing-provider behavior. Never enter credentials into Teams.

## Repository boundaries

- `app.toml` declares the account, build targets and site policy. `pside.lock` pins the SDK.
- `ui/` contains the typed application. `site/` contains the web page, static assets and PSSZ message schema. `appstore/`, `profile.json` and `terms-of-service.md` supply the listing.
- `rust/` includes application and platform interface sources. `rust/SOURCES.json` records origins and hashes at extraction. The GitHub reader uses a small typed subset of the provider’s API.
- `tests/` contains the standalone tests. No live GitHub repository, personal tokens or production credentials are needed.

The project is derived from the Teams package in gofractally/psibase at dcea9c728f779e3fd1c2b515b4c639d3470f5dba. The runtime in `site/teams-client.js` supplies the packed CommonApi interface missing from the pinned compiler. To rebuild it use `tools/build-client.sh` with the matching Psibase tree. Preserve LICENSE when redistributing.
