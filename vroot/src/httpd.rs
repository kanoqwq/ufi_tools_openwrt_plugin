//! Lightweight, zero-dependency HTTP/1.1 + full-header CGI/1.1 server for UFI-TOOLS.
//!
//! Why this exists: OpenWrt's `uhttpd` CGI mode strips non-allowlisted custom HTTP headers
//! (such as `kano-t` and `kano-sign` required by KanoAuth), and `uhttpd-mod-ucode` is not
//! installed in the default MU300 / U30 Pro / E5 base images.
//! This built-in server forwards *every* HTTP header faithfully to the ucode CGI handler
//! (`/usr/share/ufi-tools/www/cgi-bin/ufi-api`), streams request/response bodies (supporting
//! multipart uploads, 8 MiB+ speedtest streams, and live SSE logs), and serves static UI
//! assets directly from `/usr/share/ufi-tools/www`.

use std::collections::HashMap;
use std::fs;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

const MAX_CONCURRENT: usize = 64;
const MAX_HEADER_BYTES: usize = 64 * 1024;
const MAX_HEADERS: usize = 128;

pub struct HttpdConfig {
    pub listen: String,
    pub www_dir: PathBuf,
    pub cgi_script: PathBuf,
    pub api_prefix: String,
}

struct ActiveGuard(Arc<AtomicUsize>);
impl Drop for ActiveGuard {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::AcqRel);
    }
}

pub fn run_httpd(cfg: HttpdConfig) -> Result<(), String> {
    let www_canon = fs::canonicalize(&cfg.www_dir)
        .map_err(|e| format!("canonicalize www {}: {e}", cfg.www_dir.display()))?;
    if !cfg.cgi_script.is_file() {
        return Err(format!("cgi script not found: {}", cfg.cgi_script.display()));
    }

    let listener = TcpListener::bind(&cfg.listen)
        .map_err(|e| format!("bind {}: {e}", cfg.listen))?;
    let local_port = listener.local_addr().map(|a| a.port()).unwrap_or(2333);

    let cfg = Arc::new(HttpdConfig {
        listen: cfg.listen,
        www_dir: www_canon,
        cgi_script: cfg.cgi_script,
        api_prefix: cfg.api_prefix.trim_end_matches('/').to_string(),
    });
    let active = Arc::new(AtomicUsize::new(0));

    for incoming in listener.incoming() {
        let stream = match incoming {
            Ok(s) => s,
            Err(_) => continue,
        };
        let prev = active.fetch_add(1, Ordering::AcqRel);
        if prev >= MAX_CONCURRENT {
            active.fetch_sub(1, Ordering::AcqRel);
            let mut s = stream;
            let _ = write_simple_error(&mut s, 503, "Service Unavailable", "Too many connections");
            continue;
        }
        let guard = ActiveGuard(Arc::clone(&active));
        let cfg_clone = Arc::clone(&cfg);
        let peer = stream.peer_addr().ok();
        let _ = thread::Builder::new()
            .name("ufi-http".into())
            .stack_size(512 * 1024)
            .spawn(move || {
                let _guard = guard;
                handle_connection(stream, peer, local_port, &cfg_clone);
            });
    }
    Ok(())
}

