// SMS read, send, and forwarding module.
// Reuses e5-sms (e5-linux) and mu300-sms + /etc/mu300/sms pool (mu300 / u30pro).
'use strict';

import * as fs from 'fs';
import { cursor } from 'uci';
import { urlencode, ENCODE_IF_NEEDED, ENCODE_FULL } from 'lucihttp';
import * as cfg from 'ufi_tools.config';
import * as auth from 'ufi_tools.auth';
import * as plat from 'ufi_tools.platform';

export function format_sms_date(ts_ms) {
	let sec = int((ts_ms || (time() * 1000)) / 1000);
	let lt = localtime(sec);
	let gm = gmtime(sec);
	let off_min = int((timelocal(lt) - timelocal(gm)) / 60);
	let sign = off_min >= 0 ? '+' : '-';
	let a = off_min >= 0 ? off_min : -off_min;
	let tz = sprintf('%s%02d%02d', sign, int(a / 60), a % 60);
	return sprintf('%02d,%02d,%02d,%02d,%02d,%02d,%s',
		lt.year % 100, lt.mon, lt.mday, lt.hour, lt.min, lt.sec, tz);
};

function format_human_time(ts_ms) {
	let sec = int((ts_ms || (time() * 1000)) / 1000);
	let lt = localtime(sec);
	return sprintf('%04d-%02d-%02d %02d:%02d:%02d',
		lt.year, lt.mon, lt.mday, lt.hour, lt.min, lt.sec);
}

export function is_blacklisted(address, body, st) {
	let phones = split(st.sms_blacklist_phone || '', '\n');
	let addr = trim('' + (address || ''));
	for (let p in phones) {
		let t = trim(p);
		if (t != '' && index(addr, t) >= 0) return true;
	}
	let kws = split(st.sms_blacklist_keywords || '', '\n');
	let txt = '' + (body || '');
	for (let k in kws) {
		let t = trim(k);
		if (t != '' && index(txt, t) >= 0) return true;
	}
	return false;
};

function dev_info_suffix(st, enabled_flag) {
	if (enabled_flag != '1') return '';
	let pwr = plat.read_power_info();
	let nick = (st.nickname && st.nickname != '') ? st.nickname : plat.detect_model();
	return `\n\n[设备] ${nick} | 电量: ${pwr.capacity}% (${pwr.charging ? '充电中' : '未充电'})`;
}

