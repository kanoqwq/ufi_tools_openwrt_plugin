//! Multi-call Android / Toybox / GNU-compatible CLI applets built into `ufi-vroot`.
//!
//! Why: OpenWrt's BusyBox omits or restricts flags that published UFI-TOOLS plugins
//! expect from Android's Toybox / GNU coreutils (e.g. `ps -ef`, `chmod 777 -Rf`,
//! `pkill -f`, `pgrep -f`, `stat -c %s`, `base64 -d`, `du -sb`, `timeout 2s`,
//! `nohup`, `whoami`, `unzip -o ... -d ...`, `realpath`, `dos2unix`).
//!
//! `ufi-vroot` symlinks these applet names inside the virtual `/system/bin/` directory
//! (first in `PATH` inside the mount namespace), so plugins work unmodified while the
//! real OpenWrt `/bin` and `/usr/bin` remain completely untouched.

use std::collections::HashSet;
use std::env;
use std::ffi::CString;
use std::fs;
use std::io::{self, Read, Write};
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::{MetadataExt, PermissionsExt};
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode, Stdio};
use std::thread;
use std::time::{Duration, Instant};

const SIGHUP: i32 = 1;
const SIGKILL: i32 = 9;
const SIGTERM: i32 = 15;
const SIG_IGN: usize = 1;

extern "C" {
    fn getuid() -> u32;
    fn getpid() -> i32;
    fn getppid() -> i32;
    fn kill(pid: i32, sig: i32) -> i32;
    fn setpgid(pid: i32, pgid: i32) -> i32;
    fn signal(sig: i32, handler: usize) -> usize;
}

pub const APPLET_NAMES: &[&str] = &[
    "ps", "chmod", "pgrep", "pkill", "pidof", "killall",
    "stat", "base64", "du", "timeout", "nohup", "whoami",
    "realpath", "dos2unix", "unzip",
];

/// If argv[0] basename matches one of our built-in applets, dispatch it and return Some(ExitCode).
pub fn try_dispatch_multicall() -> Option<ExitCode> {
    let argv0 = env::args().next()?;
    let base = Path::new(&argv0).file_name()?.to_str()?;
    let args: Vec<String> = env::args().skip(1).collect();
    let code = match base {
        "ps" => applet_ps(&args),
        "chmod" => applet_chmod(&args),
        "pgrep" => applet_pgrep_pkill(false, &args),
        "pkill" => applet_pgrep_pkill(true, &args),
        "pidof" => applet_pidof(&args),
        "killall" => applet_killall(&args),
        "stat" => applet_stat(&args),
        "base64" => applet_base64(&args),
        "du" => applet_du(&args),
        "timeout" => applet_timeout(&args),
        "nohup" => applet_nohup(&args),
        "whoami" => applet_whoami(),
        "realpath" => applet_realpath(&args),
        "dos2unix" => applet_dos2unix(&args),
        "unzip" => applet_unzip(&args),
        _ => return None,
    };
    Some(ExitCode::from((code & 0xff) as u8))
}

// ---------------------------------------------------------------------------
// Process table helpers (used by ps, pgrep, pkill, pidof, killall)
// ---------------------------------------------------------------------------

struct ProcEntry {
    pid: i32,
    ppid: i32,
    uid: u32,
    user: String,
    state: String,
    comm: String,
    cmdline: String,
    vsz_kb: u64,
    rss_kb: u64,
    cpu_sec: u64,
}

fn uid_to_name(uid: u32) -> String {
    if uid == 0 {
        return "root".into();
    }
    if let Ok(txt) = fs::read_to_string("/etc/passwd") {
        for ln in txt.lines() {
            let mut it = ln.split(':');
            let name = it.next().unwrap_or("");
            let _pw = it.next();
            let id = it.next().and_then(|s| s.parse::<u32>().ok());
            if id == Some(uid) && !name.is_empty() {
                return name.to_string();
            }
        }
    }
    uid.to_string()
}

fn read_all_procs() -> Vec<ProcEntry> {
    let mut out = Vec::new();
    let entries = match fs::read_dir("/proc") {
        Ok(e) => e,
        Err(_) => return out,
    };
    let mut pids: Vec<i32> = Vec::new();
    for entry in entries.flatten() {
        if let Some(name) = entry.file_name().to_str() {
            if let Ok(pid) = name.parse::<i32>() {
                if pid > 0 {
                    pids.push(pid);
                }
            }
        }
    }
    pids.sort_unstable();

    for pid in pids {
        let pdir = format!("/proc/{pid}");
        let stat_txt = match fs::read_to_string(format!("{pdir}/stat")) {
            Ok(s) => s,
            Err(_) => continue,
        };
        // Parse `/proc/<pid>/stat`: `<pid> (<comm>) <state> <ppid> ...`
        let open_p = match stat_txt.find('(') {
            Some(i) => i,
            None => continue,
        };
        let close_p = match stat_txt.rfind(')') {
            Some(i) if i > open_p => i,
            _ => continue,
        };
        let comm = stat_txt[open_p + 1..close_p].to_string();
        let rest: Vec<&str> = stat_txt[close_p + 1..].split_whitespace().collect();
        if rest.len() < 22 {
            continue;
        }
        let state = rest[0].to_string();
        let ppid = rest[1].parse::<i32>().unwrap_or(0);
        let utime = rest[11].parse::<u64>().unwrap_or(0);
        let stime = rest[12].parse::<u64>().unwrap_or(0);
        let vsize = rest[20].parse::<u64>().unwrap_or(0);
        let rss_pages = rest[21].parse::<u64>().unwrap_or(0);

        let uid = fs::metadata(&pdir).map(|m| m.uid()).unwrap_or(0);
        let user = uid_to_name(uid);

        let cmdline = match fs::read(format!("{pdir}/cmdline")) {
            Ok(bytes) if !bytes.is_empty() => {
                let mut parts: Vec<String> = Vec::new();
                for slice in bytes.split(|&b| b == 0) {
                    if !slice.is_empty() {
                        parts.push(String::from_utf8_lossy(slice).into_owned());
                    }
                }
                if parts.is_empty() {
                    format!("[{comm}]")
                } else {
                    parts.join(" ")
                }
            }
            _ => format!("[{comm}]"),
        };

        out.push(ProcEntry {
            pid,
            ppid,
            uid,
            user,
            state,
            comm,
            cmdline,
            vsz_kb: vsize / 1024,
            rss_kb: rss_pages * 4,
            cpu_sec: (utime + stime) / 100,
        });
    }
    out
}