fn handle_connection(
    stream: TcpStream,
    peer: Option<SocketAddr>,
    server_port: u16,
    cfg: &HttpdConfig,
) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(30)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(120)));

    let mut reader = BufReader::with_capacity(16 * 1024, match stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    });
    let mut writer = stream;

    // 1. Request line
    let mut req_line = String::new();
    match read_line_limited(&mut reader, &mut req_line, 8192) {
        Ok(0) | Err(_) => return,
        Ok(_) => {}
    }
    let req_line = req_line.trim_end_matches(&['\r', '\n'][..]);
    let mut parts = req_line.split_whitespace();
    let method = match parts.next() {
        Some(m) if !m.is_empty() => m.to_ascii_uppercase(),
        _ => {
            let _ = write_simple_error(&mut writer, 400, "Bad Request", "Malformed request line");
            return;
        }
    };
    let raw_target = match parts.next() {
        Some(t) if t.starts_with('/') => t.to_string(),
        _ => {
            let _ = write_simple_error(&mut writer, 400, "Bad Request", "Invalid request URI");
            return;
        }
    };
    let protocol = parts.next().unwrap_or("HTTP/1.1").to_string();

    // 2. Request headers
    let mut headers: Vec<(String, String)> = Vec::new();
    let mut header_map: HashMap<String, String> = HashMap::new();
    let mut total_hdr_bytes = 0usize;
    loop {
        let mut line = String::new();
        match read_line_limited(&mut reader, &mut line, 8192) {
            Ok(0) => return,
            Ok(n) => {
                total_hdr_bytes += n;
                if total_hdr_bytes > MAX_HEADER_BYTES || headers.len() >= MAX_HEADERS {
                    let _ = write_simple_error(
                        &mut writer,
                        431,
                        "Request Header Fields Too Large",
                        "Headers too large",
                    );
                    return;
                }
            }
            Err(_) => return,
        }
        let trimmed = line.trim_end_matches(&['\r', '\n'][..]);
        if trimmed.is_empty() {
            break;
        }
        if let Some((k, v)) = trimmed.split_once(':') {
            let key = k.trim().to_string();
            let val = v.trim().to_string();
            let lk = key.to_ascii_lowercase();
            header_map
                .entry(lk)
                .and_modify(|prev| {
                    prev.push_str(", ");
                    prev.push_str(&val);
                })
                .or_insert_with(|| val.clone());
            headers.push((key, val));
        }
    }

    // Honor Expect: 100-continue for curl/multipart uploads
    if let Some(exp) = header_map.get("expect") {
        if exp.to_ascii_lowercase().contains("100-continue") {
            let _ = writer.write_all(b"HTTP/1.1 100 Continue\r\n\r\n");
            let _ = writer.flush();
        }
    }

    let (raw_path, query_string) = match raw_target.split_once('?') {
        Some((p, q)) => (p.to_string(), q.to_string()),
        None => (raw_target.clone(), String::new()),
    };

    let is_api = raw_path == cfg.api_prefix
        || raw_path.starts_with(&format!("{}/", cfg.api_prefix));

    if is_api {
        handle_cgi(
            &method,
            &raw_target,
            &raw_path,
            &query_string,
            &protocol,
            &header_map,
            peer,
            server_port,
            reader,
            &mut writer,
            cfg,
        );
    } else {
        handle_static(&method, &raw_path, &mut writer, &cfg.www_dir);
    }
}

fn read_line_limited<R: BufRead>(r: &mut R, out: &mut String, max_len: usize) -> io::Result<usize> {
    let mut total = 0;
    let mut buf = Vec::new();
    loop {
        let avail = r.fill_buf()?;
        if avail.is_empty() {
            break;
        }
        if let Some(pos) = avail.iter().position(|&b| b == b'\n') {
            let take = pos + 1;
            if total + take > max_len {
                return Err(io::Error::new(io::ErrorKind::InvalidData, "line too long"));
            }
            buf.extend_from_slice(&avail[..take]);
            r.consume(take);
            total += take;
            break;
        } else {
            let len = avail.len();
            if total + len > max_len {
                return Err(io::Error::new(io::ErrorKind::InvalidData, "line too long"));
            }
            buf.extend_from_slice(avail);
            r.consume(len);
            total += len;
        }
    }
    *out = String::from_utf8_lossy(&buf).into_owned();
    Ok(total)
}

