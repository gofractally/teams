#!/bin/sh
# Offline tests for this standalone project. Build release artifacts with PsiDE.
set -eu
cd "$(dirname "$0")"

case "${1:-}" in
    test)
        shift
        if [ "$#" = 0 ]; then
            set -- --psibase "${PSIBASE_ROOT:?Set PSIBASE_ROOT or pass --psibase /path/to/psibase}"
        fi
        python3 native/test.py "$@"
        node --test tests/*.test.cjs tests/badge.test.mjs
        ;;
    preview|preview-check)
        node tests/preview.mjs
        ;;
    *)
        echo "usage: sh build.sh test --psibase <checkout> [--psio <checkout>] | preview" >&2
        exit 2
        ;;
esac