fn ancestor_pids() -> HashSet<i32> {
    let mut set = HashSet::new();
    let me = unsafe { getpid() };
    let mut cur = me;
    set.insert(me);
    let pp = unsafe { getppid() };
    if pp > 1 {
        set.insert(pp);
    }
    for _ in 0..8 {
        if cur <= 1 {
            break;
        }
        if let Ok(st) = fs::read_to_string(format!("/proc/{cur}/stat")) {
            if let Some(rp) = st.rfind(')') {
                let rest: Vec<&str> = st[rp + 1..].split_whitespace().collect();
                if rest.len() >= 2 {
                    if let Ok(p) = rest[1].parse::<i32>() {
                        if p <= 1 || set.contains(&p) {
                            break;
                        }
                        set.insert(p);
                        cur = p;
                        continue;
                    }
                }
            }
        }
        break;
    }
    set
}

fn parse_signal(spec: &str) -> Option<i32> {
    let s = spec.trim().trim_start_matches('-').to_ascii_uppercase();
    let s = s.strip_prefix("SIG").unwrap_or(&s);
    if let Ok(n) = s.parse::<i32>() {
        return Some(n);
    }
    match s {
        "HUP" => Some(1),
        "INT" => Some(2),
        "QUIT" => Some(3),
        "ABRT" => Some(6),
        "KILL" => Some(9),
        "USR1" => Some(10),
        "USR2" => Some(12),
        "PIPE" => Some(13),
        "ALRM" => Some(14),
        "TERM" => Some(15),
        "CONT" => Some(18),
        "STOP" => Some(19),
        _ => None,
    }
}

// ---------------------------------------------------------------------------
// 1. ps (-ef, -A, -e, aux, -aux, -w, plain)
// ---------------------------------------------------------------------------

fn applet_ps(args: &[String]) -> i32 {
    let mut aux_mode = false;
    let mut custom_cols: Option<Vec<String>> = None;
    let mut i = 0;
    while i < args.len() {
        let a = args[i].as_str();
        if a == "aux" || a == "-aux" || a == "axu" || a == "-u" {
            aux_mode = true;
        } else if a == "-o" && i + 1 < args.len() {
            custom_cols = Some(
                args[i + 1]
                    .split(',')
                    .map(|s| s.trim().to_ascii_lowercase())
                    .collect(),
            );
            i += 2;
            continue;
        } else if let Some(rest) = a.strip_prefix("-o") {
            if !rest.is_empty() {
                custom_cols = Some(
                    rest.split(',')
                        .map(|s| s.trim().to_ascii_lowercase())
                        .collect(),
                );
            }
        }
        i += 1;
    }

    let procs = read_all_procs();
    let stdout = io::stdout();
    let mut out = io::BufWriter::new(stdout.lock());

    if let Some(cols) = custom_cols {
        for p in &procs {
            let vals: Vec<String> = cols
                .iter()
                .map(|c| match c.as_str() {
                    "pid" => p.pid.to_string(),
                    "ppid" => p.ppid.to_string(),
                    "uid" => p.uid.to_string(),
                    "user" | "ruser" => p.user.clone(),
                    "comm" | "name" => p.comm.clone(),
                    "args" | "cmd" | "command" => p.cmdline.clone(),
                    "stat" | "state" | "s" => p.state.clone(),
                    "vsz" => p.vsz_kb.to_string(),
                    "rss" => p.rss_kb.to_string(),
                    _ => "-".into(),
                })
                .collect();
            let _ = writeln!(out, "{}", vals.join(" "));
        }
        return 0;
    }

    if aux_mode {
        let _ = writeln!(out, "USER       PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND");
        for p in &procs {
            let mm = p.cpu_sec / 60;
            let ss = p.cpu_sec % 60;
            let _ = writeln!(
                out,
                "{:<8} {:>5}  0.0  0.0 {:>6} {:>5} ?        {:<4} 00:00 {:>2}:{:02} {}",
                p.user, p.pid, p.vsz_kb, p.rss_kb, p.state, mm, ss, p.cmdline
            );
        }
    } else {
        // Standard POSIX/Android `ps -ef` format: column 2 ($2) is ALWAYS PID!
        let _ = writeln!(out, "UID        PID  PPID  C STIME TTY          TIME CMD");
        for p in &procs {
            let hh = p.cpu_sec / 3600;
            let mm = (p.cpu_sec % 3600) / 60;
            let ss = p.cpu_sec % 60;
            let _ = writeln!(
                out,
                "{:<8} {:>5} {:>5}  0 00:00 ?        {:02}:{:02}:{:02} {}",
                p.user, p.pid, p.ppid, hh, mm, ss, p.cmdline
            );
        }
    }
    let _ = out.flush();
    0
}

// ---------------------------------------------------------------------------
// 2. chmod (supports flags ANYWHERE, e.g. `chmod 777 -Rf /data/openlist`, octal & symbolic)
// ---------------------------------------------------------------------------

