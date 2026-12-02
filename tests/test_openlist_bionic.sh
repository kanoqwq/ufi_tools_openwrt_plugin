#!/bin/sh
# End-to-end verification of the REAL OpenList Android ARM64 NDK binary
# (UPX-packed Go android/arm64 + Bionic linker64) running inside ufi-vroot on OpenWrt 25.12.
set -eu

APK_FILE="${APK_FILE:-/work/out/ufi-tools-1.3.3-r13.apk}"
OL_URL="https://pan.kanokano.cn/d/UFI-TOOLS-UPDATE/plugins/openlist-android-arm64.tar.gz"

apk add --allow-untrusted --no-network --no-scripts "$APK_FILE" >/dev/null
mkdir -p /etc/ufi-tools/uploads /run/ufi-tools
/usr/bin/ufi-vroot init \
    --root /opt/ufi-tools/vroot \
    --ns /run/ufi-tools/vroot.mntns \
    --shims /usr/libexec/ufi-tools/shims \
    --uploads /etc/ufi-tools/uploads

trap '/usr/bin/ufi-vroot sh --root /opt/ufi-tools/vroot --ns /run/ufi-tools/vroot.mntns "pkill -f openlist-android-arm64" >/dev/null 2>&1 || true; /usr/bin/ufi-vroot teardown --ns /run/ufi-tools/vroot.mntns >/dev/null 2>&1 || true' EXIT

echo "[1/4] Downloading, extracting, chmod 777 -Rf & running openlist-android-arm64 admin set admin..."
OUT1=$(/usr/bin/ufi-vroot sh --root /opt/ufi-tools/vroot --ns /run/ufi-tools/vroot.mntns "
set -eu
mkdir -p /data/openlist
/data/data/com.minikano.f50_sms/files/curl -fsSL '$OL_URL' -o /data/kano_openlist.tar.gz
tar -zxf /data/kano_openlist.tar.gz -C /data/openlist
rm -f /data/kano_openlist.tar.gz
chmod 777 -Rf /data/openlist
cd /data/openlist
/data/openlist/openlist-android-arm64 admin set admin
")
echo "$OUT1"
printf '%s' "$OUT1" | grep -q 'password: admin'
if printf '%s' "$OUT1" | grep -qi 'linker:'; then
    echo "FAIL: unexpected linker warning in output" >&2
    exit 1
fi

echo "[2/4] Launching openlist-android-arm64 server in background (exact OpenList plugin command)..."
/usr/bin/ufi-vroot sh --root /opt/ufi-tools/vroot --ns /run/ufi-tools/vroot.mntns \
    'cd /data/openlist && nohup /data/openlist/openlist-android-arm64 server > /sdcard/openlist_log.log 2>&1 &'

echo "[3/4] Waiting for OpenList HTTP :5244 and checking ps -ef + log..."
i=0
HTTP_CODE="000"
while [ "$i" -lt 20 ]; do
    HTTP_CODE=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:5244/ || echo 000)
    if [ "$HTTP_CODE" = "200" ]; then
        break
    fi
    sleep 1
    i=$((i + 1))
done
echo "  HTTP http://127.0.0.1:5244/ -> $HTTP_CODE"
[ "$HTTP_CODE" = "200" ]

PS_OUT=$(/usr/bin/ufi-vroot sh --root /opt/ufi-tools/vroot --ns /run/ufi-tools/vroot.mntns 'ps -ef | grep openlist | grep -v grep')
echo "  ps -ef -> $PS_OUT"
printf '%s' "$PS_OUT" | grep -q 'openlist-android-arm64'

LOG_OUT=$(/usr/bin/ufi-vroot sh --root /opt/ufi-tools/vroot --ns /run/ufi-tools/vroot.mntns 'cat /sdcard/openlist_log.log')
printf '%s' "$LOG_OUT" | grep -q '0.0.0.0:5244'

echo "[4/4] Verifying real OpenWrt / remains 100% clean..."
for p in /data /sdcard /storage /system /apex /linkerconfig; do
    if [ -e "$p" ]; then
        echo "FAIL: $p leaked onto host /" >&2
        exit 1
    fi
done

echo "=== REAL OPENLIST ANDROID-ARM64 BIONIC E2E PASSED ==="
