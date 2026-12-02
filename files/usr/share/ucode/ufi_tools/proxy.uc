// Arbitrary external reverse proxy (/api/proxy/--<URL>) with SSRF/private-IP protection
// and /api/goform/* OpenWrt compatibility responder.
'use strict';

import * as fs from 'fs';
import * as sock from 'socket';
import * as cfg from 'ufi_tools.config';
import * as plat from 'ufi_tools.platform';
import * as http from 'ufi_tools.http';

const UNSAFE_HEADERS = {
	'connection': true, 'keep-alive': true, 'proxy-authenticate': true, 'proxy-authorization': true,
	'te': true, 'trailers': true, 'transfer-encoding': true, 'upgrade': true, 'host': true,
	'content-length': true, 'expect': true, 'referer': true, 'origin': true, 'sec-fetch-site': true,
	'sec-fetch-mode': true, 'sec-fetch-dest': true, 'sec-fetch-user': true, 'sec-ch-ua': true,
	'sec-ch-ua-mobile': true, 'sec-ch-ua-platform': true, 'via': true, 'x-forwarded-for': true,
	'x-forwarded-proto': true, 'x-real-ip': true, 'authorization': true,
	'content-security-policy': true, 'content-security-policy-report-only': true, 'clear-site-data': true
};

const FORBIDDEN_HOSTS = {
	'ufi.ztedevice.com': true,
	'localhost': true
};

export function is_private_ip(ip) {
	let arr = iptoarr(ip);
	if (!arr) return true;
	if (length(arr) == 4) {
		let a = arr[0], b = arr[1];
		if (a == 0 || a == 10 || a == 127) return true;
		if (a == 169 && b == 254) return true;
		if (a == 172 && b >= 16 && b <= 31) return true;
		if (a == 192 && b == 168) return true;
		if (a == 100 && b >= 64 && b <= 127) return true;
		if (a >= 224) return true;
		return false;
	}
	if (length(arr) == 16) {
		// :: and ::1
		let all_zero = true;
		for (let i = 0; i < 15; i++) if (arr[i] != 0) all_zero = false;
		if (all_zero && (arr[15] == 0 || arr[15] == 1)) return true;
		// fc00::/7 (ULA), fe80::/10 (link-local), ff00::/8 (multicast)
		if ((arr[0] & 0xfe) == 0xfc) return true;
		if (arr[0] == 0xfe && (arr[1] & 0xc0) == 0x80) return true;
		if (arr[0] == 0xff) return true;
		// ::ffff:a.b.c.d IPv4-mapped
		let v4map = true;
		for (let i = 0; i < 10; i++) if (arr[i] != 0) v4map = false;
		if (v4map && arr[10] == 0xff && arr[11] == 0xff) {
			return is_private_ip(`${arr[12]}.${arr[13]}.${arr[14]}.${arr[15]}`);
		}
		return false;
	}
	return true;
};