fn apply_symbolic_mode(cur: u32, spec: &str) -> Result<u32, String> {
    let mut mode = cur & 0o7777;
    for clause in spec.split(',') {
        if clause.is_empty() {
            continue;
        }
        let bytes = clause.as_bytes();
        let mut idx = 0;
        let mut who = 0u32;
        while idx < bytes.len() {
            match bytes[idx] {
                b'u' => who |= 0o4700,
                b'g' => who |= 0o2070,
                b'o' => who |= 0o1007,
                b'a' => who |= 0o7777,
                _ => break,
            }
            idx += 1;
        }
        if who == 0 {
            who = 0o7777;
        }
        if idx >= bytes.len() {
            return Err(format!("invalid mode: {spec}"));
        }
        while idx < bytes.len() {
            let op = bytes[idx];
            if op != b'+' && op != b'-' && op != b'=' {
                return Err(format!("invalid mode: {spec}"));
            }
            idx += 1;
            let mut perm = 0u32;
            while idx < bytes.len() && bytes[idx] != b'+' && bytes[idx] != b'-' && bytes[idx] != b'=' {
                match bytes[idx] {
                    b'r' => perm |= 0o444,
                    b'w' => perm |= 0o222,
                    b'x' => perm |= 0o111,
                    b'X' => {
                        if (cur & 0o111) != 0 {
                            perm |= 0o111;
                        }
                    }
                    b's' => perm |= 0o6000,
                    b't' => perm |= 0o1000,
                    _ => return Err(format!("invalid mode: {spec}")),
                }
                idx += 1;
            }
            let masked = perm & who;
            match op {
                b'+' => mode |= masked,
                b'-' => mode &= !masked,
                b'=' => {
                    mode = (mode & !(who & 0o0777)) | masked;
                }
                _ => {}
            }
        }
    }
    Ok(mode)
}

fn chmod_one(path: &Path, mode_spec: &str, octal: Option<u32>, recursive: bool, force: bool) -> i32 {
    let mut rc = 0;
    let meta = match fs::symlink_metadata(path) {
        Ok(m) => m,
        Err(e) => {
            if !force {
                eprintln!("chmod: {}: {e}", path.display());
                return 1;
            }
            return 0;
        }
    };

    if !meta.file_type().is_symlink() {
        let cur = meta.permissions().mode();
        let new_mode = match octal {
            Some(m) => m,
            None => match apply_symbolic_mode(cur, mode_spec) {
                Ok(m) => m,
                Err(e) => {
                    eprintln!("chmod: {e}");
                    return 1;
                }
            },
        };
        if let Err(e) = fs::set_permissions(path, fs::Permissions::from_mode(new_mode)) {
            if !force {
                eprintln!("chmod: {}: {e}", path.display());
                rc = 1;
            }
        }
    }

    if recursive && meta.file_type().is_dir() {
        if let Ok(entries) = fs::read_dir(path) {
            for entry in entries.flatten() {
                if chmod_one(&entry.path(), mode_spec, octal, true, force) != 0 {
                    rc = 1;
                }
            }
        }
    }
    rc
}

fn applet_chmod(args: &[String]) -> i32 {
    let mut recursive = false;
    let mut force = false;
    let mut positional: Vec<String> = Vec::new();
    let mut end_opts = false;

    for a in args {
        if !end_opts && a == "--" {
            end_opts = true;
            continue;
        }
        // Distinguish flags (-R, -f, -Rf, -v, --recursive) from symbolic mode (-x, -rwx)
        if !end_opts && a.starts_with('-') && a.len() >= 2 {
            if a == "--recursive" {
                recursive = true;
                continue;
            }
            if a == "--silent" || a == "--quiet" {
                force = true;
                continue;
            }
            if a == "--verbose" || a == "--changes" {
                continue;
            }
            // If all chars after '-' are in [R, f, v, c] (or 'r' combined with R/f), treat as option
            let flags = &a[1..];
            let is_opt = !flags.is_empty()
                && flags.chars().all(|c| matches!(c, 'R' | 'f' | 'v' | 'c'))
                || (flags.len() >= 2 && flags.chars().all(|c| matches!(c, 'R' | 'r' | 'f' | 'v' | 'c')));
            if is_opt {
                if flags.contains('R') || flags.contains('r') {
                    recursive = true;
                }
                if flags.contains('f') {
                    force = true;
                }
                continue;
            }
        }
        positional.push(a.clone());
    }

    if positional.len() < 2 {
        if !force {
            eprintln!("chmod: missing operand");
            return 1;
        }
        return 0;
    }

    let mode_spec = &positional[0];
    let octal = if mode_spec.chars().all(|c| ('0'..='7').contains(&c)) && !mode_spec.is_empty() {
        u32::from_str_radix(mode_spec, 8).ok()
    } else {
        None
    };

    let mut rc = 0;
    for target in &positional[1..] {
        if chmod_one(Path::new(target), mode_spec, octal, recursive, force) != 0 {
            rc = 1;
        }
    }
    rc
}

// ---------------------------------------------------------------------------
// 3. pgrep & pkill
// ---------------------------------------------------------------------------

