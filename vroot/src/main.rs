//! ufi-vroot: Linux mount-namespace virtual environment for UFI-TOOLS plugins on OpenWrt.
//!
//! Exposes virtual `/data`, `/sdcard`, `/storage/emulated/0`, `/system/bin`, and `/cache`
//! inside a private mount namespace (CLONE_NEWNS) backed by a single host directory
//! (default `/opt/ufi-tools/vroot`), without creating any of those paths on the real
//! OpenWrt root filesystem.

mod applets;
mod httpd;

use std::env;
use std::ffi::{c_char, CString, OsStr};
use std::fs;
use std::io::{self, Read, Write};
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::symlink;
use std::os::unix::io::AsRawFd;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::time::{Duration, Instant};

const DEFAULT_VROOT: &str = "/opt/ufi-tools/vroot";
const DEFAULT_NS_PATH: &str = "/run/ufi-tools/vroot.mntns";
const DEFAULT_SHIMS_DIR: &str = "/usr/libexec/ufi-tools/shims";
const DEFAULT_USERLAND_DIR: &str = "/usr/libexec/ufi-tools/bin";
const DEFAULT_BIONIC_DIR: &str = "/usr/libexec/ufi-tools/bionic";
const DEFAULT_UPLOADS_DIR: &str = "/etc/ufi-tools/uploads";

// Linux mount(2) / unshare(2) / umount2(2) constants (architecture-independent on Linux)
const CLONE_NEWNS: i32 = 0x0002_0000;
const MS_BIND: usize = 0x1000;
const MS_REC: usize = 0x4000;
const MS_PRIVATE: usize = 1 << 18;
const MNT_DETACH: i32 = 0x2;
const SIGTERM: i32 = 15;
const SIGKILL: i32 = 9;
const WNOHANG: i32 = 1;
const POLLIN: i16 = 0x0001;
const F_GETFL: i32 = 3;
const F_SETFL: i32 = 4;
const O_NONBLOCK: i32 = 0x800;

#[cfg(target_arch = "aarch64")]
const SYS_PIVOT_ROOT: i64 = 41;
#[cfg(target_arch = "x86_64")]
const SYS_PIVOT_ROOT: i64 = 155;
#[cfg(target_arch = "arm")]
const SYS_PIVOT_ROOT: i64 = 218;
#[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64", target_arch = "arm")))]
const SYS_PIVOT_ROOT: i64 = 41;

#[repr(C)]
struct PollFd {
    fd: i32,
    events: i16,
    revents: i16,
}

extern "C" {
    fn unshare(flags: i32) -> i32;
    fn setns(fd: i32, nstype: i32) -> i32;
    fn mount(
        source: *const c_char,
        target: *const c_char,
        filesystemtype: *const c_char,
        mountflags: usize,
        data: *const c_char,
    ) -> i32;
    fn umount2(target: *const c_char, flags: i32) -> i32;
    fn chroot(path: *const c_char) -> i32;
    fn chdir(path: *const c_char) -> i32;
    fn syscall(num: i64, ...) -> i64;
    fn fork() -> i32;
    fn setsid() -> i32;
    fn kill(pid: i32, sig: i32) -> i32;
    fn waitpid(pid: i32, status: *mut i32, options: i32) -> i32;
    fn pipe(fds: *mut i32) -> i32;
    fn dup2(oldfd: i32, newfd: i32) -> i32;
    fn close(fd: i32) -> i32;
    fn read(fd: i32, buf: *mut u8, count: usize) -> isize;
    fn write(fd: i32, buf: *const u8, count: usize) -> isize;
    fn poll(fds: *mut PollFd, nfds: usize, timeout: i32) -> i32;
    fn fcntl(fd: i32, cmd: i32, ...) -> i32;
    fn execvp(file: *const c_char, argv: *const *const c_char) -> i32;
    fn _exit(status: i32) -> !;
    fn getpid() -> i32;
    fn geteuid() -> u32;
}

fn cstr(s: &str) -> Result<CString, String> {
    CString::new(s).map_err(|_| format!("interior NUL in string: {s}"))
}

fn path_cstr(p: &Path) -> Result<CString, String> {
    CString::new(p.as_os_str().as_bytes()).map_err(|_| format!("interior NUL in path: {}", p.display()))
}

fn last_err(ctx: &str) -> String {
    format!("{ctx}: {}", io::Error::last_os_error())
}

fn do_mount(
    src: Option<&Path>,
    dst: &Path,
    fstype: Option<&str>,
    flags: usize,
    data: Option<&str>,
) -> Result<(), String> {
    let c_src = match src {
        Some(p) => Some(path_cstr(p)?),
        None => None,
    };
    let c_dst = path_cstr(dst)?;
    let c_fs = match fstype {
        Some(s) => Some(cstr(s)?),
        None => None,
    };
    let c_data = match data {
        Some(s) => Some(cstr(s)?),
        None => None,
    };
    let rc = unsafe {
        mount(
            c_src.as_ref().map_or(std::ptr::null(), |c| c.as_ptr()),
            c_dst.as_ptr(),
            c_fs.as_ref().map_or(std::ptr::null(), |c| c.as_ptr()),
            flags,
            c_data.as_ref().map_or(std::ptr::null(), |c| c.as_ptr()),
        )
    };
    if rc != 0 {
        return Err(last_err(&format!("mount({})", dst.display())));
    }
    Ok(())
}

fn do_umount_detach(dst: &Path) -> Result<(), String> {
    let c_dst = path_cstr(dst)?;
    let rc = unsafe { umount2(c_dst.as_ptr(), MNT_DETACH) };
    if rc != 0 {
        return Err(last_err(&format!("umount2({})", dst.display())));
    }
    Ok(())
}

