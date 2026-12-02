#!/bin/sh
set -eu
apk add --allow-untrusted --no-network --no-scripts "${APK_FILE:-/work/out/ufi-tools-1.3.3-r14.apk}" >/dev/null 2>&1
mkdir -p /etc/ufi-tools/uploads /run/ufi-tools
/usr/bin/ufi-vroot httpd \
    --listen 127.0.0.1:2333 \
    --www /usr/share/ufi-tools/www \
    --cgi /usr/share/ufi-tools/www/cgi-bin/ufi-api \
    --api-prefix /api &
HTTPD_PID=$!
trap 'kill "$HTTPD_PID" 2>/dev/null || true' EXIT
sleep 1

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

fetch_with_code() {
    # Works with either curl or uclient-fetch
    if command -v curl >/dev/null 2>&1; then
        curl -sS -o "$4" -w '%{http_code}' -H "kano-t: $1" -H "kano-sign: $2" -H "Authorization: $3" "$5"
    else
        if uclient-fetch -q --header="kano-t: $1" --header="kano-sign: $2" --header="Authorization: $3" -O "$4" "$5" 2>/tmp/uf.err; then
            echo 200
        else
            grep -oE '[0-9]{3}' /tmp/uf.err | head -n1 || echo 500
        fi
    fi
}

P_PUB='/api/proxy/--https://pan.kanokano.cn/d/UFI-TOOLS-UPDATE/plugins/ufi-tools-plugins/OpenList%E6%8F%92%E4%BB%B6(by+minikano).js'
set -- $(sign_headers GET "$P_PUB")
C1=$(fetch_with_code "$1" "$2" "$3" /tmp/proxy_pub.js "http://127.0.0.1:2333${P_PUB}")
SZ=$(wc -c < /tmp/proxy_pub.js 2>/dev/null || echo 0)
echo "  PROXY pan.kanokano.cn -> HTTP $C1, size=$SZ bytes"
[ "$C1" = "200" ]
[ "$SZ" -gt 1000 ]

P_LAN='/api/proxy/--http://127.0.0.1/'
set -- $(sign_headers GET "$P_LAN")
C2=$(fetch_with_code "$1" "$2" "$3" /tmp/proxy_lan.out "http://127.0.0.1:2333${P_LAN}")
echo "  PROXY 127.0.0.1 -> HTTP $C2"
[ "$C2" = "403" ]

echo "=== ANYPROXY TEST PASSED ==="
