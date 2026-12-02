#!/bin/sh
# Live Linux Mount Namespace integration test suite for ufi-vroot.
set -eu

BIN="${1:-/mnt/d/Git/ufi_tools_openwrt_plugin/vroot/target/x86_64-unknown-linux-musl/release/ufi-vroot}"
SHIMS="${2:-/mnt/d/Git/ufi_tools_openwrt_plugin/files/usr/libexec/ufi-tools/shims}"
TMP_BASE="/tmp/ufi-vroot-suite.$$"
HOST_VROOT="$TMP_BASE/vroot"
HOST_UPLOADS="$TMP_BASE/uploads"
NS_PATH="$TMP_BASE/vroot.mntns"

cleanup() {
    "$BIN" teardown --ns "$NS_PATH" >/dev/null 2>&1 || true
    rm -rf "$TMP_BASE"
}
trap cleanup EXIT

mkdir -p "$HOST_UPLOADS"
echo "sample-img" > "$HOST_UPLOADS/bg.txt"

echo "[TEST 1] init & status"
"$BIN" init --root "$HOST_VROOT" --ns "$NS_PATH" --shims "$SHIMS" --uploads "$HOST_UPLOADS"
ST=$("$BIN" status --root "$HOST_VROOT" --ns "$NS_PATH")
echo "  status=$ST"
printf '%s' "$ST" | grep -q '"active":true'
printf '%s' "$ST" | grep -q '"host_root_clean":true'

echo "[TEST 2] virtual /data, /sdcard, /storage/emulated/0, app filesDir & uploads symlink"
OUT=$("$BIN" sh --root "$HOST_VROOT" --ns "$NS_PATH" '
set -eu
echo "data-ok" > /data/local/tmp/p1.txt
echo "adb-ok" > /data/adb/p2.txt
echo "sd-ok" > /sdcard/p3.txt
[ "$(cat /storage/emulated/0/p3.txt)" = "sd-ok" ]
[ "$(cat /storage/self/primary/p3.txt)" = "sd-ok" ]
echo "app-ok" > /data/data/com.minikano.f50_sms/files/p4.txt
[ "$(cat /data/user/0/com.minikano.f50_sms/files/p4.txt)" = "app-ok" ]
[ "$(cat /data/data/com.minikano.f50_sms/files/uploads/bg.txt)" = "sample-img" ]
echo "VPATHS_OK"
')
echo "  out=$OUT"
[ "$OUT" = "VPATHS_OK" ]

echo "[TEST 3] persistence on host vroot & host / stays 100% clean"
[ "$(cat "$HOST_VROOT/data/local/tmp/p1.txt")" = "data-ok" ]
[ "$(cat "$HOST_VROOT/sdcard/p3.txt")" = "sd-ok" ]
for p in /data /sdcard /storage /system; do
    if [ -e "$p" ]; then
        echo "FAIL: $p leaked onto host /" >&2
        exit 1
    fi
done

echo "[TEST 4] Android shims (#!/system/bin/sh, getprop/setprop, su -c, sha256)"
OUT4=$("$BIN" sh --root "$HOST_VROOT" --ns "$NS_PATH" '
set -eu
printf "#!/system/bin/sh\nsetprop custom.plugin.key hello123\ngetprop custom.plugin.key\n" > /sdcard/test_shim.sh
chmod +x /sdcard/test_shim.sh
V1=$(/sdcard/test_shim.sh)
V2=$(su -c "echo SU_OK")
[ "$V1" = "hello123" ]
[ "$V2" = "SU_OK" ]
echo "SHIMS_OK"
')
echo "  out=$OUT4"
[ "$OUT4" = "SHIMS_OK" ]

echo "[TEST 5] background daemon survives shell exit inside virtual mount namespace"
"$BIN" sh --root "$HOST_VROOT" --ns "$NS_PATH" '
nohup sh -c "sleep 0.2; echo BG_ALIVE > /sdcard/bg_out.txt" >/dev/null 2>&1 &
echo LAUNCHED
'
sleep 0.5
[ "$(cat "$HOST_VROOT/sdcard/bg_out.txt")" = "BG_ALIVE" ]
echo "  bg_out=$(cat "$HOST_VROOT/sdcard/bg_out.txt")"

echo "[TEST 6] foreground timeout enforces SIGKILL on process group (rc=124)"
set +e
"$BIN" sh --root "$HOST_VROOT" --ns "$NS_PATH" --timeout 300 'sleep 5' >/dev/null 2>&1
RC=$?
set -e
echo "  timeout_rc=$RC"
[ "$RC" = "124" ]

echo "[TEST 7] teardown unmounts pinned namespace"
"$BIN" teardown --ns "$NS_PATH"
ST2=$("$BIN" status --root "$HOST_VROOT" --ns "$NS_PATH")
echo "  after_teardown=$ST2"
printf '%s' "$ST2" | grep -q '"active":false'

echo "=== ALL 7 UFI-VROOT INTEGRATION TESTS PASSED ==="
