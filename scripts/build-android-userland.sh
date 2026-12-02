#!/bin/sh
# Cross-compile statically linked ARM64 musl BusyBox (full defconfig + bash-compat ash)
# and Toybox (Android 13 standard /system/bin userland) for ufi-vroot's virtual /system/bin.
# Does NOT touch the OpenWrt host /bin or /usr/bin.
set -eu

ROOT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
OUT_BIN="$ROOT_DIR/files/usr/libexec/ufi-tools/bin"
mkdir -p "$OUT_BIN"

TC_BIN="${TC_BIN:-/build/openwrt/staging_dir/toolchain-aarch64_generic_gcc-14.3.0_musl/bin}"
CROSS="${CROSS_COMPILE:-$TC_BIN/aarch64-openwrt-linux-musl-}"
export STAGING_DIR="${STAGING_DIR:-/build/openwrt/staging_dir}"
export PATH="$TC_BIN:$PATH"

WORK=$(mktemp -d "${TMPDIR:-/tmp}/ufi-userland.XXXXXX")
trap 'rm -rf "$WORK"' EXIT

BB_VER="1.37.0"
TB_VER="0.8.11"
NPROC=$(nproc 2>/dev/null || echo 4)

if [ ! -x "$OUT_BIN/busybox" ] || [ "${FORCE_REBUILD:-0}" = "1" ]; then
echo "=== [1/2] Building static ARM64 BusyBox ${BB_VER} (full defconfig + ash) ==="
cd "$WORK"
curl -fsSL "https://busybox.net/downloads/busybox-${BB_VER}.tar.bz2" -o busybox.tar.bz2
tar -xjf busybox.tar.bz2
cd "busybox-${BB_VER}"

make ARCH=arm64 CROSS_COMPILE="$CROSS" defconfig >/dev/null

# Static musl, full ash with bash compat, disable SHA1/SHA256 x86 HWACCEL & kernel-6.8-removed tc(CBQ)
sed -i \
    -e 's/^# CONFIG_STATIC is not set/CONFIG_STATIC=y/' \
    -e 's/^CONFIG_TC=y/# CONFIG_TC is not set/' \
    -e 's/^CONFIG_FEATURE_TC_INGRESS=y/# CONFIG_FEATURE_TC_INGRESS is not set/' \
    -e 's/^CONFIG_SHA1_HWACCEL=y/# CONFIG_SHA1_HWACCEL is not set/' \
    -e 's/^CONFIG_SHA256_HWACCEL=y/# CONFIG_SHA256_HWACCEL is not set/' \
    -e 's/^# CONFIG_ASH_BASH_COMPAT is not set/CONFIG_ASH_BASH_COMPAT=y/' \
    -e 's/^# CONFIG_ASH_BASH_SOURCE_CURDIR is not set/CONFIG_ASH_BASH_SOURCE_CURDIR=y/' \
    -e 's/^CONFIG_FEATURE_PREFER_APPLETS=y/# CONFIG_FEATURE_PREFER_APPLETS is not set/' \
    -e 's/^CONFIG_FEATURE_SH_STANDALONE=y/# CONFIG_FEATURE_SH_STANDALONE is not set/' \
    -e 's/^CONFIG_FEATURE_SH_NOFORK=y/# CONFIG_FEATURE_SH_NOFORK is not set/' \
    -e 's/^CONFIG_FEATURE_WTMP=y/# CONFIG_FEATURE_WTMP is not set/' \
    -e 's/^CONFIG_FEATURE_UTMP=y/# CONFIG_FEATURE_UTMP is not set/' \
    .config
yes "" | make ARCH=arm64 CROSS_COMPILE="$CROSS" oldconfig >/dev/null
make -j"$NPROC" ARCH=arm64 CROSS_COMPILE="$CROSS" >/dev/null
"${CROSS}strip" -s busybox
cp busybox "$OUT_BIN/busybox"
chmod 0755 "$OUT_BIN/busybox"
echo "Built BusyBox: $(ls -lh "$OUT_BIN/busybox")"
fi

echo "=== [2/2] Building static ARM64 Toybox ${TB_VER} (Android 13 /system/bin userland) ==="
cd "$WORK"
curl -fsSL "https://landley.net/toybox/downloads/toybox-${TB_VER}.tar.gz" -o toybox.tar.gz
tar -xzf toybox.tar.gz
cd "toybox-${TB_VER}"

make defconfig >/dev/null
CC=gcc LDFLAGS="--static" CROSS_COMPILE="$CROSS" make -j"$NPROC" toybox
"${CROSS}strip" -s toybox
cp toybox "$OUT_BIN/toybox"
chmod 0755 "$OUT_BIN/toybox"
echo "Built Toybox: $(ls -lh "$OUT_BIN/toybox")"

OUT_BIONIC="$ROOT_DIR/files/usr/libexec/ufi-tools/bionic"
if [ ! -x "$OUT_BIONIC/bin/linker64" ] || [ ! -f "$OUT_BIONIC/lib64/libc.so" ] || [ "${FORCE_REBUILD:-0}" = "1" ]; then
echo "=== [3/3] Extracting AOSP Android 13 Bionic runtime (linker64 + libc/libm/libdl) & building liblog.so ==="
mkdir -p "$OUT_BIONIC/bin" "$OUT_BIONIC/lib64"
cd "$WORK"
curl -fsSL "https://android.googlesource.com/platform/prebuilts/runtime/+/refs/heads/android13-release/mainline/runtime/apex/com.android.runtime-arm64.apex?format=TEXT" \
    | base64 -d > runtime.apex
unzip -q runtime.apex apex_payload.img -d "$WORK"
PATH="/usr/sbin:/sbin:$PATH" debugfs -R "dump bin/linker64 $OUT_BIONIC/bin/linker64" "$WORK/apex_payload.img"
for f in libc.so libm.so libdl.so libdl_android.so; do
    PATH="/usr/sbin:/sbin:$PATH" debugfs -R "dump lib64/bionic/$f $OUT_BIONIC/lib64/$f" "$WORK/apex_payload.img"
done
"${CROSS}gcc" -O2 -fPIC -shared -nostdlib -Wl,-soname,liblog.so -Wl,--hash-style=both -Wl,-z,max-page-size=16384 \
    -o "$OUT_BIONIC/lib64/liblog.so" "$ROOT_DIR/scripts/liblog_stub.c"
"${CROSS}strip" --strip-unneeded "$OUT_BIONIC/lib64/liblog.so"
chmod 0755 "$OUT_BIONIC/bin/linker64"
chmod 0644 "$OUT_BIONIC/lib64/"*.so
echo "Built Bionic runtime:"
ls -lh "$OUT_BIONIC/bin" "$OUT_BIONIC/lib64"
fi
