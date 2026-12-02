#!/bin/sh
set -eu
echo "=== UCODE COMPILE CHECK (imports all 12 ufi_tools.* modules) ==="
ucode -c -T -L /work/files/usr/share/ucode -L /usr/share/ucode -L /usr/lib/ucode /work/files/usr/share/ufi-tools/api.uc
echo "SYNTAX OK: api.uc (+ all imported API modules)"
ucode -c -L /work/files/usr/share/ucode -L /usr/share/ucode -L /usr/lib/ucode /work/files/usr/share/ufi-tools/www/cgi-bin/ufi-api
echo "SYNTAX OK: cgi-bin/ufi-api"
ucode -c -L /work/files/usr/share/ucode -L /usr/share/ucode -L /usr/lib/ucode /work/files/usr/libexec/ufi-tools/daemon.uc
echo "SYNTAX OK: daemon.uc"
ucode -c -L /work/files/usr/share/ucode -L /usr/share/ucode -L /usr/lib/ucode /work/tests/test_ucode.uc
echo "SYNTAX OK: test_ucode.uc"

echo "=== RUNNING OPENWRT 25.12 UCODE UNIT TESTS ==="
mkdir -p /tmp/ufi-test-data /tmp/ufi-test-run
UFI_TOOLS_DATA_DIR=/tmp/ufi-test-data UFI_TOOLS_RUN_DIR=/tmp/ufi-test-run \
    ucode -L /work/files/usr/share/ucode -L /usr/share/ucode -L /usr/lib/ucode /work/tests/test_ucode.uc