fn do_pivot_root(new_root: &Path, put_old: &Path) -> Result<(), String> {
    let c_new = path_cstr(new_root)?;
    let c_old = path_cstr(put_old)?;
    let rc = unsafe { syscall(SYS_PIVOT_ROOT, c_new.as_ptr(), c_old.as_ptr()) };
    if rc != 0 {
        return Err(last_err("pivot_root"));
    }
    Ok(())
}

fn ensure_symlink(target: &str, link: &Path) {
    if let Ok(meta) = fs::symlink_metadata(link) {
        if meta.file_type().is_symlink() {
            if let Ok(cur) = fs::read_link(link) {
                if cur == Path::new(target) {
                    return;
                }
            }
            let _ = fs::remove_file(link);
        } else {
            return;
        }
    }
    let _ = symlink(target, link);
}

fn prepare_vroot_layout(vroot: &Path, shims_dir: &Path, uploads_dir: &Path) -> Result<(), String> {
    let dirs = [
        "data",
        "data/local",
        "data/local/tmp",
        "data/adb",
        "data/data",
        "data/data/com.minikano.f50_sms",
        "data/data/com.minikano.f50_sms/files",
        "data/data/com.minikano.f50_sms/cache",
        "data/user",
        "data/user/0",
        "sdcard",
        "sdcard/Download",
        "sdcard/Documents",
        "cache",
        "system_bin",
    ];
    for rel in &dirs {
        let p = vroot.join(rel);
        fs::create_dir_all(&p).map_err(|e| format!("mkdir {}: {e}", p.display()))?;
    }

    // /data/user/0/com.minikano.f50_sms -> /data/data/com.minikano.f50_sms
    ensure_symlink(
        "/data/data/com.minikano.f50_sms",
        &vroot.join("data/user/0/com.minikano.f50_sms"),
    );

    // Populate /data/data/com.minikano.f50_sms/files compatibility symlinks
    let app_files = vroot.join("data/data/com.minikano.f50_sms/files");
    if uploads_dir.exists() {
        ensure_symlink(
            &uploads_dir.to_string_lossy(),
            &app_files.join("uploads"),
        );
    }

    // Populate virtual /system/bin with a full Android 13-compatible userland:
    //   Layer 1: Full static ARM64 BusyBox (396 applets + bash-compat ash shell)
    //   Layer 2: Real static ARM64 Toybox (236 Android 13 applets: ps -ef, chmod 777 -Rf, stat, du -sb, ...)
    //   Layer 3: Host OpenWrt specialized tools (ip, iptables, nft, curl, jq, socat, ttyd, openssl, ...)
    //   Layer 4: Android OS bridge shims (getprop, setprop, su, sha256, svc, pm, am, dumpsys, settings, logcat, curl fallback)
    // Real OpenWrt /bin and /usr/bin are NEVER modified.
    let system_bin = vroot.join("system_bin");
    // Clean stale symlinks from previous versions so upgrades always refresh cleanly
    if let Ok(entries) = fs::read_dir(&system_bin) {
        for entry in entries.flatten() {
            let p = entry.path();
            if fs::symlink_metadata(&p).map(|m| m.file_type().is_symlink()).unwrap_or(false) {
                let _ = fs::remove_file(&p);
            }
        }
    }

    let userland_dir = PathBuf::from(
        env::var("UFI_VROOT_USERLAND").unwrap_or_else(|_| DEFAULT_USERLAND_DIR.into()),
    );
    let full_busybox = userland_dir.join("busybox");
    let full_toybox = userland_dir.join("toybox");
    let mut have_full_userland = false;

    // Layer 1: Full BusyBox (all ~396 applets + ash shell with ASH_BASH_COMPAT)
    if full_busybox.is_file() {
        let bb_str = full_busybox.to_string_lossy().to_string();
        ensure_symlink(&bb_str, &system_bin.join("busybox"));
        ensure_symlink(&bb_str, &system_bin.join("sh"));
        ensure_symlink(&bb_str, &system_bin.join("ash"));
        if let Ok(out) = std::process::Command::new(&full_busybox).arg("--list").output() {
            if out.status.success() {
                have_full_userland = true;
                for name in String::from_utf8_lossy(&out.stdout).lines() {
                    let n = name.trim();
                    if !n.is_empty() && !n.contains('/') {
                        ensure_symlink(&bb_str, &system_bin.join(n));
                    }
                }
            }
        }
    }

    // Layer 2: Real Android 13 Toybox (exact Android CLI flags for ps -ef, chmod 777 -Rf, stat, du -sb, etc.)
    // Keep BusyBox for sh/ash/awk/tar/unzip/gzip/gunzip/zcat/wget and keep host tools for ip/mount/modutils.
    const TOYBOX_SKIP: &[&str] = &[
        "sh", "ash", "awk", "tar", "unzip", "gzip", "gunzip", "zcat", "wget",
        "ip", "mount", "umount", "modprobe", "insmod", "rmmod", "lsmod",
        "reboot", "poweroff", "halt", "init", "su",
    ];
    if full_toybox.is_file() {
        let tb_str = full_toybox.to_string_lossy().to_string();
        ensure_symlink(&tb_str, &system_bin.join("toybox"));
        if let Ok(out) = std::process::Command::new(&full_toybox).output() {
            if out.status.success() {
                have_full_userland = true;
                for tok in String::from_utf8_lossy(&out.stdout).split_whitespace() {
                    let n = tok.trim();
                    if !n.is_empty() && !n.contains('/') && !TOYBOX_SKIP.contains(&n) {
                        ensure_symlink(&tb_str, &system_bin.join(n));
                    }
                }
            }
        }
    }

    // Layer 3: Host OpenWrt specialized binaries (take precedence over BusyBox/Toybox stubs when present)
    let host_bins: &[(&str, &[&str])] = if have_full_userland {
        &[
            ("bash", &["/bin/bash", "/usr/bin/bash"]),
            ("curl", &["/usr/bin/curl", "/bin/curl"]),
            ("wget", &["/usr/bin/wget", "/bin/uclient-fetch"]),
            ("ttyd", &["/usr/bin/ttyd", "/bin/ttyd"]),
            ("jq", &["/usr/bin/jq", "/bin/jq"]),
            ("socat", &["/usr/bin/socat", "/bin/socat"]),
            ("iperf3", &["/usr/bin/iperf3", "/bin/iperf3"]),
            ("openssl", &["/usr/bin/openssl"]),
            ("ip", &["/sbin/ip", "/usr/sbin/ip", "/bin/ip"]),
            ("iptables", &["/usr/sbin/iptables", "/sbin/iptables"]),
            ("ip6tables", &["/usr/sbin/ip6tables", "/sbin/ip6tables"]),
            ("nft", &["/usr/sbin/nft", "/sbin/nft"]),
            ("reboot", &["/sbin/reboot", "/usr/sbin/reboot"]),
            ("poweroff", &["/sbin/poweroff", "/usr/sbin/poweroff"]),
            ("halt", &["/sbin/halt", "/usr/sbin/halt"]),
        ]
    } else {
        // Fallback for non-ARM64 host unit tests where bundled ARM64 busybox/toybox isn't runnable
        &[
            ("sh", &["/bin/sh", "/bin/ash"]),
            ("ash", &["/bin/ash", "/bin/sh"]),
            ("bash", &["/bin/bash", "/usr/bin/bash"]),
            ("busybox", &["/bin/busybox", "/usr/bin/busybox"]),
            ("curl", &["/usr/bin/curl", "/bin/curl"]),
            ("ttyd", &["/usr/bin/ttyd", "/bin/ttyd"]),
            ("jq", &["/usr/bin/jq", "/bin/jq"]),
            ("socat", &["/usr/bin/socat", "/bin/socat"]),
            ("iperf3", &["/usr/bin/iperf3", "/bin/iperf3"]),
            ("openssl", &["/usr/bin/openssl"]),
            ("ip", &["/sbin/ip", "/usr/sbin/ip", "/bin/ip"]),
            ("iptables", &["/usr/sbin/iptables", "/sbin/iptables"]),
            ("ip6tables", &["/usr/sbin/ip6tables", "/sbin/ip6tables"]),
            ("nft", &["/usr/sbin/nft", "/sbin/nft"]),
            ("grep", &["/bin/grep", "/usr/bin/grep"]),
            ("sed", &["/bin/sed", "/usr/bin/sed"]),
            ("awk", &["/usr/bin/awk", "/bin/awk"]),
            ("tar", &["/bin/tar", "/usr/bin/tar"]),
            ("gzip", &["/bin/gzip", "/usr/bin/gzip"]),
            ("wget", &["/usr/bin/wget", "/bin/uclient-fetch"]),
            ("chmod", &["/bin/chmod", "/usr/bin/chmod"]),
            ("chown", &["/bin/chown", "/usr/bin/chown"]),
            ("cp", &["/bin/cp", "/usr/bin/cp"]),
            ("mv", &["/bin/mv", "/usr/bin/mv"]),
            ("rm", &["/bin/rm", "/usr/bin/rm"]),
            ("mkdir", &["/bin/mkdir", "/usr/bin/mkdir"]),
            ("cat", &["/bin/cat", "/usr/bin/cat"]),
            ("echo", &["/bin/echo", "/usr/bin/echo"]),
            ("sleep", &["/bin/sleep", "/usr/bin/sleep"]),
            ("date", &["/bin/date", "/usr/bin/date"]),
            ("dd", &["/bin/dd", "/usr/bin/dd"]),
            ("id", &["/usr/bin/id", "/bin/id"]),
            ("ps", &["/bin/ps", "/usr/bin/ps"]),
            ("ping", &["/bin/ping", "/usr/bin/ping"]),
            ("sha256sum", &["/usr/bin/sha256sum", "/bin/sha256sum"]),
            ("md5sum", &["/usr/bin/md5sum", "/bin/md5sum"]),
            ("tr", &["/usr/bin/tr", "/bin/tr"]),
            ("cut", &["/usr/bin/cut", "/bin/cut"]),
            ("head", &["/usr/bin/head", "/bin/head"]),
            ("tail", &["/usr/bin/tail", "/bin/tail"]),
            ("wc", &["/usr/bin/wc", "/bin/wc"]),
            ("mktemp", &["/bin/mktemp", "/usr/bin/mktemp"]),
            ("find", &["/usr/bin/find", "/bin/find"]),
            ("xargs", &["/usr/bin/xargs", "/bin/xargs"]),
            ("env", &["/usr/bin/env", "/bin/env"]),
        ]
    };

    for (name, candidates) in host_bins {
        for cand in *candidates {
            if Path::new(cand).exists() {
                ensure_symlink(cand, &system_bin.join(name));
                break;
            }
        }
    }

    // Layer 4: Android OS compatibility shims (getprop, setprop, su, sha256, pm, am, dumpsys, settings, svc, logcat, curl fallback)
    if let Ok(entries) = fs::read_dir(shims_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() {
                if let Some(fname) = path.file_name().and_then(OsStr::to_str) {
                    // Don't overwrite real /usr/bin/curl if host already linked it
                    if fname == "curl" && system_bin.join("curl").exists() {
                        continue;
                    }
                    let target = path.to_string_lossy().to_string();
                    ensure_symlink(&target, &system_bin.join(fname));
                }
            }
        }
    }

    // Fallback built-in Rust applets ONLY when bundled full BusyBox/Toybox is absent (e.g. x86_64 host tests)
    if !have_full_userland {
        let self_exe = env::current_exe()
            .ok()
            .and_then(|p| p.to_str().map(|s| s.to_string()))
            .unwrap_or_else(|| "/usr/bin/ufi-vroot".to_string());
        for applet in applets::APPLET_NAMES {
            ensure_symlink(&self_exe, &system_bin.join(applet));
        }
    }

    // Expose Android 13 Bionic dynamic linker (/system/bin/linker64) when bundled
    let bionic_dir = PathBuf::from(
        env::var("UFI_VROOT_BIONIC").unwrap_or_else(|_| DEFAULT_BIONIC_DIR.into()),
    );
    if bionic_dir.join("bin/linker64").is_file() {
        ensure_symlink(
            "/apex/com.android.runtime/bin/linker64",
            &system_bin.join("linker64"),
        );
    }

    // Expose commonly referenced tools inside /data/data/com.minikano.f50_sms/files/
    for tool in &["curl", "ttyd", "jq", "socat", "iperf3", "sha256", "busybox", "toybox"] {
        let sb = system_bin.join(tool);
        if sb.exists() || fs::symlink_metadata(&sb).is_ok() {
            ensure_symlink(&format!("/system/bin/{tool}"), &app_files.join(tool));
        }
    }

    Ok(())
}

