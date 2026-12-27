# Teams Lab

A standalone PsiDE project for team conversations, channels, threads and direct messages. It includes the web interface, a client plugin for sealed member files and GitHub access, the terminal view, the site service and its App Store listing. The service serves files. Conversations stay in participants’ files.

## Run this checkout’s tests

In a version of PsiDE with the **Tests** view, choose **Open from GitHub** and enter **gofractally/teams**. On Mac, choose **Clone with Git**. From the editor, open **Tests**, select this checkout under **Workspace** and choose **Run all**. Choose **Discover** to run an individual suite or case. PsiDE reads [the test manifest](tests/pside.json) and the tests from this checkout. No example bundle or deployment is required.

The 96 checks cover rendering, malformed messages, typed fields, routing, package metadata and unread badges. GitHub requests use local fixtures.

### Unread conversations

A direct message or channel mention adds that conversation to the icon count. Unread channel talk without a mention appears inside Teams. Opening a notice takes you to its team and conversation. The client plugin keeps each account’s reading positions on this device. The page and terminal mark messages as read when their conversation is shown. On a narrow screen, the conversation stays unread behind the list or an open thread.

The Home icon requires a Home build that displays plugin badges. Seven tests use the same badge follower as Home with a simulated session. They replay [the badge messages](tests/data/badge-played.json) checked by the Rust plugin test. The two files under `tests/common/` are test inputs from Psibase CommonApi at the pinned revision. The native runner checks their bytes against that revision.

### Test from the terminal

Run the same 96 checks on Node 22.18 or newer, or use either PsiDE browser engine.

```sh
node --test tests/*.test.cjs tests/badge.test.mjs
clpsi pside test . --browser chromium
clpsi pside test . --browser webkit
```

For the 59 Rust tests, install Rust 1.100.0 and Python 3.12 or newer. Supply a Psibase Git checkout containing the revision below and its initialized PSIO submodule, or pass `--psio` with a separate checkout. [The native runner](native/test.py) stages the pinned SDK and workspace in a temporary folder, then replaces the application sources and tests with this checkout. Cargo uses the workspace lock. With cached dependencies, set `CARGO_NET_OFFLINE=true` to run offline.

```sh
python3 native/test.py --psibase /path/to/psibase
# Run Rust and Node together
sh build.sh test --psibase /path/to/psibase
```

The standalone checkout keeps the upstream test paths `tests/badge.test.mjs`, `tests/preview.mjs` and `data/mock.js`. Node and PsiDE share the badge cases in `tests/badge-cases.ts`. The preview uses the fixtures under `tests/preview-parts/`, so it needs no local TLS server. None of these fixtures ship in the site.

With Playwright Core and its browsers installed, walk the wide and narrow layouts using simulated team data. Playwright serves local files directly and prints the screenshot directory. Set `PLAYWRIGHT` to a folder containing `node_modules/playwright-core` if the preview uses an installation outside this project. The separate GitHub check uses the local Playwright installation.

```sh
ENGINE=chromium sh build.sh preview
ENGINE=webkit sh build.sh preview
node tests/github.mjs
```

## Run in PsiDE

Use the Apple silicon Mac build that includes the **units-v1** compiler. In **My projects**, choose **Open from GitHub**, enter `gofractally/teams` on `main` and choose **Clone with Git**. You can also open this folder or clone **Teams Lab**. Choose **Run in Home → Build & run in Home**. The first run includes two Rust compilations for each output and takes several minutes. Use **Build log** to follow the compiler. The signed-in development account is `deskdev`.

This copy targets `@teamlab` so it can coexist with the network package at `@teams`. Its plugin interface and live message schema use the same isolated identity. Messages and invitations from the original app do not automatically migrate. Do not point a development build at a production account. Use test data on the local chain.

### Build from the terminal

From this project directory, set `APP` to the installed PsiDE.app path. Build into a fresh sibling directory.

```sh
R="$APP/Contents/Resources"
"$R/runtime/node" "$R/lib/PsiDE/pside.mjs" build . --clean --out ../teams-release
"$R/runtime/node" "$R/lib/PsiDE/pside.mjs" verify ../teams-release --report json
```

The lock selects the bundled compiler. The project uses neither a separate Cargo checkout nor a package registry at build time. The release contains the exact source, service, schema, plugin, terminal module, UI and store files. The checked-in `schema.bin` files describe two external data interfaces. `site/message-schema` is the published TeamsWire definition for this app account. Update these data files when changing those interfaces. No compiled application Wasm is checked in.

## GitHub commits

In Teams, select **GitHub commits** and enter one `owner/repository`. The client plugin asks the GitHub app in Home for access to that repository. If needed, review the read request in the GitHub app. The private panel lets you select a branch and displays up to five recent commits. It makes no channel posts or writes to the repository. Closing the panel dismisses the results. To revoke a grant, use the GitHub app.

This optional feature requires a compatible `@github` provider and Vault in the same Home session. On a development network, install the GitHub app with Home, Supervisor and Vault versions that support brokered access. If offered, select public read access for a public repository. Private access requires a connection configured in Vault. The isolated UI test uses a simulated provider to exercise approval, denial, account changes, branch selection, revocation and missing-provider behavior. Never enter credentials into Teams.

## Repository boundaries

- `pside.json` orders the Rust crates and their dependencies. `pside.lock` pins the compiler. `psibase.json` declares the local account and site policy.
- `site/` contains the plain web app and Home integration. `appstore/`, `profile.json` and `terms-of-service.md` supply the listing.
- `rust/` includes application and platform interface sources. `rust/SOURCES.json` records origins and hashes at extraction. The GitHub reader uses a small typed subset of the provider’s API.
- `tests/` contains the standalone tests. No live GitHub repository, personal tokens or production credentials are needed.

The project is derived from the Teams package in gofractally/psibase at dcea9c728f779e3fd1c2b515b4c639d3470f5dba. The unread badge changes are adapted from [Psibase PR 2808](https://github.com/gofractally/psibase/pull/2808) at `74fc0124f9`. The project uses the integrated Teams version without the experimental DeviceStore changes. Preserve LICENSE when redistributing.
