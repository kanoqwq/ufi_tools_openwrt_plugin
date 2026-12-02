#!/bin/sh
# Build a ready-to-install OpenWrt 25.12 APK (aarch64_generic) for ufi-tools.
# Works with apk-tools v3 (`apk mkpkg`) locally or inside an OpenWrt 25.12 container.
set -eu

ROOT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
PKG_NAME="ufi-tools"
if [ -z "${PKG_VER:-}" ]; then
    MK_VER=$(sed -n 's/^PKG_VERSION:=//p' "$ROOT_DIR/Makefile" | head -n1 | tr -d '\r\n')
    MK_REL=$(sed -n 's/^PKG_RELEASE:=//p' "$ROOT_DIR/Makefile" | head -n1 | tr -d '\r\n')
    PKG_VER="${MK_VER:-1.3.3}-r${MK_REL:-1}"
fi
PKG_ARCH="${PKG_ARCH:-aarch64_generic}"
RUST_TARGET="${RUST_TARGET:-aarch64-unknown-linux-musl}"
OUT_DIR="${OUT_DIR:-$ROOT_DIR/out}"

mkdir -p "$OUT_DIR"

echo "[1/3] Building ufi-vroot ($RUST_TARGET)..."
if [ -n "${UFI_VROOT_BIN:-}" ] && [ -f "$UFI_VROOT_BIN" ]; then
    VROOT_BIN="$UFI_VROOT_BIN"
else
    (cd "$ROOT_DIR/vroot" && cargo build --release --target "$RUST_TARGET")
    VROOT_BIN="$ROOT_DIR/vroot/target/$RUST_TARGET/release/ufi-vroot"
fi

STAGE=$(mktemp -d "${TMPDIR:-/tmp}/ufi-tools-stage.XXXXXX")
trap 'rm -rf "$STAGE"' EXIT

echo "[2/3] Staging package filesystem..."
mkdir -p "$STAGE/root/usr/bin"
cp "$VROOT_BIN" "$STAGE/root/usr/bin/ufi-vroot"
chmod 0755 "$STAGE/root/usr/bin/ufi-vroot"

cp -a "$ROOT_DIR/files/." "$STAGE/root/"
chmod 0755 "$STAGE/root/etc/init.d/ufi-tools"
chmod 0755 "$STAGE/root/etc/uci-defaults/95-ufi-tools"
chmod 0755 "$STAGE/root/usr/libexec/ufi-tools/daemon.uc"
chmod 0755 "$STAGE/root/usr/libexec/ufi-tools/vroot-mgr"
chmod 0755 "$STAGE/root/usr/libexec/ufi-tools/shims/"*
[ -d "$STAGE/root/usr/libexec/ufi-tools/bin" ] && chmod 0755 "$STAGE/root/usr/libexec/ufi-tools/bin/"*
[ -d "$STAGE/root/usr/libexec/ufi-tools/bionic/bin" ] && chmod 0755 "$STAGE/root/usr/libexec/ufi-tools/bionic/bin/"*
[ -d "$STAGE/root/usr/libexec/ufi-tools/bionic/lib64" ] && chmod 0644 "$STAGE/root/usr/libexec/ufi-tools/bionic/lib64/"*
chmod 0755 "$STAGE/root/usr/share/ufi-tools/www/cgi-bin/ufi-api"
chmod 0644 "$STAGE/root/usr/share/ufi-tools/api.uc"
chmod 0644 "$STAGE/root/usr/share/ucode/ufi_tools/"*.uc
chmod 0600 "$STAGE/root/etc/config/ufi_tools"

cat > "$STAGE/post-install" <<'EOF'
#!/bin/sh
mkdir -p /etc/ufi-tools/uploads /run/ufi-tools
chmod 0700 /etc/ufi-tools
/etc/init.d/rpcd reload >/dev/null 2>&1 || true
/etc/init.d/ufi-tools enable >/dev/null 2>&1 || true
/etc/init.d/ufi-tools restart >/dev/null 2>&1 || true
rm -rf /tmp/luci-indexcache /tmp/luci-modulecache 2>/dev/null || true
exit 0
EOF

cat > "$STAGE/pre-deinstall" <<'EOF'
#!/bin/sh
/etc/init.d/ufi-tools stop >/dev/null 2>&1 || true
/etc/init.d/ufi-tools disable >/dev/null 2>&1 || true
exit 0
EOF
chmod 0755 "$STAGE/post-install" "$STAGE/pre-deinstall"

APK_OUT="$OUT_DIR/${PKG_NAME}-${PKG_VER}.apk"
APK_CMD="${APK_BIN:-$(command -v apk 2>/dev/null || true)}"

echo "[3/3] Packaging OpenWrt APKv3 ($APK_OUT)..."
if [ -n "$APK_CMD" ] && [ -x "$APK_CMD" ] && "$APK_CMD" mkpkg --help 2>&1 | grep -q -- '--files'; then
    "$APK_CMD" mkpkg \
        --files "$STAGE/root" \
        --output "$APK_OUT" \
        --info "name:${PKG_NAME}" \
        --info "version:${PKG_VER}" \
        --info "arch:${PKG_ARCH}" \
        --info "description:UFI-TOOLS web console and virtualized plugin runtime for Unisoc OpenWrt" \
        --info "license:GPL-3.0-or-later" \
        --info "url:https://github.com/kanoqwq/UFI-TOOLS" \
        --info "depends:uhttpd ucode ucode-mod-fs ucode-mod-ubus ucode-mod-uci ucode-mod-uloop ucode-mod-socket liblucihttp-ucode luci-base ca-bundle" \
        --script "post-install:$STAGE/post-install" \
        --script "post-upgrade:$STAGE/post-install" \
        --script "pre-deinstall:$STAGE/pre-deinstall"
    (cd "$OUT_DIR" && sha256sum "$(basename "$APK_OUT")" > SHA256SUMS)
    echo "Built: $APK_OUT"
else
    # Fallback: emit a clean staging tarball ready for `apk mkpkg` inside OpenWrt 25.12 or device
    TAR_OUT="$OUT_DIR/${PKG_NAME}-${PKG_VER}-rootfs.tar.gz"
    tar -czf "$TAR_OUT" -C "$STAGE/root" .
    echo "Note: apk-tools v3 (apk mkpkg) not found on host; wrote rootfs bundle: $TAR_OUT"
    echo "To produce an OpenWrt 25.12 .apk, run this script inside an OpenWrt 25.12 container or OpenWrt SDK (make package/ufi-tools/compile)."
fi
