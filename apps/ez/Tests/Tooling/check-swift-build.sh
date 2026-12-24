#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
fixture=$(mktemp -d)
trap 'rm -rf "$fixture"' EXIT
if bash scripts/check.sh unknown 2> "$fixture/error"; then exit 1; fi
[[ "$(cat "$fixture/error")" == 'Usage:'* ]]
# A failed build or path query must keep its status, even inside a conditional.
mkdir -p "$fixture/scripts"
cp scripts/preview.sh "$fixture/scripts/"
cat > "$fixture/scripts/swift.sh" <<'SH'
#!/bin/bash
if [[ -f fail-build ]]; then exit 73; fi
if [[ "$*" == 'build --show-bin-path' ]]; then exit 74; fi
SH
chmod +x "$fixture/scripts/swift.sh"
if bash "$fixture/scripts/preview.sh"; then exit 1; else result=$?; fi
[[ "$result" == 74 ]]
touch "$fixture/fail-build"
if bash "$fixture/scripts/preview.sh"; then exit 1; else result=$?; fi
[[ "$result" == 73 ]]
printf 'Verified invalid check names and preview build and discovery failures.\n'