#[allow(clippy::too_many_arguments)]
fn handle_cgi(
    method: &str,
    raw_target: &str,
    raw_path: &str,
    query_string: &str,
    protocol: &str,
    header_map: &HashMap<String, String>,
    peer: Option<SocketAddr>,
    server_port: u16,
    mut reader: BufReader<TcpStream>,
    writer: &mut TcpStream,
    cfg: &HttpdConfig,
) {
    let _ = reader.get_ref().set_read_timeout(Some(Duration::from_secs(300)));

    let is_chunked = header_map
        .get("transfer-encoding")
        .map(|v| v.to_ascii_lowercase().contains("chunked"))
        .unwrap_or(false);
    let content_length: usize = if is_chunked {
        0
    } else {
        header_map
            .get("content-length")
            .and_then(|v| v.trim().parse::<usize>().ok())
            .unwrap_or(0)
    };

    let mut cmd = Command::new(&cfg.cgi_script);
    cmd.stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .env("GATEWAY_INTERFACE", "CGI/1.1")
        .env("SERVER_SOFTWARE", "ufi-vroot-httpd/1.0")
        .env("SERVER_PROTOCOL", protocol)
        .env("SERVER_PORT", server_port.to_string())
        .env("SERVER_NAME", header_map.get("host").map(|s| s.as_str()).unwrap_or("localhost"))
        .env("REQUEST_METHOD", method)
        .env("REQUEST_URI", raw_target)
        .env("PATH_INFO", raw_path)
        .env("QUERY_STRING", query_string)
        .env("SCRIPT_NAME", "/cgi-bin/ufi-api")
        .env("SCRIPT_FILENAME", &cfg.cgi_script)
        .env("DOCUMENT_ROOT", &cfg.www_dir)
        .env("REDIRECT_STATUS", "200")
        .env("REMOTE_ADDR", peer.map(|a| a.ip().to_string()).unwrap_or_else(|| "127.0.0.1".into()));

    if let Some(ct) = header_map.get("content-type") {
        cmd.env("CONTENT_TYPE", ct);
    }
    if !is_chunked && content_length > 0 {
        cmd.env("CONTENT_LENGTH", content_length.to_string());
    }

    // Forward EVERY HTTP request header as HTTP_<UPPER_UNDERSCORE>
    for (k, v) in header_map {
        if k == "content-type" || k == "content-length" {
            continue;
        }
        let mut env_k = String::with_capacity(5 + k.len());
        env_k.push_str("HTTP_");
        for ch in k.chars() {
            if ch.is_ascii_alphanumeric() {
                env_k.push(ch.to_ascii_uppercase());
            } else if ch == '-' || ch == '_' {
                env_k.push('_');
            }
        }
        cmd.env(env_k, v);
    }

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            let _ = write_simple_error(
                writer,
                502,
                "Bad Gateway",
                &format!("Failed to execute API handler: {e}"),
            );
            return;
        }
    };

    let child_stdin = child.stdin.take();
    let stdin_thread = if let Some(mut cin) = child_stdin {
        if is_chunked || content_length > 0 {
            Some(thread::spawn(move || {
                if is_chunked {
                    let _ = copy_chunked(&mut reader, &mut cin);
                } else {
                    let mut limited = reader.take(content_length as u64);
                    let _ = io::copy(&mut limited, &mut cin);
                }
                let _ = cin.flush();
            }))
        } else {
            drop(cin);
            None
        }
    } else {
        None
    };

    if let Some(cout) = child.stdout.take() {
        let mut cbuf = BufReader::with_capacity(64 * 1024, cout);
        let mut status_line = String::from("200 OK");
        let mut resp_headers: Vec<(String, String)> = Vec::new();
        let mut got_headers = false;

        loop {
            let mut line = String::new();
            match read_line_limited(&mut cbuf, &mut line, 16384) {
                Ok(0) => break,
                Ok(_) => {
                    let trimmed = line.trim_end_matches(&['\r', '\n'][..]);
                    if trimmed.is_empty() {
                        got_headers = true;
                        break;
                    }
                    if let Some((k, v)) = trimmed.split_once(':') {
                        if k.trim().eq_ignore_ascii_case("status") {
                            status_line = v.trim().to_string();
                        } else {
                            resp_headers.push((k.trim().to_string(), v.trim().to_string()));
                        }
                    }
                }
                Err(_) => break,
            }
        }

        if !got_headers && resp_headers.is_empty() {
            let _ = write_simple_error(writer, 502, "Bad Gateway", "Empty CGI response");
        } else {
            let mut head = format!("HTTP/1.1 {status_line}\r\n");
            let mut has_conn = false;
            for (k, v) in &resp_headers {
                if k.eq_ignore_ascii_case("connection") {
                    has_conn = true;
                }
                head.push_str(k);
                head.push_str(": ");
                head.push_str(v);
                head.push_str("\r\n");
            }
            if !has_conn {
                head.push_str("Connection: close\r\n");
            }
            head.push_str("\r\n");

            if writer.write_all(head.as_bytes()).is_ok() && writer.flush().is_ok() {
                let mut chunk = [0u8; 32768];
                loop {
                    match cbuf.read(&mut chunk) {
                        Ok(0) => break,
                        Ok(n) => {
                            if writer.write_all(&chunk[..n]).is_err() {
                                break;
                            }
                            let _ = writer.flush();
                        }
                        Err(_) => break,
                    }
                }
            }
        }
    }

    if let Some(h) = stdin_thread {
        let _ = h.join();
    }
    let _ = child.wait();
}