export function extract_url_host(url) {
	let m = match(url || '', /^https?:\/\/(\[[^\]]+\]|[^\/:?#]+)/i);
	if (!m) return null;
	let h = m[1];
	if (substr(h, 0, 1) == '[' && substr(h, -1) == ']')
		h = substr(h, 1, length(h) - 2);
	return lc(h);
};

export function is_forbidden_url(url) {
	let host = extract_url_host(url);
	if (!host || host == '') return true;
	if (FORBIDDEN_HOSTS[host]) return true;
	if (iptoarr(host)) return is_private_ip(host);

	// Resolve host natively via getaddrinfo (ucode-mod-socket) to block LAN/loopback SSRF
	// without spawning nslookup (whose "Server: 127.0.0.1" header previously caused false 403s!).
	let infos = null;
	try {
		infos = sock.addrinfo(host);
	} catch (e) {
		infos = null;
	}
	if (type(infos) != 'array' || length(infos) == 0)
		return true;

	let resolved_any = false;
	for (let row in infos) {
		let ip = row?.addr?.address;
		if (!ip || ip == '') continue;
		let clean = replace('' + ip, /%.*$/, '');
		if (iptoarr(clean)) {
			resolved_any = true;
			if (is_private_ip(clean)) return true;
		}
	}
	return !resolved_any;
};

function find_curl() {
	for (let p in ['/usr/bin/curl', '/bin/curl']) {
		if (fs.access(p, 'x')) return p;
	}
	return null;
}

function find_uclient_fetch() {
	for (let p in ['/bin/uclient-fetch', '/usr/bin/uclient-fetch']) {
		if (fs.access(p, 'x')) return p;
	}
	return null;
}

export function handle(ctx) {
	let p = ctx.path;

	if (substr(p, 0, 11) == '/api/proxy/') {
		let raw = ctx.raw_uri;
		let pref = '/api/proxy/';
		let idx = index(raw, pref);
		let target = idx >= 0 ? substr(raw, idx + length(pref)) : substr(p, 11);
		if (substr(target, 0, 2) == '--')
			target = substr(target, 2);

		if (is_forbidden_url(target))
			return ctx.text('Access to target address is not allowed.', 403);

		let tmp_hdr = `${cfg.run_dir()}/proxy_hdr.${time()}.${int(clock(true)[1])}`;
		let tmp_body = `${cfg.run_dir()}/proxy_body.${time()}.${int(clock(true)[1])}`;
		let tmp_req = null;
		cfg.ensure_dirs();

		let fwd_hdrs = [];
		for (let k, v in ctx.headers) {
			let lk = lc(k);
			if (substr(lk, 0, 5) == 'kano-') {
				if (lk == 'kano-t' || lk == 'kano-sign') continue;
				let hk = (lk == 'kano-cookie') ? 'Cookie' : substr(k, 5);
				push(fwd_hdrs, `${hk}: ${v}`);
			} else if (!UNSAFE_HEADERS[lk]) {
				push(fwd_hdrs, `${k}: ${v}`);
			}
		}

		if (ctx.method in ['POST', 'PUT', 'PATCH']) {
			let body = ctx.read_body(16 * 1024 * 1024);
			tmp_req = `${cfg.run_dir()}/proxy_req.${time()}.${int(clock(true)[1])}`;
			fs.writefile(tmp_req, body);
		}

		let curl_bin = find_curl();
		let ucf_bin = curl_bin ? null : find_uclient_fetch();
		if (!curl_bin && !ucf_bin) {
			if (tmp_req) fs.unlink(tmp_req);
			return ctx.text('Proxy error: neither curl nor uclient-fetch available', 502);
		}

		let args;
		if (curl_bin) {
			args = [
				curl_bin, '-sS', '-L', '--max-redirs', '5',
				'--connect-timeout', '10',
				'--max-time', '30',
				'-X', ctx.method,
				'-D', tmp_hdr,
				'-o', tmp_body,
				'-H', 'Accept-Encoding: identity'
			];
			for (let h in fwd_hdrs) push(args, '-H', h);
			if (tmp_req) push(args, '--data-binary', '@' + tmp_req);
			push(args, target);
		} else {
			args = [
				ucf_bin, '-q',
				'-T', '30',
				'--method=' + ctx.method,
				'-O', tmp_body,
				'--header=Accept-Encoding: identity'
			];
			for (let h in fwd_hdrs) push(args, '--header=' + h);
			if (tmp_req) push(args, '--body-file=' + tmp_req);
			push(args, target);
		}

		let cmd = join(' ', map(args, a => plat.shell_quote(a))) + ' 2>&1';
		let pf = fs.popen(cmd, 'r');
		let err_out = pf ? (pf.read('all') || '') : '';
		let rc = pf ? pf.close() : 1;
		if (tmp_req) fs.unlink(tmp_req);

		if (rc != 0) {
			fs.unlink(tmp_hdr);
			fs.unlink(tmp_body);
			return ctx.text('Proxy error: ' + trim(err_out), 502);
		}

		let status = 200;
		let ctype = http.mime_for_path(replace(target, /\?.*$/, ''));
		let out_hdrs = {};
		let set_cookies = [];

		if (curl_bin && fs.stat(tmp_hdr)) {
			let hdr_raw = fs.readfile(tmp_hdr) || '';
			fs.unlink(tmp_hdr);
			// Parse last HTTP response header block (after any 100 Continue or 302 redirects)
			let blocks = split(replace(hdr_raw, /\r\n/g, '\n'), '\n\n');
			let last_blk = '';
			for (let b in blocks) if (trim(b) != '') last_blk = b;
			let lines = split(last_blk, '\n');

			if (length(lines) > 0) {
				let sm = match(lines[0], /^HTTP\/[0-9.]+[[:space:]]+([0-9]+)/);
				if (sm) status = int(sm[1]);
			}
			for (let i = 1; i < length(lines); i++) {
				let cpos = index(lines[i], ':');
				if (cpos <= 0) continue;
				let hk = trim(substr(lines[i], 0, cpos));
				let hv = trim(substr(lines[i], cpos + 1));
				let lk = lc(hk);
				if (lk == 'set-cookie') {
					push(set_cookies, hv);
				} else if (lk == 'content-type') {
					ctype = hv;
				} else if (!UNSAFE_HEADERS[lk]) {
					out_hdrs[hk] = hv;
				}
			}
		} else {
			fs.unlink(tmp_hdr);
		}
		if (length(set_cookies) > 0) {
			out_hdrs['Kano-SetCk'] = set_cookies;
			out_hdrs['Kano-Set-Cookie'] = set_cookies;
		}
		let origin = ctx.header('origin');
		if (origin && origin != '*') {
			out_hdrs['Access-Control-Allow-Origin'] = origin;
			out_hdrs['Access-Control-Allow-Credentials'] = 'true';
			out_hdrs['Access-Control-Expose-Headers'] = 'Kano-SetCk';
		}

		if (index(lc(ctype), 'text/html') >= 0) {
			let html = fs.readfile(tmp_body) || '';
			fs.unlink(tmp_body);
			let qcut = index(target, '?');
			let base_noq = qcut >= 0 ? substr(target, 0, qcut) : target;
			let sl = rindex(base_noq, '/');
			let base_url = sl > 8 ? substr(base_noq, 0, sl) : base_noq;
			let prefix = '/api/proxy/--' + base_url;
			html = replace(html, /(src|href)[[:space:]]*=[[:space:]]*["']\/([^"']*)["']/gi,
				(m, attr, path) => `${attr}="${prefix}/${path}"`);
			ctx.send_headers(status, ctype, out_hdrs);
			ctx.send_raw(html);
		} else {
			let st = fs.stat(tmp_body);
			if (st) out_hdrs['Content-Length'] = '' + st.size;
			ctx.send_headers(status, ctype, out_hdrs);
			let fd = fs.open(tmp_body, 'r');
			if (fd) {
				while (true) {
					let chunk = fd.read(65536);
					if (chunk == null || chunk == '') break;
					ctx.send_raw(chunk);
				}
				fd.close();
			}
			fs.unlink(tmp_body);
		}
		return true;
	}

	if (substr(p, 0, 12) == '/api/goform/') {
		// OpenWrt has no stock ZTE goform server; return clean JSON so legacy callers don't crash.
		return ctx.json({ result: 'unsupported', error: 'OpenWrt 固件无原厂 goform 后端，请使用 UFI-TOOLS 原生 API' }, 501);
	}

	return false;
};
