#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
kind="${1:-all}"
if [[ $# -gt 0 ]]; then shift; fi
case "$kind" in
    all)
        status=0
        if ! bash scripts/check.sh core "$@"; then status=1; fi
        if ! bash scripts/check.sh state "$@"; then status=1; fi
        exit "$status"
        ;;
    core) exec ./scripts/swift.sh run EZChecks "$@" ;;
    state) ./scripts/swift.sh build --product ez-cli; exec ./scripts/swift.sh run EZStateChecks "$@" ;;
    services) exec ./scripts/swift.sh run EZServicesChecks "$@" ;;
    ui) exec ./scripts/swift.sh run EZUIChecks "$@" ;;
    scripts)
        if [[ $# -ne 0 ]]; then printf 'Script checks take no arguments.\n' >&2; exit 1; fi
        ./scripts/swift.sh build --product EZSurfacePreview
        flags=(-swift-version 5 -warnings-as-errors -strict-concurrency=complete
            -target "$(uname -m)-apple-macos14.0" -module-cache-path "$PWD/.build/module-cache")
        xcrun swiftc -typecheck "${flags[@]}" scripts/icon.swift
        xcrun swiftc -typecheck "${flags[@]}" scripts/build-identity.swift
        ;;
    *) printf 'Usage: bash scripts/check.sh {all|core|state|services|ui|scripts} [check arguments]\n' >&2; exit 1 ;;
esac
