#!/bin/sh
# Use the same version of esbuild as the platform. Bundle only the Teams entry points.
set -eu
platform=$(cd "${1:?supply a matching Psibase checkout}" && pwd)
cd "$(dirname "$0")/.."
client="$platform/packages/user/CommonApi/common/packages/common-lib"
"$platform/node_modules/.bin/esbuild" --bundle --platform=browser --format=esm --minify --target=es2022 --outfile=site/teams-client.js <<END
export { account, clientPlugin, dock, onlyInHome, quietField, siblingUrl } from "$client/src/index.ts";
END
