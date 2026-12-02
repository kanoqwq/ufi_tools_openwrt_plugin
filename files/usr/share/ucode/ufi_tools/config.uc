// Persistent UCI + JSON configuration and state store for UFI-TOOLS on OpenWrt.
'use strict';

import * as fs from 'fs';
import * as digest from 'ufi_tools.hash';
import { cursor } from 'uci';

export const APP_VER = '1.3.3_OpenWrt';
export const APP_VER_CODE = '20261202';

export function data_dir() {
	return getenv('UFI_TOOLS_DATA_DIR') || '/etc/ufi-tools';
};

export function run_dir() {
	return getenv('UFI_TOOLS_RUN_DIR') || '/run/ufi-tools';
};

export function uploads_dir() {
	return data_dir() + '/uploads';
};

export function ensure_dirs() {
	for (let d in [data_dir(), uploads_dir(), run_dir()]) {
		if (!fs.stat(d))
			fs.mkdir(d, 0o755);
	}
};

export function atomic_write(path, content, mode) {
	ensure_dirs();
	let tmp = `${path}.tmp.${time()}.${int(clock(true)[1])}`;
	if (fs.writefile(tmp, content) != length(content)) {
		fs.unlink(tmp);
		return false;
	}
	if (mode != null)
		fs.chmod(tmp, mode);
	if (!fs.rename(tmp, path)) {
		fs.unlink(tmp);
		return false;
	}
	return true;
};

export function read_json(path, fallback) {
	let txt = fs.readfile(path);
	if (txt == null || trim(txt) == '') return fallback;
	try {
		return json(txt);
	} catch (e) {
		return fallback;
	}
};

export function write_json(path, obj, mode) {
	return atomic_write(path, sprintf('%J\n', obj), mode ?? 0o600);
};

export function uci_get(section, option, def) {
	try {
		let c = cursor();
		let v = c.get('ufi_tools', section, option);
		return (v != null && v != '') ? '' + v : def;
	} catch (e) {
		return def;
	}
};

export function uci_bool(section, option, def) {
	let v = uci_get(section, option, null);
	if (v == null) return def;
	return v == '1' || lc(v) == 'true' || lc(v) == 'yes';
};

export function vroot_dir() {
	return getenv('UFI_VROOT_DIR') || uci_get('main', 'vroot_dir', '/opt/ufi-tools/vroot');
};

export function vroot_ns() {
	return getenv('UFI_VROOT_NS') || (run_dir() + '/vroot.mntns');
};

export function advanced_enabled() {
	return uci_bool('main', 'advanced_enabled', true);
};

const DEFAULT_STATE = {
	login_token: '',
	login_token_enabled: 'true',
	is_weak_token: true,
	res_server: 'https://pan.kanokano.cn',
	debug_log_enabled: false,
	wakelock_enabled: true,
	power_saving_mode_enabled: false,
	power_saving_charge_auto_enabled: false,
	auto_update_enabled: false,
	is_only_rndis: false,
	accept_terms: true,
	nickname: '',
	device_id: '',
	data_flow_limit_enabled: '0',
	data_flow_max_limit: -1,
	data_flow_check_daily_or_monthly: 'monthly',
	data_flow_settlement_day: 1,
	data_flow_limit_reached: false,
	data_limit_status_forward_enabled: '0',
	sms_forward_method: '',
	sms_forward_enabled: '0',
	sms_receive_mode: 'receiver',
	power_status_forward_enabled: '0',
	smtp_host: '',
	smtp_port: '465',
	smtp_to: '',
	smtp_username: '',
	smtp_password: '',
	smtp_from: '',
	smtp_from_name: '',
	smtp_forward_dev_info: '0',
	sms_curl: '',
	dingtalk_webhook: '',
	dingtalk_secret: '',
	dingtalk_forward_dev_info: '0',
	sms_blacklist_phone: '',
	sms_blacklist_keywords: '',
	adb_ip_enabled: 'false',
	admin_pwd: '',
	hotspot_boot_autostart: true,
	hotspot_boot_autostart_delay: 10,
	hotspot_country: 'CN',
	boot_at_actions: {}
};