/// Construct the virtual mount namespace inside the current process.
/// Must be called after `unshare(CLONE_NEWNS)`.
fn build_virtual_root_in_current_ns(vroot: &Path) -> Result<(), String> {
    // 1. Make all mounts private so nothing ever propagates back to host namespace.
    do_mount(None, Path::new("/"), None, MS_REC | MS_PRIVATE, None)?;

    // 2. Mount a tiny private tmpfs as the staging new root.
    let stage = PathBuf::from(format!("/tmp/.ufi-vroot-stage.{}", unsafe { getpid() }));
    fs::create_dir_all(&stage).map_err(|e| format!("mkdir stage: {e}"))?;
    do_mount(
        Some(Path::new("tmpfs")),
        &stage,
        Some("tmpfs"),
        0,
        Some("size=4m,mode=0755"),
    )?;

    // 3. Mirror every real top-level entry from host `/` into `$stage`, EXCEPT
    //    the virtualized Android mount points we own exclusively.
    let virtual_top = [
        "data", "sdcard", "storage", "system", "cache", "vendor", "apex", "linkerconfig",
    ];
    let host_entries = fs::read_dir("/").map_err(|e| format!("readdir /: {e}"))?;
    for entry in host_entries.flatten() {
        let name_os = entry.file_name();
        let name = name_os.to_string_lossy();
        if virtual_top.contains(&name.as_ref()) {
            continue;
        }
        let host_path = Path::new("/").join(&name_os);
        let stage_path = stage.join(&name_os);

        let meta = match fs::symlink_metadata(&host_path) {
            Ok(m) => m,
            Err(_) => continue,
        };
        let ft = meta.file_type();
        if ft.is_symlink() {
            if let Ok(target) = fs::read_link(&host_path) {
                let _ = symlink(&target, &stage_path);
            }
        } else if ft.is_dir() {
            fs::create_dir_all(&stage_path)
                .map_err(|e| format!("mkdir {}: {e}", stage_path.display()))?;
            // Bind-mount recursively so submounts (/dev/pts, /sys/fs/..., /proc, /mnt/*) carry over.
            if let Err(err) = do_mount(Some(&host_path), &stage_path, None, MS_BIND | MS_REC, None)
            {
                // Fallback to non-recursive bind if a special host mount rejects recursive bind.
                do_mount(Some(&host_path), &stage_path, None, MS_BIND, None)
                    .map_err(|e2| format!("{err}; fallback failed: {e2}"))?;
            }
        } else if ft.is_file() {
            let _ = fs::OpenOptions::new().create(true).write(true).open(&stage_path);
            let _ = do_mount(Some(&host_path), &stage_path, None, MS_BIND, None);
        }
    }

    // 4. Mount the virtual Android directories backed solely by `$vroot`.
    // /data -> $vroot/data
    let v_data = stage.join("data");
    fs::create_dir_all(&v_data).map_err(|e| format!("mkdir /data: {e}"))?;
    do_mount(Some(&vroot.join("data")), &v_data, None, MS_BIND | MS_REC, None)?;

    // /sdcard -> $vroot/sdcard
    let v_sdcard = stage.join("sdcard");
    fs::create_dir_all(&v_sdcard).map_err(|e| format!("mkdir /sdcard: {e}"))?;
    do_mount(Some(&vroot.join("sdcard")), &v_sdcard, None, MS_BIND | MS_REC, None)?;

    // /storage/emulated/0 -> $vroot/sdcard, /storage/self/primary -> /storage/emulated/0
    let v_emulated0 = stage.join("storage/emulated/0");
    fs::create_dir_all(&v_emulated0).map_err(|e| format!("mkdir /storage/emulated/0: {e}"))?;
    do_mount(Some(&vroot.join("sdcard")), &v_emulated0, None, MS_BIND | MS_REC, None)?;
    let v_self = stage.join("storage/self");
    fs::create_dir_all(&v_self).map_err(|e| format!("mkdir /storage/self: {e}"))?;
    let _ = symlink("/storage/emulated/0", v_self.join("primary"));

    // /cache -> $vroot/cache
    let v_cache = stage.join("cache");
    fs::create_dir_all(&v_cache).map_err(|e| format!("mkdir /cache: {e}"))?;
    do_mount(Some(&vroot.join("cache")), &v_cache, None, MS_BIND | MS_REC, None)?;

    // /system/bin -> $vroot/system_bin, /system/xbin -> /system/bin, /vendor/bin -> /system/bin
    let v_sysbin = stage.join("system/bin");
    fs::create_dir_all(&v_sysbin).map_err(|e| format!("mkdir /system/bin: {e}"))?;
    do_mount(Some(&vroot.join("system_bin")), &v_sysbin, None, MS_BIND | MS_REC, None)?;
    let _ = symlink("/system/bin", stage.join("system/xbin"));
    let v_vendor = stage.join("vendor");
    fs::create_dir_all(&v_vendor).map_err(|e| format!("mkdir /vendor: {e}"))?;
    let _ = symlink("/system/bin", v_vendor.join("bin"));

    // Virtual Android 13 Bionic runtime (/system/lib64, /apex/com.android.runtime/*, /linkerconfig/ld.config.txt)
    // Allows Android NDK / Bionic dynamically linked ARM64 plugin binaries (e.g. openlist-android-arm64)
    // to execute natively on OpenWrt ARM64 without polluting the host root filesystem.
    let bionic_dir = PathBuf::from(
        env::var("UFI_VROOT_BIONIC").unwrap_or_else(|_| DEFAULT_BIONIC_DIR.into()),
    );
    let bionic_bin = bionic_dir.join("bin");
    let bionic_lib64 = bionic_dir.join("lib64");
    if bionic_bin.join("linker64").is_file() && bionic_lib64.is_dir() {
        let v_apex_bin = stage.join("apex/com.android.runtime/bin");
        let v_apex_bionic = stage.join("apex/com.android.runtime/lib64/bionic");
        let v_syslib64 = stage.join("system/lib64");
        let v_linkerconfig = stage.join("linkerconfig");
        fs::create_dir_all(&v_apex_bin).map_err(|e| format!("mkdir /apex/.../bin: {e}"))?;
        fs::create_dir_all(&v_apex_bionic).map_err(|e| format!("mkdir /apex/.../bionic: {e}"))?;
        fs::create_dir_all(&v_syslib64).map_err(|e| format!("mkdir /system/lib64: {e}"))?;
        fs::create_dir_all(&v_linkerconfig).map_err(|e| format!("mkdir /linkerconfig: {e}"))?;

        do_mount(Some(&bionic_bin), &v_apex_bin, None, MS_BIND, None)?;
        do_mount(Some(&bionic_lib64), &v_apex_bionic, None, MS_BIND, None)?;
        do_mount(Some(&bionic_lib64), &v_syslib64, None, MS_BIND, None)?;
        let _ = symlink("/system/lib64", v_vendor.join("lib64"));

        let ld_cfg = concat!(
            "dir.system = /data\n",
            "dir.system = /sdcard\n",
            "dir.system = /storage\n",
            "dir.system = /system/bin\n",
            "dir.system = /tmp\n",
            "dir.system = /opt\n",
            "dir.system = /usr\n",
            "dir.system = /bin\n\n",
            "[system]\n",
            "namespace.default.isolated = false\n",
            "namespace.default.search.paths = /system/lib64:/apex/com.android.runtime/lib64/bionic:/vendor/lib64:/data/local/tmp\n",
        );
        let _ = fs::write(v_linkerconfig.join("ld.config.txt"), ld_cfg);
    }

    // 5. Switch root into `$stage` via pivot_root (preferred), falling back to chroot if host `/` is initramfs.
    let old_root = stage.join(".oldroot");
    fs::create_dir_all(&old_root).map_err(|e| format!("mkdir .oldroot: {e}"))?;
    let c_stage = path_cstr(&stage)?;
    if unsafe { chdir(c_stage.as_ptr()) } != 0 {
        return Err(last_err("chdir(stage)"));
    }

    match do_pivot_root(&stage, &old_root) {
        Ok(()) => {
            let c_slash = cstr("/")?;
            if unsafe { chdir(c_slash.as_ptr()) } != 0 {
                return Err(last_err("chdir(/)"));
            }
            let _ = do_umount_detach(Path::new("/.oldroot"));
            let _ = fs::remove_dir("/.oldroot");
            // Remove the empty staging dir left in shared /tmp
            let _ = fs::remove_dir(&stage);
        }
        Err(_) => {
            // Fallback for initramfs/rootfs environments where pivot_root returns EINVAL.
            let _ = fs::remove_dir(&old_root);
            if unsafe { chroot(c_stage.as_ptr()) } != 0 {
                return Err(last_err("chroot(stage)"));
            }
            let c_slash = cstr("/")?;
            if unsafe { chdir(c_slash.as_ptr()) } != 0 {
                return Err(last_err("chdir(/) after chroot"));
            }
        }
    }

    Ok(())
}

