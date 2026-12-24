#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "${1:-}" == --credentials ]]; then
    cd ../../native/credentials
    shift
fi
export CLANG_MODULE_CACHE_PATH="$PWD/.build/module-cache"
export SWIFTPM_MODULECACHE_OVERRIDE="$PWD/.build/module-cache"
command="$1"
shift
flags=(--cache-path "$PWD/.build/cache")
case "$command" in
    build|run|test) flags+=(-Xswiftc -warnings-as-errors -Xswiftc -strict-concurrency=complete) ;;
esac
# Match swiftc's active SDK for the three AppKit fixtures. Swift Build can stamp
# the deployment target as the SDK, changing focus, Return and alert behavior.
case "$command ${1:-} ${2:-}" in
    "run EZUIChecks "*|"run EZServicesChecks "*|"build --product EZSurfacePreview")
        sdk=$(xcrun --sdk macosx --show-sdk-version)
        flags+=(-Xlinker -platform_version -Xlinker macos -Xlinker 14.0 -Xlinker "$sdk") ;;
esac
# Nested sandbox-exec fails inside some agent sandboxes. This only disables
# SwiftPM's manifest sandbox; the outer execution sandbox remains enforced.
if [[ "${EZ_SWIFTPM_DISABLE_SANDBOX:-0}" == 1 ]]; then flags+=(--disable-sandbox); fi
exec swift "$command" "${flags[@]}" "$@"