fn copy_chunked<R: BufRead, W: Write>(reader: &mut R, writer: &mut W) -> io::Result<()> {
    loop {
        let mut size_line = String::new();
        if read_line_limited(reader, &mut size_line, 1024)? == 0 {
            break;
        }
        let hex_part = size_line.split(';').next().unwrap_or("").trim();
        let size = usize::from_str_radix(hex_part, 16)
            .map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "bad chunk size"))?;
        if size == 0 {
            // Drain trailer lines until blank line
            loop {
                let mut tr = String::new();
                if read_line_limited(reader, &mut tr, 4096)? == 0 {
                    break;
                }
                if tr.trim_end_matches(&['\r', '\n'][..]).is_empty() {
                    break;
                }
            }
            break;
        }
        let mut remaining = size;
        let mut buf = [0u8; 16384];
        while remaining > 0 {
            let want = remaining.min(buf.len());
            reader.read_exact(&mut buf[..want])?;
            writer.write_all(&buf[..want])?;
            remaining -= want;
        }
        let mut crlf = String::new();
        let _ = read_line_limited(reader, &mut crlf, 16)?;
    }
    Ok(())
}

fn handle_static(method: &str, raw_path: &str, writer: &mut TcpStream, www_root: &Path) {
    if method == "OPTIONS" {
        let resp = "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS\r\nAccess-Control-Allow-Headers: *\r\nConnection: close\r\n\r\n";
        let _ = writer.write_all(resp.as_bytes());
        return;
    }
    if method != "GET" && method != "HEAD" {
        let _ = write_simple_error(writer, 405, "Method Not Allowed", "Method not allowed");
        return;
    }

    let decoded = percent_decode(raw_path);
    let mut rel = PathBuf::new();
    for comp in Path::new(&decoded).components() {
        match comp {
            Component::Normal(seg) => rel.push(seg),
            Component::CurDir | Component::RootDir => {}
            Component::ParentDir | Component::Prefix(_) => {
                let _ = write_simple_error(writer, 403, "Forbidden", "Forbidden");
                return;
            }
        }
    }

    let mut target = www_root.join(&rel);
    if target.is_dir() {
        target = target.join("index.html");
    }

    let canon = match fs::canonicalize(&target) {
        Ok(p) if p.starts_with(www_root) && p.is_file() => p,
        _ => {
            let _ = write_simple_error(writer, 404, "Not Found", "404 Not Found");
            return;
        }
    };

    // Never serve cgi-bin scripts as static files
    if canon.starts_with(www_root.join("cgi-bin")) {
        let _ = write_simple_error(writer, 403, "Forbidden", "Forbidden");
        return;
    }

    let meta = match fs::metadata(&canon) {
        Ok(m) => m,
        Err(_) => {
            let _ = write_simple_error(writer, 404, "Not Found", "404 Not Found");
            return;
        }
    };
    let mut file = match fs::File::open(&canon) {
        Ok(f) => f,
        Err(_) => {
            let _ = write_simple_error(writer, 403, "Forbidden", "Forbidden");
            return;
        }
    };

    let ctype = mime_for_path(&canon);
    let hdr = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: {ctype}\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
        meta.len()
    );
    if writer.write_all(hdr.as_bytes()).is_err() {
        return;
    }
    if method == "HEAD" {
        return;
    }
    let mut buf = [0u8; 65536];
    loop {
        match file.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => {
                if writer.write_all(&buf[..n]).is_err() {
                    break;
                }
            }
            Err(_) => break,
        }
    }
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(h), Some(l)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                out.push((h << 4) | l);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

fn mime_for_path(path: &Path) -> &'static str {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase());
    match ext.as_deref() {
        Some("html" | "htm") => "text/html; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("js" | "mjs") => "application/javascript; charset=utf-8",
        Some("json") => "application/json; charset=utf-8",
        Some("txt") => "text/plain; charset=utf-8",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("jpg" | "jpeg") => "image/jpeg",
        Some("gif") => "image/gif",
        Some("webp") => "image/webp",
        Some("ico") => "image/x-icon",
        Some("woff") => "font/woff",
        Some("woff2") => "font/woff2",
        Some("ttf") => "font/ttf",
        Some("mp3") => "audio/mpeg",
        Some("wav") => "audio/wav",
        Some("mp4") => "video/mp4",
        Some("pdf") => "application/pdf",
        _ => "application/octet-stream",
    }
}

fn write_simple_error(writer: &mut TcpStream, code: u16, reason: &str, body: &str) -> io::Result<()> {
    let resp = format!(
        "HTTP/1.1 {code} {reason}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    writer.write_all(resp.as_bytes())
}