/// Initialize the virtual directory layout and pin a persistent mount namespace at `ns_path`.
fn cmd_init(vroot: &Path, ns_path: &Path, shims_dir: &Path, uploads_dir: &Path) -> Result<(), String> {
    if unsafe { geteuid() } != 0 {
        return Err("ufi-vroot init requires root privileges".into());
    }

    prepare_vroot_layout(vroot, shims_dir, uploads_dir)?;

    if let Some(parent) = ns_path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("mkdir {}: {e}", parent.display()))?;
    }

    // Tear down any previous pinned namespace cleanly before recreating.
    if ns_path.exists() {
        let _ = do_umount_detach(ns_path);
        let _ = fs::remove_file(ns_path);
    }
    fs::OpenOptions::new()
        .create(true)
        .write(true)
        .open(ns_path)
        .map_err(|e| format!("create {}: {e}", ns_path.display()))?;

    let mut ready_fds = [0i32; 2];
    let mut done_fds = [0i32; 2];
    if unsafe { pipe(ready_fds.as_mut_ptr()) } != 0 || unsafe { pipe(done_fds.as_mut_ptr()) } != 0 {
        return Err(last_err("pipe"));
    }

    let pid = unsafe { fork() };
    if pid < 0 {
        return Err(last_err("fork"));
    }

    if pid == 0 {
        // Child: enter new mount namespace, construct virtual root, signal parent, wait for bind.
        unsafe {
            close(ready_fds[0]);
            close(done_fds[1]);
        }
        let res = (|| -> Result<(), String> {
            if unsafe { unshare(CLONE_NEWNS) } != 0 {
                return Err(last_err("unshare(CLONE_NEWNS)"));
            }
            build_virtual_root_in_current_ns(vroot)
        })();
        match res {
            Ok(()) => {
                let ok: [u8; 1] = [1];
                unsafe {
                    let _ = write(ready_fds[1], ok.as_ptr(), 1);
                    close(ready_fds[1]);
                }
                // Wait until parent finishes binding /proc/<pid>/ns/mnt
                let mut buf = [0u8; 1];
                unsafe {
                    let _ = read(done_fds[0], buf.as_mut_ptr(), 1);
                    close(done_fds[0]);
                    _exit(0);
                }
            }
            Err(msg) => {
                let _ = writeln!(io::stderr(), "ufi-vroot child error: {msg}");
                let fail: [u8; 1] = [0];
                unsafe {
                    let _ = write(ready_fds[1], fail.as_ptr(), 1);
                    close(ready_fds[1]);
                    close(done_fds[0]);
                    _exit(1);
                }
            }
        }
    }

    // Parent: wait for child ready, bind-mount child's mount namespace to `ns_path`, then release child.
    unsafe {
        close(ready_fds[1]);
        close(done_fds[0]);
    }
    let mut status_byte = [0u8; 1];
    let n = unsafe { read(ready_fds[0], status_byte.as_mut_ptr(), 1) };
    unsafe { close(ready_fds[0]) };

    let bind_res = if n == 1 && status_byte[0] == 1 {
        let proc_ns = PathBuf::from(format!("/proc/{pid}/ns/mnt"));
        do_mount(Some(&proc_ns), ns_path, None, MS_BIND, None)
    } else {
        Err("vroot helper child failed to initialize mount namespace".into())
    };

    unsafe {
        close(done_fds[1]);
        let mut wstatus = 0i32;
        waitpid(pid, &mut wstatus, 0);
    }

    if let Err(err) = bind_res {
        let _ = fs::remove_file(ns_path);
        return Err(err);
    }

    Ok(())
}

