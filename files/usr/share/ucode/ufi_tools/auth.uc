// Exact KanoAuth implementation (HMAC-MD5 + split SHA-256 + whitelist).
'use strict';

import * as digest from 'ufi_tools.hash';
import * as cfg from 'ufi_tools.config';

export const REQUEST_SECRET_KEY = 'minikano_kOyXz0Ciz4V7wR0IeKmJFYFQ20jd';

const WHITELIST_EXACT = {
	'/api/get_custom_head': true,
	'/api/version_info': true,
	'/api/need_token': true,
	'/api/get_theme': true,
	'/api/SELinux': true,
	'/api/sim_slot': true
};

const WHITELIST_PREFIX = [
	'/api/uploads'
];

export function hmac_md5_raw(key, data) {
	let k = '' + key;
	let d = '' + data;
	if (length(k) > 64)
		k = hexdec(digest.md5(k));
	while (length(k) < 64)
		k += chr(0);

	let ipad = '';
	let opad = '';
	for (let i = 0; i < 64; i++) {
		let b = ord(k, i);
		ipad += chr(b ^ 0x36);
		opad += chr(b ^ 0x5c);
	}
	let inner = hexdec(digest.md5(ipad + d));
	return hexdec(digest.md5(opad + inner));
};

export function hmac_sha256_raw(key, data) {
	let k = '' + key;
	let d = '' + data;
	if (length(k) > 64)
		k = hexdec(digest.sha256(k));
	while (length(k) < 64)
		k += chr(0);

	let ipad = '';
	let opad = '';
	for (let i = 0; i < 64; i++) {
		let b = ord(k, i);
		ipad += chr(b ^ 0x36);
		opad += chr(b ^ 0x5c);
	}
	let inner = hexdec(digest.sha256(ipad + d));
	return hexdec(digest.sha256(opad + inner));
};

export function compute_kano_sign(secret, data) {
	let mac = hmac_md5_raw(secret, data); // 16 raw bytes
	let part1 = substr(mac, 0, 8);
	let part2 = substr(mac, 8, 8);
	let s1 = hexdec(digest.sha256(part1));
	let s2 = hexdec(digest.sha256(part2));
	return lc(digest.sha256(s1 + s2));
};

export function constant_time_eq(a, b) {
	let sa = lc(trim('' + (a || '')));
	let sb = lc(trim('' + (b || '')));
	let ha = digest.sha256(sa);
	let hb = digest.sha256(sb);
	if (length(ha) != length(hb)) return false;
	let diff = 0;
	for (let i = 0; i < length(ha); i++)
		diff |= (ord(ha, i) ^ ord(hb, i));
	return diff == 0 && length(sa) == length(sb);
};

export function is_whitelisted(uri) {
	if (uri != '/api' && substr(uri, 0, 5) != '/api/')
		return true;
	if (WHITELIST_EXACT[uri])
		return true;
	for (let prefix in WHITELIST_PREFIX) {
		if (uri == prefix || substr(uri, 0, length(prefix) + 1) == (prefix + '/'))
			return true;
	}
	return false;
};

export function check_auth(ctx) {
	if (ctx.method == 'OPTIONS')
		return true;

	let st = cfg.load_state();
	let token_enabled = (st.login_token_enabled == 'true' || st.login_token_enabled === true);
	if (!token_enabled || is_whitelisted(ctx.path))
		return true;

	let stored = st.login_token || '';
	let ts_str = ctx.header('kano-t');
	let client_sign = ctx.header('kano-sign');
	let auth_hdr = ctx.header('authorization');

	if (!ts_str || !client_sign || !auth_hdr || stored == '')
		return false;

	if (!constant_time_eq(auth_hdr, stored))
		return false;

	if (!match(trim(ts_str), /^[0-9]+$/))
		return false;

	let sign_target = (ctx.path == '/api/proxy' || substr(ctx.path, 0, 11) == '/api/proxy/')
		? ctx.raw_path
		: ctx.path;

	let raw = `minikano${ctx.method}${sign_target}${trim(ts_str)}`;
	let expected = compute_kano_sign(REQUEST_SECRET_KEY, raw);
	return constant_time_eq(expected, client_sign);
};