fn applet_pgrep_pkill(do_kill: bool, args: &[String]) -> i32 {
    let mut full = false;
    let mut exact = false;
    let mut ignore_case = false;
    let mut list_name = false;
    let mut newest = false;
    let mut oldest = false;
    let mut sig = SIGTERM;
    let mut patterns: Vec<String> = Vec::new();

    let mut i = 0;
    while i < args.len() {
        let a = args[i].as_str();
        if a == "-f" {
            full = true;
        } else if a == "-x" {
            exact = true;
        } else if a == "-i" {
            ignore_case = true;
        } else if a == "-l" {
            list_name = true;
        } else if a == "-n" {
            newest = true;
        } else if a == "-o" {
            oldest = true;
        } else if a == "-s" && i + 1 < args.len() {
            if let Some(s) = parse_signal(&args[i + 1]) {
                sig = s;
            }
            i += 2;
            continue;
        } else if do_kill && a.starts_with('-') && a.len() >= 2 && parse_signal(a).is_some() {
            sig = parse_signal(a).unwrap();
        } else if a.starts_with('-') && a.len() >= 2 && !a.starts_with("--") {
            for ch in a[1..].chars() {
                match ch {
                    'f' => full = true,
                    'x' => exact = true,
                    'i' => ignore_case = true,
                    'l' => list_name = true,
                    'n' => newest = true,
                    'o' => oldest = true,
                    _ => {}
                }
            }
        } else {
            patterns.push(a.to_string());
        }
        i += 1;
    }

    if patterns.is_empty() {
        return 1;
    }

    let skip = ancestor_pids();
    let procs = read_all_procs();
    let mut matched: Vec<&ProcEntry> = Vec::new();

    for p in &procs {
        if skip.contains(&p.pid) {
            continue;
        }
        let hay = if full { &p.cmdline } else { &p.comm };
        let hay_cmp = if ignore_case { hay.to_ascii_lowercase() } else { hay.clone() };
        let hit = patterns.iter().any(|pat| {
            let pat_cmp = if ignore_case { pat.to_ascii_lowercase() } else { pat.clone() };
            if exact {
                hay_cmp == pat_cmp
            } else {
                hay_cmp.contains(&pat_cmp)
            }
        });
        if hit {
            matched.push(p);
        }
    }

    if matched.is_empty() {
        return 1;
    }

    if newest {
        if let Some(last) = matched.last().copied() {
            matched = vec![last];
        }
    } else if oldest {
        if let Some(first) = matched.first().copied() {
            matched = vec![first];
        }
    }

    if do_kill {
        let mut any_ok = false;
        for p in matched {
            if unsafe { kill(p.pid, sig) } == 0 {
                any_ok = true;
            }
        }
        return if any_ok { 0 } else { 1 };
    } else {
        for p in matched {
            if list_name {
                println!("{} {}", p.pid, if full { &p.cmdline } else { &p.comm });
            } else {
                println!("{}", p.pid);
            }
        }
        0
    }
}

// ---------------------------------------------------------------------------
// 4. pidof & killall
// ---------------------------------------------------------------------------

fn proc_matches_name(p: &ProcEntry, name: &str) -> bool {
    if p.comm == name {
        return true;
    }
    if let Some(first) = p.cmdline.split_whitespace().next() {
        if first == name {
            return true;
        }
        if let Some(base) = Path::new(first).file_name().and_then(|s| s.to_str()) {
            if base == name {
                return true;
            }
        }
    }
    false
}

fn applet_pidof(args: &[String]) -> i32 {
    let mut single = false;
    let mut names: Vec<String> = Vec::new();
    for a in args {
        if a == "-s" {
            single = true;
        } else if !a.starts_with('-') {
            names.push(a.clone());
        }
    }
    if names.is_empty() {
        return 1;
    }
    let skip = ancestor_pids();
    let procs = read_all_procs();
    let mut found: Vec<String> = Vec::new();
    for p in procs.iter().rev() {
        if skip.contains(&p.pid) {
            continue;
        }
        if names.iter().any(|n| proc_matches_name(p, n)) {
            found.push(p.pid.to_string());
            if single {
                break;
            }
        }
    }
    if found.is_empty() {
        return 1;
    }
    println!("{}", found.join(" "));
    0
}

fn applet_killall(args: &[String]) -> i32 {
    let mut sig = SIGTERM;
    let mut quiet = false;
    let mut names: Vec<String> = Vec::new();
    let mut i = 0;
    while i < args.len() {
        let a = args[i].as_str();
        if a == "-q" {
            quiet = true;
        } else if a == "-s" && i + 1 < args.len() {
            if let Some(s) = parse_signal(&args[i + 1]) {
                sig = s;
            }
            i += 2;
            continue;
        } else if a.starts_with('-') && a.len() >= 2 && parse_signal(a).is_some() {
            sig = parse_signal(a).unwrap();
        } else if !a.starts_with('-') {
            names.push(a.to_string());
        }
        i += 1;
    }
    if names.is_empty() {
        return 1;
    }
    let skip = ancestor_pids();
    let procs = read_all_procs();
    let mut killed = 0;
    for p in &procs {
        if skip.contains(&p.pid) {
            continue;
        }
        if names.iter().any(|n| proc_matches_name(p, n)) {
            if unsafe { kill(p.pid, sig) } == 0 {
                killed += 1;
            }
        }
    }
    if killed == 0 {
        if !quiet {
            eprintln!("killall: {}: no process killed", names.join(", "));
        }
        return 1;
    }
    0
}

// ---------------------------------------------------------------------------
// 5. stat (-c FMT, -L)
// ---------------------------------------------------------------------------

fn format_mode_rwx(mode: u32) -> String {
    let mut s = String::with_capacity(10);
    let ft = mode & 0o170000;
    s.push(match ft {
        0o040000 => 'd',
        0o120000 => 'l',
        0o060000 => 'b',
        0o020000 => 'c',
        0o010000 => 'p',
        0o140000 => 's',
        _ => '-',
    });
    for shift in [6, 3, 0] {
        let bits = (mode >> shift) & 7;
        s.push(if bits & 4 != 0 { 'r' } else { '-' });
        s.push(if bits & 2 != 0 { 'w' } else { '-' });
        s.push(if bits & 1 != 0 { 'x' } else { '-' });
    }
    s
}