export function forward_by_smtp(msg, st, is_sms) {
	let host = trim(st.smtp_host || '');
	let port = trim(st.smtp_port || '465');
	let to = trim(st.smtp_to || '');
	let user = trim(st.smtp_username || '');
	let pass = '' + (st.smtp_password || '');
	let from = trim(st.smtp_from || '') || user;
	let from_name = trim(st.smtp_from_name || '') || 'UFI-TOOLS';
	if (host == '' || to == '' || user == '' || pass == '')
		die('SMTP 配置不完整');

	if (!fs.access('/usr/bin/msmtp', 'x') && !fs.access('/bin/msmtp', 'x'))
		die('系统未安装 msmtp，请先通过 apk 安装 msmtp 或改用钉钉/CURL 转发');

	let implicit_tls = (port in ['465', '2465', '8465', '443', '588']);
	let subj = is_sms ? `[UFI-TOOLS 短信] 来自 ${msg.address}` : `[UFI-TOOLS 通知] ${msg.address || '系统提醒'}`;
	let body = `发件人: ${msg.address}\n时间: ${format_human_time(msg.timestamp)}\n内容:\n${msg.body}` + dev_info_suffix(st, st.smtp_forward_dev_info);

	let tmp_cfg = `${cfg.run_dir()}/msmtp.${time()}.${int(clock(true)[1])}.conf`;
	let tmp_msg = `${cfg.run_dir()}/mail.${time()}.${int(clock(true)[1])}.eml`;
	cfg.ensure_dirs();
	let msmtp_conf = join('\n', [
		'defaults',
		'auth on',
		'tls on',
		`tls_starttls ${implicit_tls ? 'off' : 'on'}`,
		'tls_certcheck off',
		'account ufi',
		`host ${host}`,
		`port ${port}`,
		`from ${from}`,
		`user ${user}`,
		`password ${pass}`,
		'account default : ufi'
	]) + '\n';
	fs.writefile(tmp_cfg, msmtp_conf);
	fs.chmod(tmp_cfg, 0o600);

	let eml = `From: =?UTF-8?B?${b64enc(from_name)}?= <${from}>\r\n`
		+ `To: <${to}>\r\n`
		+ `Subject: =?UTF-8?B?${b64enc(subj)}?=\r\n`
		+ `MIME-Version: 1.0\r\n`
		+ `Content-Type: text/plain; charset=UTF-8\r\n`
		+ `Content-Transfer-Encoding: base64\r\n\r\n`
		+ b64enc(body) + '\r\n';
	fs.writefile(tmp_msg, eml);
	fs.chmod(tmp_msg, 0o600);

	let p = fs.popen(`msmtp -C ${plat.shell_quote(tmp_cfg)} ${plat.shell_quote(to)} < ${plat.shell_quote(tmp_msg)} 2>&1`, 'r');
	let out = p ? (p.read('all') || '') : '';
	let rc = p ? p.close() : 1;
	fs.unlink(tmp_cfg);
	fs.unlink(tmp_msg);
	if (rc != 0) die('SMTP 发送失败: ' + trim(out));
	return true;
};