fn cmd_teardown(ns_path: &Path) -> Result<(), String> {
    if ns_path.exists() {
        let _ = do_umount_detach(ns_path);
        let _ = fs::remove_file(ns_path);
    }
    Ok(())
}

fn ns_is_active(ns_path: &Path) -> bool {
    if !ns_path.exists() {
        return false;
    }
    // Check /proc/self/mountinfo for the pinned mountpoint.
    if let Ok(text) = fs::read_to_string("/proc/self/mountinfo") {
        let target = ns_path.to_string_lossy();
        for line in text.lines() {
            let fields: Vec<&str> = line.split_whitespace().collect();
            if fields.len() >= 5 && fields[4] == target {
                return true;
            }
        }
    }
    false
}

fn enter_vroot(vroot: &Path, ns_path: &Path, shims_dir: &Path, uploads_dir: &Path) -> Result<(), String> {
    if ns_is_active(ns_path) {
        if let Ok(f) = fs::File::open(ns_path) {
            if unsafe { setns(f.as_raw_fd(), CLONE_NEWNS) } == 0 {
                return Ok(());
            }
            // If setns returns EINVAL/ENOSYS (e.g. under qemu-user emulation or stale ns),
            // cleanly fall back to creating a fresh private mount namespace backed by the
            // exact same persistent vroot directory.
            let err = io::Error::last_os_error();
            let raw = err.raw_os_error().unwrap_or(0);
            if raw != 22 && raw != 38 {
                return Err(format!("setns(CLONE_NEWNS): {err}"));
            }
        }
    }

    // Fallback: lazily create a private mount namespace for this invocation.
    prepare_vroot_layout(vroot, shims_dir, uploads_dir)?;
    if unsafe { unshare(CLONE_NEWNS) } != 0 {
        return Err(last_err("unshare(CLONE_NEWNS)"));
    }
    build_virtual_root_in_current_ns(vroot)
}