fn format_unix_utc(secs: i64) -> String {
    // Civil date from Unix timestamp (Howard Hinnant algorithm)
    let days = secs.div_euclid(86400);
    let rem = secs.rem_euclid(86400);
    let hh = rem / 3600;
    let mm = (rem % 3600) / 60;
    let ss = rem % 60;
    let z = days + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = (z - era * 146097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = y + if m <= 2 { 1 } else { 0 };
    format!("{year:04}-{m:02}-{d:02} {hh:02}:{mm:02}:{ss:02}.000000000 +0000")
}

fn applet_stat(args: &[String]) -> i32 {
    let mut follow = false;
    let mut fmt: Option<String> = None;
    let mut files: Vec<String> = Vec::new();
    let mut i = 0;
    while i < args.len() {
        let a = args[i].as_str();
        if a == "-L" || a == "--dereference" {
            follow = true;
        } else if (a == "-c" || a == "--format") && i + 1 < args.len() {
            fmt = Some(args[i + 1].clone());
            i += 2;
            continue;
        } else if let Some(rest) = a.strip_prefix("-c") {
            fmt = Some(rest.to_string());
        } else if let Some(rest) = a.strip_prefix("--format=") {
            fmt = Some(rest.to_string());
        } else if !a.starts_with('-') {
            files.push(a.to_string());
        }
        i += 1;
    }

    if files.is_empty() {
        eprintln!("stat: missing operand");
        return 1;
    }

    let mut rc = 0;
    for f in &files {
        let meta = if follow { fs::metadata(f) } else { fs::symlink_metadata(f) };
        let m = match meta {
            Ok(m) => m,
            Err(e) => {
                eprintln!("stat: cannot stat '{f}': {e}");
                rc = 1;
                continue;
            }
        };
        if let Some(ref fstr) = fmt {
            let mut out = String::new();
            let mut chars = fstr.chars().peekable();
            while let Some(c) = chars.next() {
                if c == '%' {
                    if let Some(spec) = chars.next() {
                        match spec {
                            's' => out.push_str(&m.size().to_string()),
                            'Y' => out.push_str(&m.mtime().to_string()),
                            'y' => out.push_str(&format_unix_utc(m.mtime())),
                            'X' => out.push_str(&m.atime().to_string()),
                            'Z' => out.push_str(&m.ctime().to_string()),
                            'a' => out.push_str(&format!("{:o}", m.mode() & 0o7777)),
                            'A' => out.push_str(&format_mode_rwx(m.mode())),
                            'u' => out.push_str(&m.uid().to_string()),
                            'g' => out.push_str(&m.gid().to_string()),
                            'U' => out.push_str(&uid_to_name(m.uid())),
                            'n' => out.push_str(f),
                            'N' => out.push_str(&format!("'{f}'")),
                            'i' => out.push_str(&m.ino().to_string()),
                            'h' => out.push_str(&m.nlink().to_string()),
                            'F' => out.push_str(if m.is_dir() {
                                "directory"
                            } else if m.file_type().is_symlink() {
                                "symbolic link"
                            } else {
                                "regular file"
                            }),
                            '%' => out.push('%'),
                            other => {
                                out.push('%');
                                out.push(other);
                            }
                        }
                    }
                } else {
                    out.push(c);
                }
            }
            println!("{out}");
        } else {
            println!(
                "  File: {f}\n  Size: {}\tBlocks: {}\tMode: {:04o}/{}\n  Modify: {}",
                m.size(),
                m.blocks(),
                m.mode() & 0o7777,
                format_mode_rwx(m.mode()),
                format_unix_utc(m.mtime())
            );
        }
    }
    rc
}

// ---------------------------------------------------------------------------
// 6. base64 (-d, --decode, -w N)
// ---------------------------------------------------------------------------

const B64_ENC: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

fn b64_val(b: u8) -> Option<u8> {
    match b {
        b'A'..=b'Z' => Some(b - b'A'),
        b'a'..=b'z' => Some(b - b'a' + 26),
        b'0'..=b'9' => Some(b - b'0' + 52),
        b'+' | b'-' => Some(62),
        b'/' | b'_' => Some(63),
        _ => None,
    }
}

fn applet_base64(args: &[String]) -> i32 {
    let mut decode = false;
    let mut wrap = 76usize;
    let mut file: Option<String> = None;
    let mut i = 0;
    while i < args.len() {
        let a = args[i].as_str();
        if a == "-d" || a == "-D" || a == "--decode" {
            decode = true;
        } else if (a == "-w" || a == "--wrap") && i + 1 < args.len() {
            wrap = args[i + 1].parse::<usize>().unwrap_or(76);
            i += 2;
            continue;
        } else if let Some(rest) = a.strip_prefix("-w") {
            wrap = rest.parse::<usize>().unwrap_or(76);
        } else if a == "-i" || a == "--ignore-garbage" {
            // ignored (we always skip whitespace)
        } else if a != "-" && !a.starts_with('-') {
            file = Some(a.to_string());
        }
        i += 1;
    }

    let mut input = Vec::new();
    let res = match file {
        Some(ref p) => fs::File::open(p).and_then(|mut f| f.read_to_end(&mut input)),
        None => io::stdin().read_to_end(&mut input),
    };
    if let Err(e) = res {
        eprintln!("base64: {e}");
        return 1;
    }

    let stdout = io::stdout();
    let mut out = io::BufWriter::new(stdout.lock());

    if decode {
        let mut buf = [0u8; 4];
        let mut n = 0usize;
        let mut pad = 0usize;
        for &b in &input {
            if b.is_ascii_whitespace() {
                continue;
            }
            if b == b'=' {
                buf[n] = 0;
                n += 1;
                pad += 1;
            } else if let Some(v) = b64_val(b) {
                buf[n] = v;
                n += 1;
            } else {
                continue;
            }
            if n == 4 {
                let v0 = (buf[0] << 2) | (buf[1] >> 4);
                let _ = out.write_all(&[v0]);
                if pad < 2 {
                    let v1 = (buf[1] << 4) | (buf[2] >> 2);
                    let _ = out.write_all(&[v1]);
                }
                if pad == 0 {
                    let v2 = (buf[2] << 6) | buf[3];
                    let _ = out.write_all(&[v2]);
                }
                n = 0;
                pad = 0;
            }
        }
        if n >= 2 {
            let v0 = (buf[0] << 2) | (buf[1] >> 4);
            let _ = out.write_all(&[v0]);
            if n >= 3 {
                let v1 = (buf[1] << 4) | (buf[2] >> 2);
                let _ = out.write_all(&[v1]);
            }
        }
    } else {
        let mut col = 0usize;
        for chunk in input.chunks(3) {
            let b0 = chunk[0];
            let b1 = if chunk.len() > 1 { chunk[1] } else { 0 };
            let b2 = if chunk.len() > 2 { chunk[2] } else { 0 };
            let enc = [
                B64_ENC[(b0 >> 2) as usize],
                B64_ENC[(((b0 & 3) << 4) | (b1 >> 4)) as usize],
                if chunk.len() > 1 {
                    B64_ENC[(((b1 & 0x0f) << 2) | (b2 >> 6)) as usize]
                } else {
                    b'='
                },
                if chunk.len() > 2 {
                    B64_ENC[(b2 & 0x3f) as usize]
                } else {
                    b'='
                },
            ];
            for ch in enc {
                let _ = out.write_all(&[ch]);
                col += 1;
                if wrap > 0 && col >= wrap {
                    let _ = out.write_all(b"\n");
                    col = 0;
                }
            }
        }
        if col > 0 {
            let _ = out.write_all(b"\n");
        }
    }
    let _ = out.flush();
    0
}

// ---------------------------------------------------------------------------
// 7. du (-s, -b, -k, -m, -h, -c)
// ---------------------------------------------------------------------------

fn du_walk(path: &Path, bytes_mode: bool, summary: bool, human: bool, unit: u64) -> u64 {
    let meta = match fs::symlink_metadata(path) {
        Ok(m) => m,
        Err(_) => return 0,
    };
    let mut total = if bytes_mode {
        meta.size()
    } else {
        meta.blocks() * 512
    };
    if meta.file_type().is_dir() {
        if let Ok(entries) = fs::read_dir(path) {
            for entry in entries.flatten() {
                total += du_walk(&entry.path(), bytes_mode, true, human, unit);
            }
        }
        if !summary {
            print_du_line(total, path, bytes_mode, human, unit);
        }
    }
    total
}

fn print_du_line(bytes: u64, path: &Path, bytes_mode: bool, human: bool, unit: u64) {
    if human {
        let s = if bytes >= 1024 * 1024 * 1024 {
            format!("{:.1}G", bytes as f64 / (1024.0 * 1024.0 * 1024.0))
        } else if bytes >= 1024 * 1024 {
            format!("{:.1}M", bytes as f64 / (1024.0 * 1024.0))
        } else if bytes >= 1024 {
            format!("{:.1}K", bytes as f64 / 1024.0)
        } else {
            format!("{bytes}B")
        };
        println!("{s}\t{}", path.display());
    } else if bytes_mode {
        println!("{bytes}\t{}", path.display());
    } else {
        let v = (bytes + unit - 1) / unit;
        println!("{v}\t{}", path.display());
    }
}

fn applet_du(args: &[String]) -> i32 {
    let mut summary = false;
    let mut bytes_mode = false;
    let mut human = false;
    let mut grand_total = false;
    let mut unit = 1024u64;
    let mut paths: Vec<String> = Vec::new();

    for a in args {
        if a.starts_with('-') && a.len() >= 2 && !a.starts_with("--") {
            for c in a[1..].chars() {
                match c {
                    's' => summary = true,
                    'b' => {
                        bytes_mode = true;
                        unit = 1;
                    }
                    'k' => unit = 1024,
                    'm' => unit = 1024 * 1024,
                    'h' => human = true,
                    'c' => grand_total = true,
                    _ => {}
                }
            }
        } else if !a.starts_with('-') {
            paths.push(a.clone());
        }
    }
    if paths.is_empty() {
        paths.push(".".into());
    }
    let mut sum = 0u64;
    for p in &paths {
        let pb = PathBuf::from(p);
        let t = du_walk(&pb, bytes_mode, summary, human, unit);
        if summary || !pb.is_dir() {
            print_du_line(t, &pb, bytes_mode, human, unit);
        }
        sum += t;
    }
    if grand_total {
        print_du_line(sum, Path::new("total"), bytes_mode, human, unit);
    }
    0
}

// ---------------------------------------------------------------------------
// 8. timeout (supports 2s, 500ms, 1m, 15, -s SIG, -k N)
// ---------------------------------------------------------------------------

fn parse_duration_ms(s: &str) -> Option<u64> {
    let t = s.trim();
    let (num_str, mult) = if let Some(n) = t.strip_suffix("ms") {
        (n, 1.0)
    } else if let Some(n) = t.strip_suffix('s') {
        (n, 1000.0)
    } else if let Some(n) = t.strip_suffix('m') {
        (n, 60_000.0)
    } else if let Some(n) = t.strip_suffix('h') {
        (n, 3_600_000.0)
    } else if let Some(n) = t.strip_suffix('d') {
        (n, 86_400_000.0)
    } else {
        (t, 1000.0)
    };
    let v = num_str.parse::<f64>().ok()?;
    if v < 0.0 {
        return None;
    }
    Some((v * mult) as u64)
}

fn applet_timeout(args: &[String]) -> i32 {
    let mut sig = SIGTERM;
    let mut i = 0;
    while i < args.len() {
        let a = args[i].as_str();
        if (a == "-s" || a == "--signal") && i + 1 < args.len() {
            if let Some(s) = parse_signal(&args[i + 1]) {
                sig = s;
            }
            i += 2;
        } else if (a == "-k" || a == "--kill-after") && i + 1 < args.len() {
            i += 2;
        } else if a == "--foreground" || a == "--preserve-status" {
            i += 1;
        } else if a == "--" {
            i += 1;
            break;
        } else if a.starts_with('-') {
            i += 1;
        } else {
            break;
        }
    }
    if i + 1 >= args.len() {
        eprintln!("timeout: missing operand");
        return 125;
    }
    let dur_ms = match parse_duration_ms(&args[i]) {
        Some(ms) => ms,
        None => {
            eprintln!("timeout: invalid duration '{}'", args[i]);
            return 125;
        }
    };
    let cmd_name = &args[i + 1];
    let cmd_args = &args[i + 2..];

    let mut cmd = Command::new(cmd_name);
    cmd.args(cmd_args);
    unsafe {
        cmd.pre_exec(|| {
            setpgid(0, 0);
            Ok(())
        });
    }
    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            eprintln!("timeout: failed to run '{cmd_name}': {e}");
            return if e.kind() == io::ErrorKind::NotFound { 127 } else { 126 };
        }
    };
    let pid = child.id() as i32;
    let start = Instant::now();
    let limit = Duration::from_millis(dur_ms);

    loop {
        match child.try_wait() {
            Ok(Some(status)) => return status.code().unwrap_or(1),
            Ok(None) => {
                if dur_ms > 0 && start.elapsed() >= limit {
                    unsafe {
                        kill(-pid, sig);
                    }
                    thread::sleep(Duration::from_millis(200));
                    unsafe {
                        kill(-pid, SIGKILL);
                    }
                    let _ = child.wait();
                    return 124;
                }
                thread::sleep(Duration::from_millis(20));
            }
            Err(_) => return 125,
        }
    }
}

