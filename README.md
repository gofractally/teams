# Teams Lab

A standalone PsiDE project for team conversations, channels, threads and direct messages. It includes the web interface, a client plugin for sealed member files and GitHub access, the terminal view, the site service and its App Store listing. The service serves files. Conversations stay in participants’ files.

## Run this checkout’s tests

Open the `gofractally/teams` checkout in PsiDE and choose **Tests** → **Run all**. From the same folder, run `psidk test .` or list cases with `psidk test . --list`. Both runners use [tests/suite.json](tests/suite.json) and the sources in this checkout. No deployment is required.

The 80 checks cover rendering, malformed messages, typed fields, routing and package metadata. GitHub requests use local fixtures.

## Run in PsiDE

Use the Apple silicon Mac build that includes the **units-v1** compiler. In **My projects**, choose **Open from GitHub**, enter `gofractally/teams` on `main` and choose **Clone with Git**. You can also open this folder or clone **Teams Lab**. Choose **Run in Home → Build & run in Home**. The first run includes two Rust compilations for each output and takes several minutes. Use **Build log** to follow the compiler. The signed-in development account is `deskdev`.

This copy targets `@teamlab` so it can coexist with the network package at `@teams`. Its plugin interface and live message schema use the same isolated identity. Messages and invitations from the original app do not automatically migrate. Do not point a development build at a production account. Use test data on the local chain.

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
- `site/` contains the plain web app and Home integration. `appstore/`, `profile.json` and `terms-of-service.md` supply the listing.
- `rust/` includes application and platform interface sources. `rust/SOURCES.json` records origins and hashes at extraction. The GitHub reader uses a small typed subset of the provider’s API.
- `tests/` contains the standalone tests. No live GitHub repository, personal tokens or production credentials are needed.

The project is derived from the Teams package in gofractally/psibase at dcea9c728f779e3fd1c2b515b4c639d3470f5dba. It uses the integrated Teams version without the experimental DeviceStore changes. Preserve LICENSE when redistributing.
