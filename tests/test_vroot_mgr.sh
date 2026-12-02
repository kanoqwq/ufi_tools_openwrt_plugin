#!/bin/sh
# End-to-end test of /usr/libexec/ufi-tools/vroot-mgr (info, backup, inspect, restore, clean-vroot, clean-all, security checks).
set -eu

APK_FILE="${APK_FILE:-/work/out/ufi-tools-1.3.3-r15.apk}"

echo "=== [1/7] Offline APK install & ucode compile check ==="
apk add --allow-untrusted --no-network --no-scripts "$APK_FILE" >/dev/null
ucode -c -L /usr/share/ucode -L /usr/lib/ucode /usr/libexec/ufi-tools/vroot-mgr

echo "=== [2/7] Initialize ufi-vroot & seed realistic plugin + config data ==="
mkdir -p /etc/ufi-tools/uploads /run/ufi-tools
/usr/bin/ufi-vroot init --root /opt/ufi-tools/vroot --ns /run/ufi-tools/vroot.mntns \
    --shims /usr/libexec/ufi-tools/shims --uploads /etc/ufi-tools/uploads

mkdir -p /opt/ufi-tools/vroot/data/openlist
echo '{"port":5244,"token":"demo"}' > /opt/ufi-tools/vroot/data/openlist/config.json
echo '#!/system/bin/sh
echo hello-from-boot' > /opt/ufi-tools/vroot/sdcard/ufi_tools_boot.sh
echo '{"nickname":"VrootMgrTest","login_token_enabled":"true"}' > /etc/ufi-tools/state.json
printf 'PNGDATA123456' > /etc/ufi-tools/uploads/bg-test.png
uci set ufi_tools.main.token_hash='8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918'
uci set ufi_tools.main.is_weak_token='1'
uci commit ufi_tools

echo "=== [3/7] Test vroot-mgr info ==="
INFO=$(/usr/libexec/ufi-tools/vroot-mgr info)
echo "  info => $INFO"
echo "$INFO" | grep -q '"ok": true'
echo "$INFO" | grep -q '"vroot_exists": true'
echo "$INFO" | grep -q '"vroot_safe_to_clean": true'
echo "$INFO" | grep -q '"ns_active": true'

echo "=== [4/7] Test vroot-mgr backup (full) & backup-vroot ==="
BK_FULL=$(/usr/libexec/ufi-tools/vroot-mgr backup)
echo "  backup(full) => $BK_FULL"
echo "$BK_FULL" | grep -q '"ok": true'
echo "$BK_FULL" | grep -q '"scope": "full"'
cp /tmp/ufi-tools-backup.tar.gz /tmp/saved-full.tar.gz

# Verify system_bin is excluded and required entries exist
TAR_LIST=$(tar -tzf /tmp/saved-full.tar.gz)
if echo "$TAR_LIST" | grep -q 'system_bin'; then
    echo "FAIL: system_bin should not be inside backup!" >&2
    exit 1
fi
echo "$TAR_LIST" | grep -q 'manifest.json'
echo "$TAR_LIST" | grep -q 'vroot/data/openlist/config.json'
echo "$TAR_LIST" | grep -q 'vroot/sdcard/ufi_tools_boot.sh'
echo "$TAR_LIST" | grep -q 'etc_ufi_tools/state.json'
echo "$TAR_LIST" | grep -q 'etc_ufi_tools/uploads/bg-test.png'
echo "$TAR_LIST" | grep -q 'uci_ufi_tools'

BK_VROOT=$(/usr/libexec/ufi-tools/vroot-mgr backup-vroot)
echo "  backup-vroot => $BK_VROOT"
echo "$BK_VROOT" | grep -q '"ok": true'
echo "$BK_VROOT" | grep -q '"scope": "vroot"'
if tar -tzf /tmp/ufi-tools-backup.tar.gz | grep -q 'etc_ufi_tools'; then
    echo "FAIL: backup-vroot should not include etc_ufi_tools!" >&2
    exit 1
fi

echo "=== [5/7] Test vroot-mgr inspect (valid + malicious archives) ==="
INSP_OK=$(/usr/libexec/ufi-tools/vroot-mgr inspect /tmp/saved-full.tar.gz)
echo "  inspect(valid) => $(echo "$INSP_OK" | head -c 260)..."
echo "$INSP_OK" | grep -q '"ok": true'
echo "$INSP_OK" | grep -q '"has_vroot": true'
echo "$INSP_OK" | grep -q '"has_config": true'

