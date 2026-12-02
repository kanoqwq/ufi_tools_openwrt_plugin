#!/bin/sh
# End-to-end test inside an OpenWrt 25.12 arm64 container:
#   1. apk add --allow-untrusted ufi-tools-1.3.3-r1.apk
#   2. Initialize aarch64 ufi-vroot virtual mount namespace
#   3. Launch live uhttpd on :2333 and verify unauthenticated, authenticated (KanoAuth),
#      plugin storage, scheduled task, and /api/root_shell vroot isolation over HTTP
#   4. Clean apk del ufi-tools
set -eu

APK_FILE="${APK_FILE:-/work/out/ufi-tools-1.3.3-r15.apk}"

echo "[1/5] Checking APK metadata & installing via apk add --allow-untrusted..."
apk add --allow-untrusted --no-network --no-scripts "$APK_FILE"
apk info ufi-tools | head -n 5

echo "[2/5] Verifying installed files & initializing aarch64 ufi-vroot..."
mkdir -p /etc/ufi-tools/uploads /run/ufi-tools
/usr/bin/ufi-vroot init \
    --root /opt/ufi-tools/vroot \
    --ns /run/ufi-tools/vroot.mntns \
    --shims /usr/libexec/ufi-tools/shims \
    --uploads /etc/ufi-tools/uploads
/usr/bin/ufi-vroot status --root /opt/ufi-tools/vroot --ns /run/ufi-tools/vroot.mntns

echo "[3/5] Starting live HTTP server on 127.0.0.1:2333..."
if [ -f /usr/lib/uhttpd_ucode.so ]; then
    uhttpd -f -h /usr/share/ufi-tools/www -I index.html -D \
        -o /api -O /usr/share/ufi-tools/api.uc \
        -t 120 -p 127.0.0.1:2333 &
else
    /usr/bin/ufi-vroot httpd \
        --listen 127.0.0.1:2333 \
        --www /usr/share/ufi-tools/www \
        --cgi /usr/share/ufi-tools/www/cgi-bin/ufi-api \
        --api-prefix /api &
fi
HTTPD_PID=$!
trap 'kill "$HTTPD_PID" 2>/dev/null || true; /usr/bin/ufi-vroot teardown --ns /run/ufi-tools/vroot.mntns 2>/dev/null || true' EXIT
sleep 1

