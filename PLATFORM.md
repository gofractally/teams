# Psibase integration

The hosted package uses @teams. The standalone example uses @teamlab. The hosted service, account-specific API, listing and integration tests live in platform/. Shared site assets and client code are used through both entry points.

Edit and commit all app changes in this repository. Use PsiDE for the standalone build and tests. Run workspace-specific tests through the linked package in Psibase. Files in platform/ rely on those workspace paths and dependencies. When changing shared behavior, run both test suites before updating the Psibase pin.