# Malicious archive with unauthorized top-level dir
mkdir -p /tmp/bad1/evil
echo x > /tmp/bad1/evil/pwn
tar -czf /tmp/bad-top.tar.gz -C /tmp/bad1 evil
if /usr/libexec/ufi-tools/vroot-mgr inspect /tmp/bad-top.tar.gz >/dev/null 2>&1; then
    echo "FAIL: unauthorized top-level dir must be rejected!" >&2
    exit 1
fi
echo "  inspect(bad-top) => rejected OK"

# Malicious archive with unsafe absolute symlink
mkdir -p /tmp/bad2/vroot/data
echo '{"format":"ufi-tools-backup-v1"}' > /tmp/bad2/manifest.json
ln -s /etc/shadow /tmp/bad2/vroot/data/leak
tar -czf /tmp/bad-sym.tar.gz -C /tmp/bad2 manifest.json vroot
if /usr/libexec/ufi-tools/vroot-mgr inspect /tmp/bad-sym.tar.gz >/dev/null 2>&1; then
    echo "FAIL: unsafe absolute symlink must be rejected!" >&2
    exit 1
fi
echo "  inspect(bad-symlink) => rejected OK"

echo "=== [6/7] Test safety refusal on protected dir, then clean-vroot & clean-all ==="
uci set ufi_tools.main.vroot_dir='/etc'
uci commit ufi_tools
if /usr/libexec/ufi-tools/vroot-mgr clean-vroot >/dev/null 2>&1; then
    echo "FAIL: clean-vroot MUST refuse /etc!" >&2
    exit 1
fi
[ -d /etc ] || { echo "FAIL: /etc missing!"; exit 1; }
echo "  clean-vroot(/etc) => safely refused OK"

uci set ufi_tools.main.vroot_dir='/opt/ufi-tools/vroot'
uci commit ufi_tools

CL_VR=$(/usr/libexec/ufi-tools/vroot-mgr clean-vroot)
echo "  clean-vroot => $CL_VR"
echo "$CL_VR" | grep -q '"ok": true'
[ ! -e /opt/ufi-tools/vroot ] || { echo "FAIL: vroot dir still exists!"; exit 1; }
[ ! -e /opt/ufi-tools ] || { echo "FAIL: empty /opt/ufi-tools parent still exists!"; exit 1; }
[ -f /etc/ufi-tools/state.json ] || { echo "FAIL: clean-vroot should preserve /etc/ufi-tools!"; exit 1; }

INFO_AFTER=$(/usr/libexec/ufi-tools/vroot-mgr info)
echo "  info(after clean-vroot) => $INFO_AFTER"
echo "$INFO_AFTER" | grep -q '"vroot_exists": false'

CL_ALL=$(/usr/libexec/ufi-tools/vroot-mgr clean-all)
echo "  clean-all => $CL_ALL"
echo "$CL_ALL" | grep -q '"ok": true'
[ ! -f /etc/ufi-tools/state.json ] || { echo "FAIL: clean-all should clear state.json!"; exit 1; }
if uci -q get ufi_tools.main.token_hash >/dev/null 2>&1; then
    echo "FAIL: clean-all should reset token_hash!" >&2
    exit 1
fi

echo "=== [7/7] Test vroot-mgr restore from full backup ==="
cp /tmp/saved-full.tar.gz /tmp/ufi-tools-restore.tar.gz
RST=$(/usr/libexec/ufi-tools/vroot-mgr restore /tmp/ufi-tools-restore.tar.gz)
echo "  restore => $RST"
echo "$RST" | grep -q '"ok": true'
echo "$RST" | grep -q '"restored_vroot": true'
echo "$RST" | grep -q '"restored_config": true'
echo "$RST" | grep -q '"restored_uci": true'

grep -q '"port":5244' /opt/ufi-tools/vroot/data/openlist/config.json
grep -q 'hello-from-boot' /opt/ufi-tools/vroot/sdcard/ufi_tools_boot.sh
grep -q 'VrootMgrTest' /etc/ufi-tools/state.json
grep -q 'PNGDATA123456' /etc/ufi-tools/uploads/bg-test.png
[ ! -e /tmp/ufi-tools-restore.tar.gz ] || { echo "FAIL: temp restore archive not cleaned!"; exit 1; }

echo "=== ALL VROOT-MGR BACKUP / RESTORE / CLEANUP TESTS PASSED ==="