echo "[4/5] Running live HTTP API assertions..."
# Static frontend
HTML_CODE=$(curl -sS -o /dev/null -w '%{http_code}' http://127.0.0.1:2333/)
echo "  GET / -> HTTP $HTML_CODE"
[ "$HTML_CODE" = "200" ]

# Public whitelisted APIs
VER=$(curl -fsS http://127.0.0.1:2333/api/version_info)
echo "  GET /api/version_info -> $VER"
printf '%s' "$VER" | grep -Eq '"app_ver":[ ]*"1\.3\.3_OpenWrt"'

NEED=$(curl -fsS http://127.0.0.1:2333/api/need_token)
echo "  GET /api/need_token -> $NEED"
printf '%s' "$NEED" | grep -Eq '"need_token":[ ]*true'

# Verify LuCI rmempty regression: omitting token_enabled from UCI must still default to need_token: true
# even if state.json previously had login_token_enabled="false"!
uci set ufi_tools.main.token_enabled='0' && uci commit ufi_tools
curl -fsS http://127.0.0.1:2333/api/need_token | grep -Eq '"need_token":[ ]*false'
uci delete ufi_tools.main.token_enabled && uci commit ufi_tools
curl -fsS http://127.0.0.1:2333/api/need_token | grep -Eq '"need_token":[ ]*true'
uci set ufi_tools.main.token_enabled='1' && uci commit ufi_tools

# Verify UCI token_hash immediately takes effect on live auth without daemon restart
NEW_HASH=$(printf '%s' 'kano2026' | sha256sum | awk '{print $1}')
uci set ufi_tools.main.token_hash="$NEW_HASH"
uci set ufi_tools.main.is_weak_token='0'
uci commit ufi_tools
TS_NOW=$(ucode -e 'print(time() * 1000)')
SIG_WEAK=$(ucode -e 'import * as auth from "ufi_tools.auth"; print(auth.compute_kano_sign(auth.REQUEST_SECRET_KEY, "minikanoGET/api/is_weak_token" + ARGV[0]));' -- "$TS_NOW")
# Old admin token must now be rejected (401)
OLD_CODE=$(curl -sS -o /dev/null -w '%{http_code}' -H "kano-t: $TS_NOW" -H "kano-sign: $SIG_WEAK" -H "Authorization: $(printf '%s' 'admin' | sha256sum | awk '{print $1}')" http://127.0.0.1:2333/api/is_weak_token)
[ "$OLD_CODE" = "401" ]
# New UCI token_hash must succeed immediately (200)
curl -fsS -H "kano-t: $TS_NOW" -H "kano-sign: $SIG_WEAK" -H "Authorization: $NEW_HASH" http://127.0.0.1:2333/api/is_weak_token | grep -Eq '"is_weak_token":[ ]*false'
uci delete ufi_tools.main.token_hash
uci delete ufi_tools.main.is_weak_token
uci commit ufi_tools
rm -f /etc/ufi-tools/state.json

# Protected API without auth must return 401
UNAUTH=$(curl -sS -o /dev/null -w '%{http_code}' http://127.0.0.1:2333/api/baseDeviceInfo)
echo "  GET /api/baseDeviceInfo (no auth) -> HTTP $UNAUTH"
[ "$UNAUTH" = "401" ]

# Helper to compute KanoAuth headers in ucode
sign_headers() {
    ucode -e "
        import * as auth from 'ufi_tools.auth';
        import * as hash from 'ufi_tools.hash';
        let ts = '' + (time() * 1000);
        let raw = 'minikano' + ARGV[0] + ARGV[1] + ts;
        let sig = auth.compute_kano_sign(auth.REQUEST_SECRET_KEY, raw);
        let tok = hash.sha256('admin');
        print(ts + ' ' + sig + ' ' + tok);
    " -- "$1" "$2"
}

# Authenticated GET /api/baseDeviceInfo
set -- $(sign_headers GET /api/baseDeviceInfo)
DEV=$(curl -fsS -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" http://127.0.0.1:2333/api/baseDeviceInfo)
echo "  GET /api/baseDeviceInfo (auth) -> $(printf '%s' "$DEV" | cut -c1-140)..."
printf '%s' "$DEV" | grep -q '"memInfo":'
printf '%s' "$DEV" | grep -q '"cpuFreqInfo":'
# Verify boot_time > 0, no fake SD card, and string network_provider
printf '%s' "$DEV" | ucode -e '
    import { stdin } from "fs";
    let d = json(stdin.read("all"));
    if (!(d.boot_time > 0)) die("boot_time must be > 0, got " + d.boot_time);
    if (d.external_total_storage != null) die("external_total_storage should be null without SD card, got " + d.external_total_storage);
    if (type(d.network_provider) != "string") die("network_provider must be string, got " + type(d.network_provider));
    if (type(d.network_type) != "string") die("network_type must be string, got " + type(d.network_type));
'

# Verify /api/get_sms parses ONLY $POOL/msg/<id> and ignores $POOL/storage & $POOL/next_id!
mkdir -p /etc/mu300/sms/msg /etc/mu300/sms/sim1/msg
printf 'SM 0 40 1796206072\n' > /etc/mu300/sms/storage
printf '21\n' > /etc/mu300/sms/next_id
printf 'id: 000001\ndir: mt\nstatus: unread\nfrom: 10086\nscts: 26/12/02,18:07:52+32\nreceived: 1796206072\n\n您好，欢迎使用OpenWrt短信\n' > /etc/mu300/sms/msg/000001
printf 'id: 000002\ndir: mo\nstatus: sent\nto: 10010\nscts: 26/12/02,18:08:00+32\nreceived: 1796206080\n\nSIM2发送测试\n' > /etc/mu300/sms/sim1/msg/000002
set -- $(sign_headers GET /api/get_sms)
SMS_JSON=$(curl -fsS -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" "http://127.0.0.1:2333/api/get_sms?page=1&count=20")
echo "  GET /api/get_sms -> $SMS_JSON"
printf '%s' "$SMS_JSON" | ucode -e '
    import { stdin } from "fs";
    let r = json(stdin.read("all"));
    if (length(r.data) != 2) die("expected 2 real SMS, got " + length(r.data));
    if (r.data[0].number != "10010" || r.data[0].sim_slot != 1 || r.data[0].tag != "2") die("bad SIM2 MO SMS: " + sprintf("%J", r.data[0]));
    if (b64dec(r.data[0].content) != "SIM2发送测试") die("bad SIM2 SMS body");
    if (r.data[1].number != "10086" || r.data[1].sim_slot != 0 || r.data[1].tag != "1") die("bad SIM1 MT SMS: " + sprintf("%J", r.data[1]));
    if (b64dec(r.data[1].content) != "您好，欢迎使用OpenWrt短信") die("bad SIM1 SMS body");
'

# Authenticated POST /api/set_custom_head + GET /api/get_custom_head
set -- $(sign_headers POST /api/set_custom_head)
curl -fsS -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    -d '{"text":"<script>console.log(\"plugin-ok\")</script>"}' http://127.0.0.1:2333/api/set_custom_head | grep -Eq '"result":[ ]*"success"'
HEAD_TXT=$(curl -fsS http://127.0.0.1:2333/api/get_custom_head)
echo "  GET /api/get_custom_head -> $HEAD_TXT"
printf '%s' "$HEAD_TXT" | grep -q 'plugin-ok'

# Authenticated POST /api/set_theme + public GET /api/get_theme
set -- $(sign_headers POST /api/set_theme)
curl -fsS -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    -d '{"backgroundUrl":"","opacity":"0.85","themeColor":"#2288ff"}' http://127.0.0.1:2333/api/set_theme | grep -Eq '"result":[ ]*"success"'
THEME=$(curl -fsS http://127.0.0.1:2333/api/get_theme)
echo "  GET /api/get_theme -> $THEME"
printf '%s' "$THEME" | grep -q '#2288ff'

# Authenticated GET /api/speedtest?ckSize=1 (verify 8 MiB stream matching speedTestModule.kt)
set -- $(sign_headers GET /api/speedtest)
ST_SIZE=$(curl -fsS -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" "http://127.0.0.1:2333/api/speedtest?ckSize=1" | wc -c)
echo "  GET /api/speedtest?ckSize=1 -> $ST_SIZE bytes"
[ "$ST_SIZE" -eq 8388608 ]

# Authenticated POST /api/add_task + GET /api/list_tasks
set -- $(sign_headers POST /api/add_task)
curl -fsS -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    -d '{"id":"e2e-task","time":"08:30","repeatDaily":true,"action":{"kano_do_at_cmd_action":"1","cmd":"AT","slot":"0"}}' \
    http://127.0.0.1:2333/api/add_task | grep -Eq '"result":[ ]*"success"'
set -- $(sign_headers GET /api/list_tasks)
TASKS=$(curl -fsS -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" http://127.0.0.1:2333/api/list_tasks)
echo "  GET /api/list_tasks -> $TASKS"
printf '%s' "$TASKS" | grep -Eq '"id":[ ]*"e2e-task"'

# Authenticated POST /api/root_shell: verify whoami returns root (enables 高级功能) and invalid command returns HTTP 500!
set -- $(sign_headers POST /api/root_shell)
WHO=$(curl -fsS -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    -d '{"command":"whoami","timeout":10000}' http://127.0.0.1:2333/api/root_shell)
echo "  POST /api/root_shell (whoami) -> $WHO"
printf '%s' "$WHO" | grep -Eq '"result":[ ]*"root"'

set -- $(sign_headers POST /api/root_shell)
BAD_CODE=$(curl -sS -o /tmp/bad_shell.out -w '%{http_code}' -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    -d '{"command":"whiami","timeout":10000}' http://127.0.0.1:2333/api/root_shell)
echo "  POST /api/root_shell (whiami) -> HTTP $BAD_CODE $(cat /tmp/bad_shell.out)"
[ "$BAD_CODE" = "500" ]
grep -q '"error":' /tmp/bad_shell.out

# Verify timeout 5s shim works (used by 编辑启动脚本)
set -- $(sign_headers POST /api/root_shell)
TOUT=$(curl -fsS -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    -d '{"command":"printf \"#!/system/bin/sh\\necho boot-ok\\n\" > /sdcard/ufi_tools_boot.sh && timeout 5s awk '\''{print}'\'' /sdcard/ufi_tools_boot.sh","timeout":10000}' \
    http://127.0.0.1:2333/api/root_shell)
echo "  POST /api/root_shell (timeout 5s) -> $TOUT"
printf '%s' "$TOUT" | grep -q 'boot-ok'

# Verify Android 13 userland (BusyBox 1.37.0 full ash + Toybox 0.8.11)
set -- $(sign_headers POST /api/root_shell)
UL_TEST=$(curl -fsS -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    -d '{"command":"BB_CNT=$(busybox --list | wc -l); TB_VER=$(toybox --version); [[ \"openlist\" == open* ]] && BASH_COMPAT=ok || BASH_COMPAT=fail; XXD_OUT=$(printf hi | xxd -p); mkdir -p /tmp/tar_src /tmp/tar_dst && echo tar-ok > /tmp/tar_src/a.txt && tar -czf /tmp/t.tar.gz -C /tmp/tar_src a.txt && tar -zxf /tmp/t.tar.gz -C /tmp/tar_dst && echo \"bb=$BB_CNT tb=$TB_VER bash=$BASH_COMPAT xxd=$XXD_OUT tar=$(cat /tmp/tar_dst/a.txt)\"","timeout":10000}' \
    http://127.0.0.1:2333/api/root_shell)
echo "  POST /api/root_shell (Android 13 BusyBox+Toybox) -> $UL_TEST"
printf '%s' "$UL_TEST" | grep -q 'tb=toybox 0.8.11'
printf '%s' "$UL_TEST" | grep -q 'bash=ok'
printf '%s' "$UL_TEST" | grep -q 'xxd=6869'
printf '%s' "$UL_TEST" | grep -q 'tar=tar-ok'

# Verify Android 13 Bionic runtime is mounted cleanly inside vroot
set -- $(sign_headers POST /api/root_shell)
BIO_TEST=$(curl -fsS -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    -d '{"command":"[ -x /system/bin/linker64 ] && [ -f /system/lib64/libc.so ] && [ -f /system/lib64/liblog.so ] && [ -f /apex/com.android.runtime/bin/linker64 ] && [ -f /linkerconfig/ld.config.txt ] && echo BIONIC_READY","timeout":10000}' \
    http://127.0.0.1:2333/api/root_shell)
echo "  POST /api/root_shell (Android 13 Bionic) -> $BIO_TEST"
printf '%s' "$BIO_TEST" | grep -q 'BIONIC_READY'

# Verify OpenList & Android plugin multi-call applets: chmod 777 -Rf, ps -ef, empty grep, stat -c, base64 -d, du -sb, pgrep/pkill
set -- $(sign_headers POST /api/root_shell)
OL_TEST=$(curl -fsS -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    -d '{"command":"mkdir -p /data/openlist && printf \"#!/system/bin/sh\\necho OPENLIST_EXEC_OK\\n\" > /data/openlist/openlist-android-arm64 && chmod 666 /data/openlist/openlist-android-arm64 && chmod 777 -Rf /data/openlist && /data/openlist/openlist-android-arm64 && stat -c %s /data/openlist/openlist-android-arm64 && echo aGVsbG8tdWZp | base64 -d && echo && du -sb /data/openlist","timeout":10000}' \
    http://127.0.0.1:2333/api/root_shell)
echo "  POST /api/root_shell (chmod -Rf + stat + base64 + du) -> $OL_TEST"
printf '%s' "$OL_TEST" | grep -q 'OPENLIST_EXEC_OK'
printf '%s' "$OL_TEST" | grep -q 'hello-ufi'

set -- $(sign_headers POST /api/root_shell)
PS_HIT=$(curl -fsS -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    -d '{"command":"ps -ef | grep ufi-vroot | grep -v grep | head -n 1","timeout":10000}' \
    http://127.0.0.1:2333/api/root_shell)
echo "  POST /api/root_shell (ps -ef hit) -> $PS_HIT"
printf '%s' "$PS_HIT" | grep -q 'ufi-vroot'

set -- $(sign_headers POST /api/root_shell)
PS_MISS=$(curl -fsS -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    -d '{"command":"ps -ef | grep nonexistent_proc_xyz | grep -v grep","timeout":10000}' \
    http://127.0.0.1:2333/api/root_shell)
echo "  POST /api/root_shell (ps -ef empty) -> $PS_MISS"
printf '%s' "$PS_MISS" | grep -Eq '"result":[ ]*""'

# Authenticated POST /api/root_shell running inside virtualized /data, /sdcard, /system/bin/sh!
set -- $(sign_headers POST /api/root_shell)
RSHELL=$(curl -fsS -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    -d '{"command":"printf \"#!/system/bin/sh\\necho sdcard-vroot-ok\\n\" > /sdcard/e2e.sh && chmod +x /sdcard/e2e.sh && echo plugin-vroot-ok > /data/local/tmp/e2e.txt && /storage/emulated/0/e2e.sh","timeout":15000}' \
    http://127.0.0.1:2333/api/root_shell)
echo "  POST /api/root_shell -> $RSHELL"
printf '%s' "$RSHELL" | grep -q 'sdcard-vroot-ok'
[ "$(cat /opt/ufi-tools/vroot/data/local/tmp/e2e.txt)" = "plugin-vroot-ok" ]
[ -x /opt/ufi-tools/vroot/sdcard/e2e.sh ]

# Authenticated POST /api/user_shell (verifying {"result":{"done":true,"content":...}})
set -- $(sign_headers POST /api/user_shell)
USHELL=$(curl -fsS -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    -d '{"command":"cat /data/local/tmp/e2e.txt","timeout":10000}' \
    http://127.0.0.1:2333/api/user_shell)
echo "  POST /api/user_shell -> $USHELL"
printf '%s' "$USHELL" | grep -Eq '"done":[ ]*true'
printf '%s' "$USHELL" | grep -q 'plugin-vroot-ok'

for p in /data /sdcard /storage /system /apex /linkerconfig; do
    if [ -e "$p" ]; then
        echo "FAIL: $p leaked onto real OpenWrt /" >&2
        exit 1
    fi
done

# Verify OpenWrt band & cell lock alignment (/api/getSupportNrBandList, /api/lockBandInfo, /api/lockBand, /api/unlockAllBand, /api/lockCell, /api/unlockAllCell)
mkdir -p /usr/libexec/unisoc-modem
[ -f /usr/libexec/unisoc-modem/lock ] && cp /usr/libexec/unisoc-modem/lock /tmp/orig_unisoc_lock || true
cat > /usr/libexec/unisoc-modem/lock <<'MOCKLOCK'
#!/bin/sh
if [ "$1" = "get" ]; then
    printf '{"mode":{"label":"auto","work":"152","gran":"1","m1":"134","prim":"0"},"endc":"1","lte":{"locked":"1,3,5,8,34,38,39,40,41","raw":"0,482,0,149,0"},"nr":{"locked":"41,78","raw":"0,0,272,0"},"cell":"nr:627264,393","cells":["nr:627264,393"],"write_caps":{"nr":"1,5,8,28,41,78","lte":"1,3,5,8,34,38,39,40,41"},"caps":{"nr":"1,5,6,8,28,41,78","lte":"1,3,5,8,34,38,39,40,41"},"auto_apply":1}\n'
    exit 0
fi
if [ "$1" = "apply" ]; then
    printf '%s|%s|%s\n' "${MU300_SIM_SLOT:-0}" "$2" "$3" >> /tmp/mock_lock_calls.log
    exit 0
fi
exit 1
MOCKLOCK
chmod +x /usr/libexec/unisoc-modem/lock
rm -f /tmp/mock_lock_calls.log

set -- $(sign_headers GET /api/getSupportNrBandList)
SUP_NR=$(curl -fsS -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" "http://127.0.0.1:2333/api/getSupportNrBandList?slot=0")
echo "  GET /api/getSupportNrBandList -> $SUP_NR"
printf '%s' "$SUP_NR" | ucode -e '
    import { stdin } from "fs";
    let r = json(stdin.read("all"));
    if (index(r.band_list, 6) >= 0) die("unencodable n6 must be filtered out!");
    if (join(",", r.band_list) != "1,5,8,28,41,78") die("unexpected NR band_list: " + join(",", r.band_list));
'

set -- $(sign_headers GET /api/lockBandInfo)
LTE_INFO=$(curl -fsS -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" "http://127.0.0.1:2333/api/lockBandInfo?slot=0&rat=LTE")
set -- $(sign_headers GET /api/lockBandInfo)
NR_INFO=$(curl -fsS -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" "http://127.0.0.1:2333/api/lockBandInfo?slot=0&rat=NR")
echo "  GET /api/lockBandInfo (LTE) -> $LTE_INFO"
echo "  GET /api/lockBandInfo (NR)  -> $NR_INFO"
printf '%s' "$LTE_INFO" | ucode -e '
    import { stdin } from "fs";
    let r = json(stdin.read("all"));
    if (!r.is_auto || r.bands != "") die("full LTE mask must be reported as auto/empty: " + sprintf("%J", r));
'
printf '%s' "$NR_INFO" | ucode -e '
    import { stdin } from "fs";
    let r = json(stdin.read("all"));
    if (r.is_auto || r.bands != "41,78") die("expected NR locked 41,78: " + sprintf("%J", r));
'

set -- $(sign_headers POST /api/lockBand)
curl -fsS -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    -d '{"slot":0,"rat":"NR","action":"lock","bands":["78","41"]}' http://127.0.0.1:2333/api/lockBand | grep -Eq '"success":[ ]*true'
set -- $(sign_headers POST /api/unlockAllBand)
curl -fsS -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    -d '{"slot":0}' http://127.0.0.1:2333/api/unlockAllBand | grep -Eq '"success":[ ]*true'
set -- $(sign_headers POST /api/lockCell)
curl -fsS -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    -d '{"slot":0,"rat":"NR","action":"lock","freq":"627264","pci":"393"}' http://127.0.0.1:2333/api/lockCell | grep -Eq '"success":[ ]*true'
set -- $(sign_headers POST /api/unlockAllCell)
curl -fsS -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    http://127.0.0.1:2333/api/unlockAllCell?slot=0 | grep -Eq '"success":[ ]*true'

echo "  mock lock calls: $(tr '\n' '; ' < /tmp/mock_lock_calls.log)"
grep -qx '0|nr|41,78' /tmp/mock_lock_calls.log
grep -qx '0|lte|' /tmp/mock_lock_calls.log
grep -qx '0|nr|' /tmp/mock_lock_calls.log
grep -qx '0|cell|nr:627264,393' /tmp/mock_lock_calls.log
grep -qx '0|cell|off' /tmp/mock_lock_calls.log
if [ -f /tmp/orig_unisoc_lock ]; then
    mv /tmp/orig_unisoc_lock /usr/libexec/unisoc-modem/lock
else
    rm -f /usr/libexec/unisoc-modem/lock
fi
rm -f /tmp/mock_lock_calls.log

# Verify OpenWrt SIM switching (/api/sim_info, /api/switch_sim, /api/switch_sim_status) for dual-SIM & physical multi-card
[ -f /usr/libexec/unisoc-modem/data-sim ] && cp /usr/libexec/unisoc-modem/data-sim /tmp/orig_data_sim || true
cat > /usr/libexec/unisoc-modem/data-sim <<'MOCKSIM'
#!/bin/sh
case "$1" in
    get) printf '{"ok":1,"actual_sim":0,"saved_sim":0,"data_connected":1,"ready":1}\n' ;;
    start) printf '%s\n' "$2" >> /tmp/mock_sim_calls.log; printf '{"ok":1,"started":1,"id":"SIMJOB1234","kind":"data"}\n' ;;
    status) printf '{"id":"%s","state":"done","ok":1,"error":null}\n' "$2" ;;
esac
MOCKSIM
chmod +x /usr/libexec/unisoc-modem/data-sim
rm -f /tmp/mock_sim_calls.log
[ -f /etc/config/unisoc_modem ] || touch /etc/config/unisoc_modem
uci set unisoc_modem.main=unisoc_modem
uci set unisoc_modem.main.sim_slots=2
uci commit unisoc_modem

set -- $(sign_headers GET /api/sim_info)
SIM_INF=$(curl -fsS -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" http://127.0.0.1:2333/api/sim_info)
echo "  GET /api/sim_info -> $SIM_INF"
printf '%s' "$SIM_INF" | ucode -e '
    import { stdin } from "fs";
    let r = json(stdin.read("all"));
    if (!r.supported || r.mode != "dual" || length(r.options) != 2) die("bad sim_info: " + sprintf("%J", r));
'
set -- $(sign_headers POST /api/switch_sim)
SIM_SW=$(curl -fsS -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    -d '{"target":"1"}' http://127.0.0.1:2333/api/switch_sim)
echo "  POST /api/switch_sim -> $SIM_SW"
printf '%s' "$SIM_SW" | grep -Eq '"id":[ ]*"SIMJOB1234"'
set -- $(sign_headers GET /api/switch_sim_status)
SIM_ST=$(curl -fsS -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" "http://127.0.0.1:2333/api/switch_sim_status?id=SIMJOB1234")
echo "  GET /api/switch_sim_status -> $SIM_ST"
printf '%s' "$SIM_ST" | grep -Eq '"state":[ ]*"done"'
grep -qx '1' /tmp/mock_sim_calls.log

# Verify unified OpenWrt scheduled task actions (kano_do_sim_switch_action & kano_do_net_mode_action)
cat > /usr/libexec/unisoc-modem/lock <<'MOCKTASKLOCK'
#!/bin/sh
printf '%s|%s|%s\n' "$1" "$2" "$3" >> /tmp/mock_task_lock.log
exit 0
MOCKTASKLOCK
chmod +x /usr/libexec/unisoc-modem/lock
rm -f /tmp/mock_task_lock.log
ucode -e '
    import * as tasks from "ufi_tools.tasks";
    tasks.execute_task_action({ id: "t-sim", actionMap: { kano_do_sim_switch_action: "1", target: "0" } });
    tasks.execute_task_action({ id: "t-mode", actionMap: { kano_do_net_mode_action: "1", slot: "0", mode: "sa" } });
'
grep -qx '0' /tmp/mock_sim_calls.log
grep -qx 'start|mode|sa' /tmp/mock_task_lock.log
rm -f /tmp/mock_task_lock.log /usr/libexec/unisoc-modem/lock

if [ -f /tmp/orig_data_sim ]; then
    mv /tmp/orig_data_sim /usr/libexec/unisoc-modem/data-sim
else
    rm -f /usr/libexec/unisoc-modem/data-sim
fi
rm -f /tmp/mock_sim_calls.log

# Verify OpenWrt APN alignment (/api/apn/list, /api/apn IPV6, /api/apn/1/select with remembered, /api/apn/auto)
[ -f /usr/libexec/unisoc-modem/apn ] && cp /usr/libexec/unisoc-modem/apn /tmp/orig_apn_bin || true
cat > /usr/libexec/unisoc-modem/apn <<'MOCKAPN'
#!/bin/sh
BODY=$(cat 2>/dev/null || true)
case "$1" in
    get)
        printf '{"ok":1,"iface":"wan","current":{"apn":"cmnet","pdptype":"IPV4V6","auth":"none","username":"","roaming":"IPV4V6","has_password":false},"profiles":[{"id":"p1","name":"CMNET","apn":"cmnet","pdptype":"IPV4V6","roaming":"IPV4V6","auth":"none","username":"","current":true}],"mode":"manual","remembered":true,"identity_ready":true,"source":"sim"}\n'
        ;;
    save|apply|auto|delete)
        printf '%s|%s\n' "$1" "$BODY" >> /tmp/mock_apn_calls.log
        printf '{"ok":1,"id":"p1","pending":true}\n'
        ;;
esac
MOCKAPN
chmod +x /usr/libexec/unisoc-modem/apn
rm -f /tmp/mock_apn_calls.log

set -- $(sign_headers GET /api/apn/list)
APN_L=$(curl -fsS -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" "http://127.0.0.1:2333/api/apn/list?slot=0")
echo "  GET /api/apn/list -> $APN_L"
printf '%s' "$APN_L" | grep -Eq '"mode":[ ]*"manual"'
set -- $(sign_headers POST /api/apn)
curl -fsS -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    -d '{"name":"IPv6Only","apn":"cbnet","protocol":"IPv6","authType":0}' http://127.0.0.1:2333/api/apn | grep -Eq '"success":[ ]*true'
set -- $(sign_headers POST /api/apn/1/select)
curl -fsS -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    -d '{"slot":0}' http://127.0.0.1:2333/api/apn/1/select | grep -Eq '"success":[ ]*true'
set -- $(sign_headers POST /api/apn/auto)
curl -fsS -X POST -H "Content-Type: application/json" -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" \
    -d '{"slot":0}' http://127.0.0.1:2333/api/apn/auto | grep -Eq '"success":[ ]*true'
echo "  mock apn calls: $(tr '\n' '; ' < /tmp/mock_apn_calls.log)"
grep -q '"pdptype": "IPV6"' /tmp/mock_apn_calls.log
grep -q '"remember": true' /tmp/mock_apn_calls.log
grep -q '^auto|' /tmp/mock_apn_calls.log
if [ -f /tmp/orig_apn_bin ]; then
    mv /tmp/orig_apn_bin /usr/libexec/unisoc-modem/apn
else
    rm -f /usr/libexec/unisoc-modem/apn
fi
rm -f /tmp/mock_apn_calls.log

# Authenticated GET /api/vroot/status
set -- $(sign_headers GET /api/vroot/status)
VST=$(curl -fsS -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" http://127.0.0.1:2333/api/vroot/status)
echo "  GET /api/vroot/status -> $VST"
printf '%s' "$VST" | grep -Eq '"active":[ ]*true'
printf '%s' "$VST" | grep -Eq '"host_root_clean":[ ]*true'

echo "[5/5] Uninstalling via apk del ufi-tools..."
kill "$HTTPD_PID" 2>/dev/null || true
/usr/bin/ufi-vroot teardown --ns /run/ufi-tools/vroot.mntns
apk del --no-scripts ufi-tools
echo "=== ALL END-TO-END OPENWRT 25.12 APK + LIVE HTTP + VROOT TESTS PASSED ==="