// ---------------------------------------------------------------------------
// 9. nohup
// ---------------------------------------------------------------------------

fn applet_nohup(args: &[String]) -> i32 {
    if args.is_empty() {
        eprintln!("nohup: missing operand");
        return 125;
    }
    unsafe {
        signal(SIGHUP, SIG_IGN);
    }
    let err = Command::new(&args[0]).args(&args[1..]).exec();
    eprintln!("nohup: failed to run '{}': {err}", args[0]);
    if err.kind() == io::ErrorKind::NotFound { 127 } else { 126 }
}

// ---------------------------------------------------------------------------
// 10. whoami, realpath, dos2unix
// ---------------------------------------------------------------------------

fn applet_whoami() -> i32 {
    println!("{}", uid_to_name(unsafe { getuid() }));
    0
}

fn applet_realpath(args: &[String]) -> i32 {
    let mut paths: Vec<&str> = Vec::new();
    for a in args {
        if !a.starts_with('-') {
            paths.push(a.as_str());
        }
    }
    if paths.is_empty() {
        return 1;
    }
    let mut rc = 0;
    for p in paths {
        match fs::canonicalize(p) {
            Ok(c) => println!("{}", c.display()),
            Err(_) => {
                // Fallback lexical resolution
                let pb = Path::new(p);
                let abs = if pb.is_absolute() {
                    pb.to_path_buf()
                } else {
                    env::current_dir().unwrap_or_else(|_| PathBuf::from("/")).join(pb)
                };
                println!("{}", abs.display());
                rc = 0;
            }
        }
    }
    rc
}