fn configure_vroot_env(vroot: &Path) {
    let default_path = "/system/bin:/data/local/tmp:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/opt/mu300/bin";
    env::set_var("PATH", default_path);
    env::set_var("HOME", "/data/local/tmp");
    env::set_var("EXTERNAL_STORAGE", "/sdcard");
    env::set_var("ANDROID_DATA", "/data");
    env::set_var("ANDROID_ROOT", "/system");
    env::set_var("UFI_VROOT", "1");
    env::set_var("UFI_OPENWRT", "1");
    env::set_var("UFI_VROOT_HOST_DIR", vroot);
}

fn set_nonblocking(fd: i32) {
    unsafe {
        let flags = fcntl(fd, F_GETFL, 0);
        if flags >= 0 {
            fcntl(fd, F_SETFL, flags | O_NONBLOCK);
        }
    }
}

/// Run a command inside the virtual root with process-group timeout and combined stdout/stderr streaming.
fn cmd_run(
    vroot: &Path,
    ns_path: &Path,
    shims_dir: &Path,
    uploads_dir: &Path,
    timeout_ms: u64,
    argv: &[String],
) -> Result<i32, String> {
    if argv.is_empty() {
        return Err("missing command".into());
    }

    let mut out_fds = [0i32; 2];
    if unsafe { pipe(out_fds.as_mut_ptr()) } != 0 {
        return Err(last_err("pipe"));
    }

    let pid = unsafe { fork() };
    if pid < 0 {
        unsafe {
            close(out_fds[0]);
            close(out_fds[1]);
        }
        return Err(last_err("fork"));
    }

    if pid == 0 {
        // Child process
        unsafe {
            close(out_fds[0]);
            setsid();
            dup2(out_fds[1], 1);
            dup2(out_fds[1], 2);
            close(out_fds[1]);
        }

        if let Err(err) = enter_vroot(vroot, ns_path, shims_dir, uploads_dir) {
            let msg = format!("ufi-vroot enter failed: {err}\n");
            unsafe {
                let _ = write(2, msg.as_ptr(), msg.len());
                _exit(126);
            }
        }

        configure_vroot_env(vroot);
        let _ = env::set_current_dir("/data/local/tmp");

        let c_args: Vec<CString> = match argv.iter().map(|s| cstr(s)).collect() {
            Ok(v) => v,
            Err(err) => {
                let msg = format!("ufi-vroot invalid arg: {err}\n");
                unsafe {
                    let _ = write(2, msg.as_ptr(), msg.len());
                    _exit(126);
                }
            }
        };
        let mut ptrs: Vec<*const c_char> = c_args.iter().map(|c| c.as_ptr()).collect();
        ptrs.push(std::ptr::null());

        unsafe {
            execvp(ptrs[0], ptrs.as_ptr());
            let err = last_err("execvp");
            let msg = format!("ufi-vroot {err}\n");
            let _ = write(2, msg.as_ptr(), msg.len());
            _exit(127);
        }
    }

    // Parent: stream output until EOF or timeout.
    unsafe { close(out_fds[1]) };
    let rfd = out_fds[0];
    set_nonblocking(rfd);

    let deadline = if timeout_ms > 0 {
        Some(Instant::now() + Duration::from_millis(timeout_ms))
    } else {
        None
    };

    let mut stdout = io::stdout();
    let mut buf = [0u8; 8192];
    let mut timed_out = false;
    let mut child_done = false;
    let mut child_status = 0i32;

    loop {
        let wait_ms = match deadline {
            Some(dl) => {
                let now = Instant::now();
                if now >= dl {
                    timed_out = true;
                    break;
                }
                let rem = dl.duration_since(now).as_millis();
                rem.min(200) as i32
            }
            None => 200,
        };

        let mut pfd = PollFd {
            fd: rfd,
            events: POLLIN,
            revents: 0,
        };
        let prc = unsafe { poll(&mut pfd, 1, wait_ms) };
        if prc > 0 {
            let n = unsafe { read(rfd, buf.as_mut_ptr(), buf.len()) };
            if n > 0 {
                let _ = stdout.write_all(&buf[..n as usize]);
                let _ = stdout.flush();
            } else if n == 0 {
                // Pipe EOF: shell and any foreground children closed stdout/stderr.
                break;
            }
        }

        if !child_done {
            let w = unsafe { waitpid(pid, &mut child_status, WNOHANG) };
            if w == pid {
                child_done = true;
                // Drain any remaining buffered output without hanging if a detached daemon kept fd open.
                loop {
                    let mut drain_pfd = PollFd {
                        fd: rfd,
                        events: POLLIN,
                        revents: 0,
                    };
                    if unsafe { poll(&mut drain_pfd, 1, 20) } <= 0 {
                        break;
                    }
                    let n = unsafe { read(rfd, buf.as_mut_ptr(), buf.len()) };
                    if n <= 0 {
                        break;
                    }
                    let _ = stdout.write_all(&buf[..n as usize]);
                }
                let _ = stdout.flush();
                break;
            }
        }
    }

    unsafe { close(rfd) };

    if timed_out {
        // Kill the entire process group of the timed-out command.
        unsafe {
            kill(-pid, SIGTERM);
        }
        std::thread::sleep(Duration::from_millis(100));
        unsafe {
            kill(-pid, SIGKILL);
            let _ = waitpid(pid, &mut child_status, 0);
        }
        let _ = writeln!(stdout, "\n[timeout {}ms]", timeout_ms);
        let _ = stdout.flush();
        return Ok(124);
    }

    if !child_done {
        unsafe {
            let _ = waitpid(pid, &mut child_status, 0);
        }
    }

    let code = if (child_status & 0x7f) == 0 {
        (child_status >> 8) & 0xff
    } else {
        128 + (child_status & 0x7f)
    };
    Ok(code)
}

fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out
}

fn cmd_status(vroot: &Path, ns_path: &Path) {
    let active = ns_is_active(ns_path);
    let data_exists = vroot.join("data").is_dir();
    let sdcard_exists = vroot.join("sdcard").is_dir();
    let host_data_clean = !Path::new("/data").exists();
    let host_sdcard_clean = !Path::new("/sdcard").exists();
    println!(
        "{{\"active\":{},\"vroot\":\"{}\",\"ns_path\":\"{}\",\"data_ready\":{},\"sdcard_ready\":{},\"host_root_clean\":{}}}",
        active,
        json_escape(&vroot.to_string_lossy()),
        json_escape(&ns_path.to_string_lossy()),
        data_exists,
        sdcard_exists,
        host_data_clean && host_sdcard_clean
    );
}

fn print_usage() {
    eprintln!(
        "Usage:\n  \
         ufi-vroot init [--root DIR] [--ns PATH] [--shims DIR] [--uploads DIR]\n  \
         ufi-vroot teardown [--ns PATH]\n  \
         ufi-vroot status [--root DIR] [--ns PATH]\n  \
         ufi-vroot sh [--root DIR] [--ns PATH] [--shims DIR] [--uploads DIR] [--timeout MS] <command>\n  \
         ufi-vroot exec [--root DIR] [--ns PATH] [--shims DIR] [--uploads DIR] [--timeout MS] -- <cmd> [args...]\n  \
         ufi-vroot httpd [--listen ADDR:PORT] [--www DIR] [--cgi SCRIPT] [--api-prefix /api]"
    );
}

