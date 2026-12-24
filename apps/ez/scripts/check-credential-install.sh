#!/bin/bash
# Installer rollback uses disposable files and signature stubs, never a real Keychain.
set -euo pipefail
cd "$(dirname "$0")/.."
fixture=$(mktemp -d "${TMPDIR:-/tmp}/saul-credential-install.XXXXXX")
trap 'rm -rf "$fixture"' EXIT
mkdir -p "$fixture/scripts" "$fixture/bin" "$fixture/.build/release"
cp scripts/{build-credentials,install-credentials,signing}.sh "$fixture/scripts/"
printf new > "$fixture/.build/release/SaulCredentials"
cat > "$fixture/scripts/swift.sh" <<'BUILD'
#!/bin/bash
[[ "$1" == --credentials ]] || exit 1
if [[ "${5:-}" == --show-bin-path ]]; then printf '%s\n' "$PWD/.build/release"; fi
BUILD
cat > "$fixture/bin/security" <<'SECURITY'
#!/bin/bash
printf '  1) 1111111111111111111111111111111111111111 "Fixture Signing"\n'
SECURITY
cat > "$fixture/bin/codesign" <<'SIGN'
#!/bin/bash
case "$1" in
    -dv) printf 'TeamIdentifier=AAAAAAAAAA\n' >&2 ;;
    --verify)
        if [[ "${*: -1}" == */.upgrade.*/Saul.app && "${SAUL_TEST_VERIFY_FAIL:-0}" == 1 ]]; then
            exit 1
        fi
        ;;
esac
SIGN
cat > "$fixture/bin/ditto" <<'COPY'
#!/bin/bash
cp -R "$1" "$2"
COPY
cat > "$fixture/bin/mv" <<'MOVE'
#!/bin/bash
if [[ "$1" == */manifest.json && "${SAUL_TEST_MANIFEST_FAIL:-0}" == 1 ]]; then exit 1; fi
if [[ "$1" == */.upgrade.*/Saul.app ]]; then
    if [[ "${SAUL_TEST_RENAME_FAIL:-0}" == 1 ]]; then exit 1; fi
    if [[ "${SAUL_TEST_INTERRUPT:-0}" == 1 ]]; then kill -TERM "$PPID"; exit 1; fi
fi
exec /bin/mv "$@"
MOVE
chmod +x "$fixture/bin/"* "$fixture/scripts/swift.sh"
export PATH="$fixture/bin:$PATH"
export EZ_SIGNING_IDENTITY=1111111111111111111111111111111111111111
export SAUL_EXTENSION_ID=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
export SAUL_CREDENTIALS_DIR="$fixture/Credentials"
export SAUL_NATIVE_MANIFEST_DIR="$fixture/Manifests"
cd "$fixture"
reset_install() {
    rm -rf "$SAUL_CREDENTIALS_DIR" "$SAUL_NATIVE_MANIFEST_DIR" dist
    mkdir -p "$SAUL_CREDENTIALS_DIR/Saul.app" "$SAUL_NATIVE_MANIFEST_DIR"
    printf old > "$SAUL_CREDENTIALS_DIR/Saul.app/marker"
    printf old-manifest > "$SAUL_NATIVE_MANIFEST_DIR/com.saul.credentials.json"
}
for failure in SAUL_TEST_VERIFY_FAIL SAUL_TEST_RENAME_FAIL SAUL_TEST_MANIFEST_FAIL SAUL_TEST_INTERRUPT; do
    reset_install
    if env "$failure=1" bash scripts/install-credentials.sh > result.log 2>&1; then cat result.log; exit 1; fi
    [[ "$(cat "$SAUL_CREDENTIALS_DIR/Saul.app/marker")" == old ]]
    [[ "$(cat "$SAUL_NATIVE_MANIFEST_DIR/com.saul.credentials.json")" == old-manifest ]]
done
reset_install
rm -rf "$SAUL_CREDENTIALS_DIR/Saul.app" "$SAUL_NATIVE_MANIFEST_DIR/com.saul.credentials.json"
if SAUL_TEST_MANIFEST_FAIL=1 bash scripts/install-credentials.sh > result.log 2>&1; then exit 1; fi
[[ ! -e "$SAUL_CREDENTIALS_DIR/Saul.app" && ! -e "$SAUL_NATIVE_MANIFEST_DIR/com.saul.credentials.json" ]]
reset_install
if ! bash scripts/install-credentials.sh > result.log 2>&1; then cat result.log >&2; exit 1; fi
app="$SAUL_CREDENTIALS_DIR/Saul.app"
manifest="$SAUL_NATIVE_MANIFEST_DIR/com.saul.credentials.json"
expect_field() {
    local file="$1" key="$2" expected="$3" actual
    actual=$(plutil -extract "$key" raw -o - "$file")
    if [[ "$actual" != "$expected" ]]; then
        printf '%s: expected %s to be %s, got %s\n' "$file" "$key" "$expected" "$actual" >&2
        exit 1
    fi
}
[[ "$(cat "$app/Contents/MacOS/Saul")" == new ]]
expect_field "$app/Contents/Info.plist" CFBundleIdentifier local.saul.credentials
expect_field "$manifest" name com.saul.credentials
expect_field "$manifest" path "$app/Contents/MacOS/Saul"
expect_field "$manifest" allowed_origins.0 "chrome-extension://$SAUL_EXTENSION_ID/"
printf 'Credential installer checks passed: bundle and host identities, extension origin, rollback and activation.\n'