fn applet_dos2unix(args: &[String]) -> i32 {
    let files: Vec<&str> = args.iter().filter(|a| !a.starts_with('-')).map(|s| s.as_str()).collect();
    if files.is_empty() {
        let mut data = Vec::new();
        if io::stdin().read_to_end(&mut data).is_err() {
            return 1;
        }
        let cleaned: Vec<u8> = data.into_iter().filter(|&b| b != b'\r').collect();
        let _ = io::stdout().write_all(&cleaned);
        return 0;
    }
    let mut rc = 0;
    for f in files {
        match fs::read(f) {
            Ok(data) => {
                let cleaned: Vec<u8> = data.into_iter().filter(|&b| b != b'\r').collect();
                if fs::write(f, &cleaned).is_err() {
                    rc = 1;
                }
            }
            Err(e) => {
                eprintln!("dos2unix: {f}: {e}");
                rc = 1;
            }
        }
    }
    rc
}

// ---------------------------------------------------------------------------
// 11. unzip (-o, -q, -l, -d DIR) using Store(0) & Deflate(8 -> /bin/gunzip gzip-wrapper)
// ---------------------------------------------------------------------------

fn le16(b: &[u8], off: usize) -> u16 {
    u16::from_le_bytes([b[off], b[off + 1]])
}

fn le32(b: &[u8], off: usize) -> u32 {
    u32::from_le_bytes([b[off], b[off + 1], b[off + 2], b[off + 3]])
}

fn inflate_via_gunzip(deflate_raw: &[u8], crc32: u32, uncomp_size: u32) -> Result<Vec<u8>, String> {
    let mut child = Command::new("/bin/gunzip")
        .arg("-c")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("spawn gunzip: {e}"))?;

    let mut hdr = [0u8; 10];
    hdr[0] = 0x1f;
    hdr[1] = 0x8b;
    hdr[2] = 0x08; // deflate
    hdr[9] = 0x03; // Unix
    let mut trailer = [0u8; 8];
    trailer[0..4].copy_from_slice(&crc32.to_le_bytes());
    trailer[4..8].copy_from_slice(&uncomp_size.to_le_bytes());

    let raw_owned = deflate_raw.to_vec();
    let mut cin = child.stdin.take().unwrap();
    let writer = thread::spawn(move || {
        let _ = cin.write_all(&hdr);
        let _ = cin.write_all(&raw_owned);
        let _ = cin.write_all(&trailer);
    });

    let mut out = Vec::with_capacity(uncomp_size as usize);
    if let Some(mut cout) = child.stdout.take() {
        let _ = cout.read_to_end(&mut out);
    }
    let _ = writer.join();
    let status = child.wait().map_err(|e| format!("wait gunzip: {e}"))?;
    if !status.success() {
        return Err("gunzip inflate failed".into());
    }
    Ok(out)
}