function gen_uuid() {
	let raw = fs.readfile('/proc/sys/kernel/random/uuid');
	if (raw && trim(raw) != '') return trim(raw);
	let h = digest.sha256(`${time()}-${clock(true)[1]}-ufi-tools`);
	return `${substr(h, 0, 8)}-${substr(h, 8, 4)}-4${substr(h, 13, 3)}-a${substr(h, 17, 3)}-${substr(h, 20, 12)}`;
}

export function state_path() {
	return data_dir() + '/state.json';
};

export function is_weak_token(token) {
	let t = trim('' + (token || ''));
	if (t == '' || t == 'admin' || length(t) < 8) return true;
	if (!match(t, /[a-zA-Z]/) || !match(t, /[0-9]/)) return true;
	return false;
};

export function save_state(st) {
	return write_json(state_path(), st, 0o600);
};

export function set_login_token(plain_token) {
	let tok = trim('' + (plain_token || ''));
	let hash = lc(digest.sha256(tok));
	let weak = is_weak_token(tok);
	try {
		let c = cursor();
		c.set('ufi_tools', 'main', 'token_hash', hash);
		c.set('ufi_tools', 'main', 'is_weak_token', weak ? '1' : '0');
		c.commit('ufi_tools');
	} catch (e) {}
	return update_state({
		login_token: hash,
		is_weak_token: weak
	});
};

export function load_state() {
	ensure_dirs();
	let st = read_json(state_path(), null);
	let dirty = false;
	if (type(st) != 'object') {
		st = { ...DEFAULT_STATE };
		dirty = true;
	} else {
		for (let k, v in DEFAULT_STATE) {
			if (!exists(st, k)) {
				st[k] = v;
				dirty = true;
			}
		}
	}
	// Honor UCI token_hash (allows LuCI to update password without storing plaintext or requiring ubus ACL re-login)
	let uci_hash = lc(trim(uci_get('main', 'token_hash', '')));
	if (match(uci_hash, /^[0-9a-f]{64}$/)) {
		if (st.login_token != uci_hash) {
			st.login_token = uci_hash;
			dirty = true;
		}
		let uci_weak = uci_get('main', 'is_weak_token', null);
		let want_weak = uci_weak != null ? (uci_weak == '1' || lc(uci_weak) == 'true') : (uci_hash == lc(digest.sha256('admin')));
		if (!!st.is_weak_token != want_weak) {
			st.is_weak_token = want_weak;
			dirty = true;
		}
	} else if (!st.login_token || st.login_token == '') {
		let init_pwd = uci_get('main', 'default_password', 'admin');
		st.login_token = digest.sha256(init_pwd);
		st.is_weak_token = is_weak_token(init_pwd);
		dirty = true;
	}
	// Always derive login_token_enabled from UCI (default true when omitted by LuCI rmempty)
	let want_tok_en = uci_bool('main', 'token_enabled', true) ? 'true' : 'false';
	if (st.login_token_enabled != want_tok_en) {
		st.login_token_enabled = want_tok_en;
		dirty = true;
	}
	if (!st.device_id || st.device_id == '') {
		st.device_id = gen_uuid();
		dirty = true;
	}
	if (dirty) save_state(st);
	return st;
};

export function update_state(patch) {
	let st = load_state();
	for (let k, v in patch)
		st[k] = v;
	save_state(st);
	return st;
};

export function append_log(tag, msg) {
	try {
		ensure_dirs();
		let logf = run_dir() + '/ufi-tools.log';
		let line = sprintf('%J\n', {
			ts: time() * 1000,
			tag: '' + tag,
			msg: '' + msg
		});
		let fd = fs.open(logf, 'a');
		if (fd) {
			fd.write(line);
			fd.close();
		}
		let st = fs.stat(logf);
		if (st && st.size > 512 * 1024) {
			let content = fs.readfile(logf) || '';
			let lines = split(content, '\n');
			let keep = slice(lines, -500);
			atomic_write(logf, join('\n', keep) + '\n', 0o600);
		}
	} catch (e) {}
};