export function forward_by_curl(msg, st) {
	let tmpl = '' + (st.sms_curl || '');
	if (tmpl == '') die('CURL 转发模板为空');
	let body_esc = replace(replace('' + (msg.body || ''), /\\/g, '\\\\'), /"/g, '\\"');
	let from_esc = replace(replace('' + (msg.address || ''), /\\/g, '\\\\'), /"/g, '\\"');
	let time_str = format_human_time(msg.timestamp);
	let cmd = replace(tmpl, /\{\{sms-body\}\}/g, body_esc);
	cmd = replace(cmd, /\{\{sms-from\}\}/g, from_esc);
	cmd = replace(cmd, /\{\{sms-time\}\}/g, time_str);
	// Execute curl command safely through /bin/sh with shims fallback (for minimal images without curl)
	let tmp_sh = `${cfg.run_dir()}/curl_fwd.${time()}.${int(clock(true)[1])}.sh`;
	cfg.ensure_dirs();
	fs.writefile(tmp_sh, cmd + '\n');
	let p = fs.popen(`PATH="/usr/libexec/ufi-tools/shims:$PATH" timeout 20 /bin/sh ${plat.shell_quote(tmp_sh)} 2>&1`, 'r');
	let out = p ? (p.read('all') || '') : '';
	let rc = p ? p.close() : 1;
	fs.unlink(tmp_sh);
	if (rc != 0) die('CURL 转发失败: ' + trim(out));
	return true;
};

export function forward_by_dingtalk(msg, st, is_sms) {
	let url = trim(st.dingtalk_webhook || '');
	let secret = trim(st.dingtalk_secret || '');
	if (url == '') die('钉钉 Webhook 为空');

	if (secret != '') {
		let ts_ms = '' + (time() * 1000);
		let raw = `${ts_ms}\n${secret}`;
		let sig = b64enc(auth.hmac_sha256_raw(secret, raw));
		let enc_sig = urlencode(sig, ENCODE_IF_NEEDED | ENCODE_FULL) || sig;
		let sep = (index(url, '?') >= 0) ? '&' : '?';
		url = `${url}${sep}timestamp=${ts_ms}&sign=${enc_sig}`;
	}

	let title = is_sms ? `新短信 (${msg.address})` : `系统通知 (${msg.address || 'UFI-TOOLS'})`;
	let text = `${title}\n时间: ${format_human_time(msg.timestamp)}\n${msg.body}` + dev_info_suffix(st, st.dingtalk_forward_dev_info);
	let payload = sprintf('%J', {
		msgtype: 'text',
		text: { content: text }
	});
	let tmp = `${cfg.run_dir()}/dt.${time()}.${int(clock(true)[1])}.json`;
	cfg.ensure_dirs();
	fs.writefile(tmp, payload);
	let dt_cmd;
	if (fs.access('/usr/bin/curl', 'x') || fs.access('/bin/curl', 'x')) {
		dt_cmd = `curl -fsS --max-time 15 -H 'Content-Type: application/json' -d @${plat.shell_quote(tmp)} ${plat.shell_quote(url)} 2>&1`;
	} else if (fs.access('/bin/uclient-fetch', 'x') || fs.access('/usr/bin/uclient-fetch', 'x')) {
		dt_cmd = `uclient-fetch -q -T 15 --header='Content-Type: application/json' --post-file=${plat.shell_quote(tmp)} -O - ${plat.shell_quote(url)} 2>&1`;
	} else {
		fs.unlink(tmp);
		die('缺少 curl 或 uclient-fetch');
	}
	let p = fs.popen(dt_cmd, 'r');
	let out = p ? (p.read('all') || '') : '';
	let rc = p ? p.close() : 1;
	fs.unlink(tmp);
	if (rc != 0) die('钉钉发送失败: ' + trim(out));
	return true;
};

export function do_forward(msg, st, is_sms) {
	let method = uc(st.sms_forward_method || '');
	if (method == 'SMTP') return forward_by_smtp(msg, st, is_sms);
	if (method == 'CURL') return forward_by_curl(msg, st);
	if (method == 'DINGTALK') return forward_by_dingtalk(msg, st, is_sms);
	return false;
};

function resolve_mu300_pool() {
	let pool = '';
	try {
		let c = cursor();
		pool = c.get('unisoc_modem', 'main', 'sms_pool') || '';
	} catch (e) {}
	pool = rtrim(pool, '/');
	if (pool == '' || pool == '/etc/unisoc-modem/sms')
		pool = '/etc/mu300/sms';
	return pool;
}

function decode_hex_peer(raw) {
	let s = trim('' + (raw || ''));
	if (length(s) < 4 || (length(s) % 2) != 0 || !match(s, /^[0-9A-Fa-f]+$/))
		return s;
	let out = '', digits = 0, n = 0;
	for (let i = 0; i < length(s); i += 2) {
		let b = hex(substr(s, i, 2));
		if (b < 32 || b > 126) return s;
		let ch = chr(b);
		out += ch;
		n++;
		if (b >= 48 && b <= 57) digits++;
	}
	return (digits * 2 >= n) ? out : s;
}

function parse_time_to_ms(raw, fallback_ms) {
	if (raw == null) return fallback_ms;
	let s = trim('' + raw);
	if (s == '') return fallback_ms;
	if (match(s, /^[0-9]+$/)) {
		let v = int(s);
		return v > 100000000000 ? v : (v * 1000);
	}
	// ISO-8601: 2026-12-02T18:07:52+08:00 or 2026-12-02 18:07:52
	let m_iso = match(s, /^([0-9]{4})-([0-9]{2})-([0-9]{2})[T ]([0-9]{2}):([0-9]{2}):([0-9]{2})/);
	if (m_iso) {
		let sec = timelocal({
			year: int(m_iso[1]), mon: int(m_iso[2]), mday: int(m_iso[3]),
			hour: int(m_iso[4]), min: int(m_iso[5]), sec: int(m_iso[6])
		});
		if (sec != null && sec > 0) return sec * 1000;
	}
	// SCTS: 26/12/02,18:07:52+32
	let m_scts = match(s, /^([0-9]{2})\/([0-9]{2})\/([0-9]{2}),([0-9]{2}):([0-9]{2}):([0-9]{2})/);
	if (m_scts) {
		let sec = timelocal({
			year: 2000 + int(m_scts[1]), mon: int(m_scts[2]), mday: int(m_scts[3]),
			hour: int(m_scts[4]), min: int(m_scts[5]), sec: int(m_scts[6])
		});
		if (sec != null && sec > 0) return sec * 1000;
	}
	return fallback_ms;
}

export function read_all_sms() {
	let list = [];
	// 1. e5-linux: ubus call e5-sms list (or /usr/libexec/e5-sms list)
	let e5 = plat.ubus_call('e5-sms', 'list', {});
	if (!e5 && fs.access('/usr/libexec/e5-sms', 'x')) {
		let p = fs.popen('/usr/libexec/e5-sms list 2>/dev/null', 'r');
		if (p) {
			try { e5 = json(p.read('all') || ''); } catch (e) {}
			p.close();
		}
	}
	if (e5 && type(e5.messages) == 'array') {
		for (let i = 0; i < length(e5.messages); i++) {
			let m = e5.messages[i];
			let ts_ms = parse_time_to_ms(m.timestamp ?? m.time, time() * 1000);
			let is_out = (m.direction == 'out' || m.dir == 'mo');
			let body_txt = '' + (m.text ?? m.body ?? '');
			let num = '' + (m.number || m.from || m.address || '');
			let id_num = int(m.id ?? (i + 1));
			push(list, {
				number: num,
				content: b64enc(body_txt),
				date: format_sms_date(ts_ms),
				sim_slot: int(m.card ?? m.sim_slot ?? (m.sim == 'SIM2' ? 1 : 0)),
				id: id_num,
				tag: is_out ? '2' : '0',
				_ts: ts_ms,
				_body: body_txt,
				_key: `e5:${id_num}`
			});
		}
		list = sort(list, (a, b) => (b._ts || 0) - (a._ts || 0));
		return list;
	}

	// 2. mu300 / u30pro: native mu300-sms pool ($POOL/msg and $POOL/sim1/msg)
	//    Never read top-level metadata files like $POOL/storage or $POOL/next_id!
	let pool = resolve_mu300_pool();
	let slots = [
		{ dir: pool + '/msg', slot: 0 },
		{ dir: pool + '/sim1/msg', slot: 1 }
	];
	for (let sc in slots) {
		let d = sc.dir;
		let files = fs.lsdir(d);
		if (!files) continue;
		for (let fname in sort(files)) {
			// Native mu300-sms message files are strictly numeric IDs (e.g. 000001)
			if (!match(fname, /^[0-9]+$/)) continue;
			let full = d + '/' + fname;
			let st = fs.stat(full);
			if (!st || st.type != 'file') continue;
			let raw = fs.readfile(full);
			if (raw == null) continue;
			raw = replace(raw, /\r\n/g, '\n');

			let sep = index(raw, '\n\n');
			let hdr_txt = sep >= 0 ? substr(raw, 0, sep) : raw;
			let body_txt = sep >= 0 ? substr(raw, sep + 2) : '';
			body_txt = rtrim(body_txt, '\n');

			let hdrs = {};
			for (let ln in split(hdr_txt, '\n')) {
				let col = index(ln, ':');
				if (col <= 0) continue;
				let k = lc(trim(substr(ln, 0, col)));
				let v = trim(substr(ln, col + 1));
				hdrs[k] = v;
			}

			let dir = lc(hdrs.dir || 'mt');
			let status = lc(hdrs.status || '');
			let peer = (dir == 'mo') ? (hdrs.to || hdrs.from || '') : (hdrs.from || hdrs.to || '');
			peer = decode_hex_peer(peer);
			let ts_ms = parse_time_to_ms(hdrs.received || hdrs.scts, st.mtime * 1000);
			let tag = (dir == 'mo') ? '2' : ((status == 'unread') ? '1' : '0');
			let numeric_id = int(hdrs.id || fname) + (sc.slot * 1000000);

			push(list, {
				number: peer,
				content: b64enc(body_txt),
				date: format_sms_date(ts_ms),
				sim_slot: sc.slot,
				id: numeric_id,
				tag,
				_ts: ts_ms,
				_body: body_txt,
				_key: `mu300:${sc.slot}:${fname}`
			});
		}
	}
	list = sort(list, (a, b) => (b._ts || 0) - (a._ts || 0));
	return list;
};

export function send_sms(address, body, sim_slot) {
	return send_sms_native(address, body, sim_slot);
};

function send_sms_native(address, body, sim_slot) {
	let card = (sim_slot == 0 || sim_slot == 1) ? ('' + sim_slot) : ('' + plat.get_default_data_sim_slot());
	// 1. e5-linux: ubus call e5-sms send
	let r = plat.ubus_call('e5-sms', 'send', { number: address, text: body, card });
	if (r && r.ok === true) return { ok: true };
	if (r && r.ok === false) return { ok: false, error: r.error || '发送失败' };

	// 2. mu300 / u30pro: mu300-sms send (with slot-scoped MU300_SMS_POOL & MU300_SIM_SLOT)
	let sms_bin = '';
	try {
		let c = cursor();
		sms_bin = c.get('unisoc_modem', 'main', 'sms_command') || '';
	} catch (e) {}
	if (sms_bin == '' || !fs.access(sms_bin, 'x')) {
		for (let cand in ['/opt/mu300/bin/mu300-sms', '/usr/bin/mu300-sms', '/usr/libexec/e5-sms']) {
			if (fs.access(cand, 'x')) { sms_bin = cand; break; }
		}
	}
	if (sms_bin == '') return { ok: false, error: '未找到 OpenWrt 短信发送组件' };

	let tmp = `${cfg.run_dir()}/sms_send.${time()}.${int(clock(true)[1])}.txt`;
	cfg.ensure_dirs();
	fs.writefile(tmp, body);
	let cmd;
	if (index(sms_bin, 'e5-sms') >= 0) {
		cmd = `${plat.shell_quote(sms_bin)} send ${plat.shell_quote(address)} ${plat.shell_quote(tmp)} ${card} 2>&1`;
	} else {
		let pool = resolve_mu300_pool();
		let slot_pool = (card == '1') ? (pool + '/sim1') : pool;
		let extra_env = (card == '1')
			? `MU300_SIM_SLOT=1 MU300_SMS_POOL=${plat.shell_quote(slot_pool)} MU300_SMS_OP_LOCK=/tmp/mu300-sms-op-sim1.lock MU300_SMS_DIRECT_FLAG=/run/mu300-sms-direct-sim1`
			: `MU300_SIM_SLOT=0 MU300_SMS_POOL=${plat.shell_quote(slot_pool)}`;
		cmd = `${extra_env} ${plat.shell_quote(sms_bin)} send ${plat.shell_quote(address)} ${plat.shell_quote(body)} 2>&1`;
	}
	let p = fs.popen(cmd, 'r');
	let out = p ? (p.read('all') || '') : '';
	let rc = p ? p.close() : 1;
	fs.unlink(tmp);
	if (rc != 0) return { ok: false, error: trim(out) || '短信发送失败' };
	return { ok: true };
}

export function handle(ctx) {
	let p = ctx.path;
	let m = ctx.method;

	if (p == '/api/get_sms' && m == 'GET') {
		let page = ctx.param_int('page', 1);
		let count = ctx.param_int('count', 20);
		if (page < 1) page = 1;
		if (count < 1) count = 20;
		let all = read_all_sms();
		let start = (page - 1) * count;
		let slice_items = [];
		for (let i = start; i < length(all) && i < start + count; i++) {
			let it = { ...all[i] };
			delete it._ts;
			delete it._body;
			delete it._key;
			push(slice_items, it);
		}
		return ctx.json({ success: true, page, count, data: slice_items });
	}

	if (p == '/api/send_sms' && m == 'POST') {
		let b = ctx.read_json();
		let address = trim('' + (b?.address || ''));
		let body_str = trim('' + (b?.body || ''));
		let slot = exists(b || {}, 'simSlot') ? int(b.simSlot) : -1;
		if (address == '') return ctx.error('缺少必要参数：address', 400);
		if (body_str == '') return ctx.error('缺少必要参数：body', 400);
		let res = send_sms_native(address, body_str, slot);
		if (!res.ok) return ctx.json({ error: '发送短信出错：' + (res.error || '失败'), message: '发送短信出错：' + (res.error || '失败') }, 500);
		return ctx.json({ result: 'success', msg: '短信已发送' });
	}

	if (p == '/api/sms_forward_method' && m == 'GET') {
		let st = cfg.load_state();
		return ctx.json({ sms_forward_method: st.sms_forward_method || '' });
	}

	if (p == '/api/sms_forward_enabled' && m == 'GET') {
		let st = cfg.load_state();
		return ctx.json({ enabled: st.sms_forward_enabled || '0' });
	}

	if (p == '/api/sms_forward_enabled' && m == 'POST') {
		let en = ctx.query.enable;
		if (en == null) return ctx.error('query 缺少 enable 参数', 400);
		cfg.update_state({ sms_forward_enabled: '' + en });
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/sms_receive_mode' && m == 'GET') {
		let st = cfg.load_state();
		return ctx.json({ mode: st.sms_receive_mode || 'receiver' });
	}

	if (p == '/api/sms_receive_mode' && m == 'POST') {
		let mode = ctx.query.mode;
		if (mode != 'receiver' && mode != 'polling')
			return ctx.error('mode 参数非法，仅支持 receiver 或 polling', 400);
		cfg.update_state({ sms_receive_mode: mode });
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/power_status_forward_enabled' && m == 'GET') {
		let st = cfg.load_state();
		return ctx.json({ enabled: st.power_status_forward_enabled || '0' });
	}

	if (p == '/api/power_status_forward_enabled' && m == 'POST') {
		let en = ctx.query.enable;
		if (en == null) return ctx.error('query 缺少 enable 参数', 400);
		cfg.update_state({ power_status_forward_enabled: '' + en });
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/sms_forward_mail' && m == 'GET') {
		let st = cfg.load_state();
		return ctx.json({
			smtp_host: st.smtp_host || '',
			smtp_port: st.smtp_port || '',
			smtp_to: st.smtp_to || '',
			smtp_username: st.smtp_username || '',
			smtp_password: st.smtp_password || '',
			smtp_from: st.smtp_from || '',
			smtp_from_name: st.smtp_from_name || '',
			forward_dev_info: st.smtp_forward_dev_info || '0'
		});
	}

	if (p == '/api/sms_forward_mail' && m == 'POST') {
		let b = ctx.read_json();
		let host = trim('' + (b?.smtp_host || ''));
		let port = trim('' + (b?.smtp_port || '465'));
		let to = trim('' + (b?.smtp_to || ''));
		let user = trim('' + (b?.smtp_username || ''));
		let pass = trim('' + (b?.smtp_password || ''));
		let from = trim('' + (b?.smtp_from || ''));
		let from_name = trim('' + (b?.smtp_from_name || ''));
		let fdi = trim('' + (b?.forward_dev_info || '0'));
		if (host == '' || to == '' || user == '' || pass == '')
			return ctx.error('缺少必要参数', 400);
		if (from != '' && index(from, '@') < 0)
			return ctx.error('发件邮箱格式不正确：' + from, 400);
		let st = cfg.update_state({
			sms_forward_method: 'SMTP',
			smtp_host: host, smtp_port: port, smtp_to: to,
			smtp_username: user, smtp_password: pass,
			smtp_from: from, smtp_from_name: from_name,
			smtp_forward_dev_info: fdi
		});
		try {
			forward_by_smtp({ address: '1145141919810', body: 'UFI-TOOLS TEST消息', timestamp: time() * 1000 }, st, true);
		} catch (e) {
			return ctx.error('SMTP配置出错: ' + e, 500);
		}
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/sms_forward_curl' && m == 'GET') {
		let st = cfg.load_state();
		return ctx.json({ curl_text: st.sms_curl || '' });
	}

	if (p == '/api/sms_forward_curl' && m == 'POST') {
		let b = ctx.read_json();
		let txt = '' + (b?.curl_text || '');
		if (index(txt, '{{sms-body}}') < 0) return ctx.error('没有找到"{{sms-body}}"占位符', 400);
		if (index(txt, '{{sms-time}}') < 0) return ctx.error('没有找到"{{sms-time}}"占位符', 400);
		if (index(txt, '{{sms-from}}') < 0) return ctx.error('没有找到"{{sms-from}}"占位符', 400);
		let st = cfg.update_state({ sms_forward_method: 'CURL', sms_curl: txt });
		try {
			forward_by_curl({ address: '1145141919810', body: 'UFI-TOOLS TEST消息', timestamp: time() * 1000 }, st);
		} catch (e) {
			return ctx.error('curl配置出错：' + e, 500);
		}
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/sms_forward_dingtalk' && m == 'GET') {
		let st = cfg.load_state();
		return ctx.json({
			webhook_url: st.dingtalk_webhook || '',
			secret: st.dingtalk_secret || '',
			forward_dev_info: st.dingtalk_forward_dev_info || '0'
		});
	}

	if (p == '/api/sms_forward_dingtalk' && m == 'POST') {
		let b = ctx.read_json();
		let url = trim('' + (b?.webhook_url || ''));
		let sec = trim('' + (b?.secret || ''));
		let fdi = trim('' + (b?.forward_dev_info || '0'));
		if (url == '') return ctx.error('缺少必要参数：webhook_url', 400);
		let st = cfg.update_state({
			sms_forward_method: 'DINGTALK',
			dingtalk_webhook: url,
			dingtalk_secret: sec,
			dingtalk_forward_dev_info: fdi
		});
		try {
			forward_by_dingtalk({ address: '1145141919810', body: 'UFI-TOOLS TEST消息', timestamp: time() * 1000 }, st, true);
		} catch (e) {
			return ctx.error('钉钉配置出错：' + e, 500);
		}
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/sms_forward_blacklist' && m == 'GET') {
		let st = cfg.load_state();
		return ctx.json({
			phone: st.sms_blacklist_phone || '',
			keywords: st.sms_blacklist_keywords || ''
		});
	}

	if (p == '/api/sms_forward_blacklist' && m == 'POST') {
		let b = ctx.read_json();
		if (!b || !exists(b, 'phone') || !exists(b, 'keywords'))
			return ctx.error('缺少 phone 或 keywords 参数', 400);
		let phone = '' + (b.phone || '');
		let kws = '' + (b.keywords || '');
		if (!match(phone, /^[0-9\n]*$/))
			return ctx.error('phone 参数非法', 400);
		cfg.update_state({ sms_blacklist_phone: phone, sms_blacklist_keywords: kws });
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/do_forward_msg' && m == 'POST') {
		let b = ctx.read_json() || {};
		let ts = exists(b, 'timestamp') && int(b.timestamp) >= 0 ? int(b.timestamp) : (time() * 1000);
		let is_sms = exists(b, 'is_sms') ? !!b.is_sms : true;
		let st = cfg.load_state();
		try {
			do_forward({
				address: trim('' + (b.address || '')),
				body: trim('' + (b.body || '')),
				timestamp: ts
			}, st, is_sms);
		} catch (e) {
			return ctx.error('主动触发短信转发出错：' + e, 500);
		}
		return ctx.json({ result: 'success' });
	}

	return false;
};