fn applet_unzip(args: &[String]) -> i32 {
    // Delegate to real /usr/bin/unzip if installed on host
    if Path::new("/usr/bin/unzip").exists() {
        let _ = Command::new("/usr/bin/unzip").args(args).exec();
    }

    let mut list_only = false;
    let mut quiet = false;
    let mut dest_dir = PathBuf::from(".");
    let mut archive: Option<String> = None;
    let mut i = 0;
    while i < args.len() {
        let a = args[i].as_str();
        if a == "-d" && i + 1 < args.len() {
            dest_dir = PathBuf::from(&args[i + 1]);
            i += 2;
            continue;
        } else if a == "-l" {
            list_only = true;
        } else if a == "-q" || a == "-qq" {
            quiet = true;
        } else if a == "-o" || a == "-n" || a == "-j" {
            // overwrite by default
        } else if !a.starts_with('-') && archive.is_none() {
            archive = Some(a.to_string());
        }
        i += 1;
    }

    let zip_path = match archive {
        Some(p) => p,
        None => {
            eprintln!("unzip: missing archive");
            return 1;
        }
    };
    let data = match fs::read(&zip_path) {
        Ok(d) => d,
        Err(e) => {
            eprintln!("unzip: cannot open {zip_path}: {e}");
            return 1;
        }
    };

    // Locate End of Central Directory (PK\x05\x06)
    let search_start = data.len().saturating_sub(65557);
    let mut eocd = None;
    for pos in (search_start..=data.len().saturating_sub(22)).rev() {
        if &data[pos..pos + 4] == b"PK\x05\x06" {
            eocd = Some(pos);
            break;
        }
    }
    let eocd_pos = match eocd {
        Some(p) => p,
        None => {
            eprintln!("unzip: invalid zip (EOCD not found)");
            return 1;
        }
    };

    let cd_count = le16(&data, eocd_pos + 10) as usize;
    let cd_offset = le32(&data, eocd_pos + 16) as usize;
    if !list_only {
        let _ = fs::create_dir_all(&dest_dir);
    }

    let mut pos = cd_offset;
    for _ in 0..cd_count {
        if pos + 46 > data.len() || &data[pos..pos + 4] != b"PK\x01\x02" {
            break;
        }
        let method = le16(&data, pos + 10);
        let crc32 = le32(&data, pos + 16);
        let comp_size = le32(&data, pos + 20) as usize;
        let uncomp_size = le32(&data, pos + 24);
        let name_len = le16(&data, pos + 28) as usize;
        let extra_len = le16(&data, pos + 30) as usize;
        let comment_len = le16(&data, pos + 32) as usize;
        let ext_attr = le32(&data, pos + 38);
        let local_off = le32(&data, pos + 42) as usize;

        if pos + 46 + name_len > data.len() {
            break;
        }
        let name = String::from_utf8_lossy(&data[pos + 46..pos + 46 + name_len]).into_owned();
        pos += 46 + name_len + extra_len + comment_len;

        if list_only {
            println!("{uncomp_size:>10}  {name}");
            continue;
        }

        // Guard against Zip Slip (../)
        let mut safe_rel = PathBuf::new();
        let mut bad = false;
        for comp in Path::new(&name).components() {
            match comp {
                std::path::Component::Normal(s) => safe_rel.push(s),
                std::path::Component::CurDir => {}
                _ => {
                    bad = true;
                    break;
                }
            }
        }
        if bad || safe_rel.as_os_str().is_empty() {
            continue;
        }
        let out_path = dest_dir.join(&safe_rel);
        if name.ends_with('/') {
            let _ = fs::create_dir_all(&out_path);
            continue;
        }
        if let Some(parent) = out_path.parent() {
            let _ = fs::create_dir_all(parent);
        }

        if local_off + 30 > data.len() || &data[local_off..local_off + 4] != b"PK\x03\x04" {
            eprintln!("unzip: bad local header for {name}");
            return 1;
        }
        let l_name_len = le16(&data, local_off + 26) as usize;
        let l_extra_len = le16(&data, local_off + 28) as usize;
        let data_start = local_off + 30 + l_name_len + l_extra_len;
        if data_start + comp_size > data.len() {
            eprintln!("unzip: truncated entry {name}");
            return 1;
        }
        let comp_bytes = &data[data_start..data_start + comp_size];

        let payload = match method {
            0 => comp_bytes.to_vec(),
            8 => match inflate_via_gunzip(comp_bytes, crc32, uncomp_size) {
                Ok(v) => v,
                Err(e) => {
                    eprintln!("unzip: {name}: {e}");
                    return 1;
                }
            },
            m => {
                eprintln!("unzip: unsupported compression method {m} for {name}");
                return 1;
            }
        };

        if let Err(e) = fs::write(&out_path, &payload) {
            eprintln!("unzip: write {}: {e}", out_path.display());
            return 1;
        }

        let unix_mode = (ext_attr >> 16) & 0o7777;
        if unix_mode != 0 {
            let _ = fs::set_permissions(&out_path, fs::Permissions::from_mode(unix_mode));
        }
        if !quiet {
            println!("  inflating: {}", out_path.display());
        }
    }
    // Touch CString usage cleanly (suppress unused import warnings if any)
    let _ = CString::new(dest_dir.as_os_str().as_bytes());
    0
}