fn main() -> ExitCode {
    if let Some(code) = applets::try_dispatch_multicall() {
        return code;
    }

    let args: Vec<String> = env::args().skip(1).collect();
    if args.is_empty() {
        print_usage();
        return ExitCode::from(2);
    }

    let subcmd = args[0].as_str();
    let mut vroot = PathBuf::from(env::var("UFI_VROOT_DIR").unwrap_or_else(|_| DEFAULT_VROOT.into()));
    let mut ns_path = PathBuf::from(env::var("UFI_VROOT_NS").unwrap_or_else(|_| DEFAULT_NS_PATH.into()));
    let mut shims_dir = PathBuf::from(env::var("UFI_VROOT_SHIMS").unwrap_or_else(|_| DEFAULT_SHIMS_DIR.into()));
    let mut uploads_dir = PathBuf::from(env::var("UFI_VROOT_UPLOADS").unwrap_or_else(|_| DEFAULT_UPLOADS_DIR.into()));
    let mut timeout_ms: u64 = 100_000;
    let mut listen_addr = String::from("0.0.0.0:2333");
    let mut www_dir = PathBuf::from("/usr/share/ufi-tools/www");
    let mut cgi_script = PathBuf::from("/usr/share/ufi-tools/www/cgi-bin/ufi-api");
    let mut api_prefix = String::from("/api");
    let mut rest: Vec<String> = Vec::new();

    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "--" => {
                rest.extend_from_slice(&args[i + 1..]);
                break;
            }
            "--root" if i + 1 < args.len() => {
                vroot = PathBuf::from(&args[i + 1]);
                i += 2;
            }
            "--ns" if i + 1 < args.len() => {
                ns_path = PathBuf::from(&args[i + 1]);
                i += 2;
            }
            "--shims" if i + 1 < args.len() => {
                shims_dir = PathBuf::from(&args[i + 1]);
                i += 2;
            }
            "--uploads" if i + 1 < args.len() => {
                uploads_dir = PathBuf::from(&args[i + 1]);
                i += 2;
            }
            "--timeout" if i + 1 < args.len() => {
                timeout_ms = args[i + 1].parse::<u64>().unwrap_or(100_000);
                i += 2;
            }
            "--listen" if i + 1 < args.len() => {
                listen_addr = args[i + 1].clone();
                i += 2;
            }
            "--www" if i + 1 < args.len() => {
                www_dir = PathBuf::from(&args[i + 1]);
                i += 2;
            }
            "--cgi" if i + 1 < args.len() => {
                cgi_script = PathBuf::from(&args[i + 1]);
                i += 2;
            }
            "--api-prefix" if i + 1 < args.len() => {
                api_prefix = args[i + 1].clone();
                i += 2;
            }
            _ => {
                rest.extend_from_slice(&args[i..]);
                break;
            }
        }
    }

    match subcmd {
        "httpd" => {
            let cfg = httpd::HttpdConfig {
                listen: listen_addr,
                www_dir,
                cgi_script,
                api_prefix,
            };
            match httpd::run_httpd(cfg) {
                Ok(()) => ExitCode::SUCCESS,
                Err(e) => {
                    eprintln!("ufi-vroot httpd: {e}");
                    ExitCode::FAILURE
                }
            }
        }
        "init" => match cmd_init(&vroot, &ns_path, &shims_dir, &uploads_dir) {
            Ok(()) => ExitCode::SUCCESS,
            Err(e) => {
                eprintln!("ufi-vroot init: {e}");
                ExitCode::FAILURE
            }
        },
        "teardown" => match cmd_teardown(&ns_path) {
            Ok(()) => ExitCode::SUCCESS,
            Err(e) => {
                eprintln!("ufi-vroot teardown: {e}");
                ExitCode::FAILURE
            }
        },
        "status" => {
            cmd_status(&vroot, &ns_path);
            ExitCode::SUCCESS
        }
        "sh" => {
            let cmd = if rest.is_empty() {
                let mut stdin_cmd = String::new();
                if io::stdin().read_to_string(&mut stdin_cmd).is_err() || stdin_cmd.trim().is_empty() {
                    eprintln!("ufi-vroot sh: command required");
                    return ExitCode::from(2);
                }
                stdin_cmd
            } else {
                rest.join(" ")
            };
            // Prefer our bundled full BusyBox ash (/system/bin/sh with ASH_BASH_COMPAT)
            // inside the virtual mount namespace, falling back to /bin/sh if absent.
            let sh_path = if vroot.join("system_bin/sh").exists() {
                "/system/bin/sh"
            } else {
                "/bin/sh"
            };
            let argv = vec![sh_path.to_string(), "-c".to_string(), cmd];
            match cmd_run(&vroot, &ns_path, &shims_dir, &uploads_dir, timeout_ms, &argv) {
                Ok(code) => ExitCode::from((code & 0xff) as u8),
                Err(e) => {
                    eprintln!("ufi-vroot sh: {e}");
                    ExitCode::FAILURE
                }
            }
        }
        "exec" => match cmd_run(&vroot, &ns_path, &shims_dir, &uploads_dir, timeout_ms, &rest) {
            Ok(code) => ExitCode::from((code & 0xff) as u8),
            Err(e) => {
                eprintln!("ufi-vroot exec: {e}");
                ExitCode::FAILURE
            }
        },
        _ => {
            print_usage();
            ExitCode::from(2)
        }
    }
}
