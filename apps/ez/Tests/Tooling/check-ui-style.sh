#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
fixture=$(mktemp -d)
trap 'rm -rf "$fixture"' EXIT
cat > "$fixture/View.swift" <<'SWIFT'
let palette = Color.red
Text("Example").foregroundColor(.red)
Text("Example").foregroundStyle(.primary, .blue)
Button("Example") {}.tint(.orange)
Circle().fill(.red)
Text("Example").background(.red)
Circle().stroke(.blue)
Circle().strokeBorder(.white, lineWidth: 1)
Circle().fill(DesignTokens.primary)
Text("Example").foregroundStyle(.secondary)
Text("Label").font(AppStyle.control)
    .foregroundStyle(.secondary)
Text("Label").font(AppStyle.control).foregroundColor(.secondary)
Text("Label").font(AppStyle.control).foregroundStyle(AppStyle.secondaryText)
Text("Caption").foregroundStyle(.secondary).font(AppStyle.caption)
Text("Body").font(AppStyle.body).foregroundStyle(.secondary)
SWIFT
cat > "$fixture/DesignTokens.swift" <<'SWIFT'
let exempt = Color.blue
SWIFT
check=(xcrun swift -module-cache-path .build/module-cache scripts/check-ui-style.swift)
status=0
"${check[@]}" "$fixture" > "$fixture/diagnostics" 2>&1 || status=$?
[[ "$status" == 1 ]]
for line in {1..8}; do
    grep -q "/View.swift:$line: error: Use a semantic color role" "$fixture/diagnostics"
done
for line in 11 13 15 16; do
    grep -q "/View.swift:$line: error: Use AppStyle.secondaryText" "$fixture/diagnostics"
done
[[ "$(wc -l < "$fixture/diagnostics" | tr -d '[:space:]')" == 12 ]]
printf '%s\n' 'Verified EZ UI style rule diagnostics.'
