// Wi-Fi Hotspot API module reusing OpenWrt UCI wireless + ubus network.wireless + nl80211.
'use strict';

import * as fs from 'fs';
import { cursor } from 'uci';
import * as cfg from 'ufi_tools.config';
import * as plat from 'ufi_tools.platform';

function find_ap(c) {
	let selected = c.get('unisoc_modem', 'main', 'wifi_iface');
	let device = c.get('unisoc_modem', 'main', 'wifi_device') || 'wlan0';
	let runtime = plat.ubus_call('network.wireless', 'status', {}) || {};
	let aps = [];
	c.foreach('wireless', 'wifi-iface', (s) => {
		if (s.mode == 'ap') push(aps, s);
	});
	let ap = null;
	if (selected) {
		for (let a in aps) if (a['.name'] == selected) ap = a;
	}
	if (!ap) {
		for (let a in aps) {
			if (a.ifname == device) { ap = a; break; }
			let r = runtime[a.device];
			for (let iface in (r?.interfaces || []))
				if (iface.section == a['.name'] && iface.ifname == device) ap = a;
			if (ap) break;
		}
	}
	if (!ap && length(aps) > 0) ap = aps[0];
	if (!ap) return null;
	return { ap, radio: ap.device, runtime: runtime[ap.device] || {} };
}

function enc_to_security(enc) {
	let e = lc(enc || 'none');
	if (e == 'none' || e == '') return 'open';
	if (e == 'sae') return 'wpa3';
	if (e == 'sae-mixed') return 'wpa3-transition';
	if (e == 'owe') return 'owe';
	return 'wpa2';
}

function security_to_enc(sec) {
	let s = lc(sec || '');
	if (s == 'open') return 'none';
	if (s == 'wpa2') return 'psk2';
	if (s == 'wpa3-transition') return 'sae-mixed';
	if (s == 'wpa3') return 'sae';
	if (s == 'owe' || s == 'owe-transition') return 'owe';
	return null;
}

function htmode_to_bw(ht) {
	let u = uc(ht || '');
	if (match(u, /320/)) return '320';
	if (match(u, /160/)) return '160';
	if (match(u, /80/)) return '80';
	if (match(u, /40/)) return '40';
	if (match(u, /20/)) return '20';
	return 'auto';
}

function build_status() {
	let c = cursor();
	let st = cfg.load_state();
	let info = find_ap(c);
	if (!info) {
		return {
			status: {
				state: 'disabled',
				enabled: false,
				ssid: '',
				passphrase: '',
				security: 'wpa2',
				bands: ['2'],
				channels: ['auto'],
				max_bandwidth: 'auto',
				hidden: false,
				max_clients: 16,
				auto_shutdown: false,
				shutdown_timeout_ms: 0,
				mac_randomization: 'none',
				bssid: '',
				wifi6: false,
				wifi7: false,
				country: st.hotspot_country || 'CN',
				boot_autostart: !!st.hotspot_boot_autostart,
				boot_autostart_delay_seconds: int(st.hotspot_boot_autostart_delay || 10)
			},
			capabilities: { band_2g: true, band_5g: true, band_6g: false, band_60g: false }
		};
	}

	let ap = info.ap;
	let rname = info.radio;
	let rcfg = c.get_all('wireless', rname) || {};
	let rt = info.runtime;
	let enabled = ap.disabled != '1' && rcfg.disabled != '1';
	let up = enabled && (rt.up === true);
	let state = rt.pending === true ? (enabled ? 'enabling' : 'disabling') : (up ? 'enabled' : 'disabled');
	let band_raw = lc(rcfg.band || rcfg.hwmode || '2g');
	let band = (band_raw == '5g' || band_raw == 'a') ? '5' : (band_raw == '6g' ? '6' : '2');
	let ch = '' + (rcfg.channel || 'auto');
	let bw = htmode_to_bw(rcfg.htmode);
	let iface = ap.ifname || '';
	for (let i in (rt.interfaces || []))
		if (i.section == ap['.name'] && i.ifname) iface = i.ifname;
	let bssid = iface != '' ? trim(fs.readfile(`/sys/class/net/${iface}/address`) || '') : '';
	let country = rcfg.country || st.hotspot_country || 'CN';
	let ht = uc(rcfg.htmode || '');

	return {
		status: {
			state,
			enabled: up || enabled,
			ssid: ap.ssid || '',
			passphrase: ap.key || '',
			security: enc_to_security(ap.encryption),
			bands: [band],
			channels: [ch],
			max_bandwidth: bw,
			runtime_channel: rt.config?.channel || ch,
			runtime_frequency_mhz: null,
			runtime_bandwidth: bw,
			runtime_center_channel: null,
			hidden: ap.hidden == '1',
			max_clients: int(ap.maxassoc || 16),
			auto_shutdown: false,
			shutdown_timeout_ms: 0,
			mac_randomization: 'none',
			bssid,
			wifi6: substr(ht, 0, 2) == 'HE',
			wifi7: substr(ht, 0, 3) == 'EHT',
			country,
			boot_autostart: !!st.hotspot_boot_autostart,
			boot_autostart_delay_seconds: int(st.hotspot_boot_autostart_delay || 10)
		},
		capabilities: {
			band_2g: true,
			band_5g: true,
			band_6g: false,
			band_60g: false
		}
	};
}

function reload_wireless_async() {
	system('(sleep 1; ubus call network reload >/dev/null 2>&1 || wifi reload >/dev/null 2>&1) &');
}

export function handle(ctx) {
	let p = ctx.path;
	let m = ctx.method;

	if (p == '/api/hotspot' && m == 'GET') {
		let info = build_status();
		return ctx.json({ result: 'success', status: info.status, capabilities: info.capabilities });
	}

	if (p == '/api/hotspot/state' && m == 'POST') {
		let body = ctx.read_json();
		if (!body || !exists(body, 'enabled'))
			return ctx.error('缺少 enabled 参数', 400);
		let on = !!body.enabled;
		// Prefer unisoc-modem/hotspot if available
		if (fs.access('/usr/libexec/unisoc-modem/hotspot', 'x')) {
			let pf = fs.popen(`/usr/libexec/unisoc-modem/hotspot ${on ? 'on' : 'off'} 2>&1`, 'r');
			let out = pf ? (pf.read('all') || '') : '';
			let rc = pf ? pf.close() : 1;
			if (rc != 0) return ctx.error('切换热点失败: ' + trim(out), 500);
		} else {
			let c = cursor();
			let info = find_ap(c);
			if (!info) return ctx.error('未找到无线 AP 配置', 500);
			c.set('wireless', info.ap['.name'], 'disabled', on ? '0' : '1');
			if (on) c.set('wireless', info.radio, 'disabled', '0');
			c.commit('wireless');
			reload_wireless_async();
		}
		return ctx.json({
			result: 'success',
			status: { state: on ? 'enabled' : 'disabled', enabled: on }
		});
	}

	if (p == '/api/hotspot/boot-autostart' && m == 'POST') {
		let body = ctx.read_json();
		if (!body || !exists(body, 'enabled')) return ctx.error('缺少 enabled 参数', 400);
		let en = !!body.enabled;
		cfg.update_state({ hotspot_boot_autostart: en });
		return ctx.json({ result: 'success', boot_autostart: en });
	}

	if (p == '/api/hotspot/boot-autostart-delay' && m == 'POST') {
		let body = ctx.read_json();
		if (!body || !exists(body, 'delay_seconds')) return ctx.error('缺少 delay_seconds 参数', 400);
		let sec = int(body.delay_seconds);
		cfg.update_state({ hotspot_boot_autostart_delay: sec });
		return ctx.json({ result: 'success', delay_seconds: sec });
	}

	if (p == '/api/hotspot/country' && m == 'POST') {
		let body = ctx.read_json();
		let country = uc(trim('' + (body?.country || '')));
		if (country != 'AUTO' && !match(country, /^[A-Z]{2}$/))
			return ctx.error('国家码必须为两个英文字母或 auto', 400);
		let c = cursor();
		let info = find_ap(c);
		if (info) {
			if (country == 'AUTO') c.delete('wireless', info.radio, 'country');
			else c.set('wireless', info.radio, 'country', country);
			c.commit('wireless');
			reload_wireless_async();
		}
		cfg.update_state({ hotspot_country: country });
		return ctx.json({ result: 'success', data: { country: lc(country) } });
	}

	if (p == '/api/hotspot/config' && m == 'POST') {
		let body = ctx.read_json();
		if (!body || length(keys(body)) == 0)
			return ctx.error('至少提供一项配置', 400);
		let c = cursor();
		let info = find_ap(c);
		if (!info) return ctx.error('未找到无线 AP 配置', 500);

		let ap_sec = info.ap['.name'];
		let radio = info.radio;
		let changed = false;

		if (exists(body, 'ssid') && trim('' + body.ssid) != '') {
			c.set('wireless', ap_sec, 'ssid', '' + body.ssid);
			changed = true;
		}
		if (exists(body, 'security')) {
			let enc = security_to_enc(body.security);
			if (!enc) return ctx.error('不支持的 security 模式', 400);
			c.set('wireless', ap_sec, 'encryption', enc);
			changed = true;
		}
		if (exists(body, 'passphrase')) {
			let pw = '' + body.passphrase;
			let cur_enc = c.get('wireless', ap_sec, 'encryption') || 'psk2';
			if (cur_enc != 'none' && cur_enc != 'owe' && (length(pw) < 8 || length(pw) > 63))
				return ctx.error('Wi-Fi 密码长度需为 8~63 字符', 400);
			c.set('wireless', ap_sec, 'key', pw);
			changed = true;
		}
		if (exists(body, 'hidden')) {
			c.set('wireless', ap_sec, 'hidden', body.hidden ? '1' : '0');
			changed = true;
		}
		if (exists(body, 'max_clients')) {
			let mc = int(body.max_clients);
			if (mc < 1 || mc > 128) return ctx.error('max_clients 范围 1~128', 400);
			c.set('wireless', ap_sec, 'maxassoc', '' + mc);
			changed = true;
		}
		if (exists(body, 'band')) {
			let b = lc('' + body.band);
			if (b == '2') { c.set('wireless', radio, 'band', '2g'); changed = true; }
			else if (b == '5') { c.set('wireless', radio, 'band', '5g'); changed = true; }
			else if (b == '6') { c.set('wireless', radio, 'band', '6g'); changed = true; }
		}
		if (exists(body, 'channel')) {
			let ch = lc(trim('' + body.channel));
			if (ch == 'auto' || match(ch, /^[0-9]+$/)) {
				c.set('wireless', radio, 'channel', ch);
				changed = true;
			}
		}
		if (exists(body, 'max_bandwidth')) {
			let bw = lc(trim('' + body.max_bandwidth));
			let cur_ht = uc(c.get('wireless', radio, 'htmode') || 'VHT80');
			let pref = substr(cur_ht, 0, 2) == 'HE' ? 'HE' : (substr(cur_ht, 0, 3) == 'VHT' ? 'VHT' : 'HT');
			if (bw in ['20', '40', '80', '160']) {
				let target = (pref == 'HT' && (bw == '80' || bw == '160')) ? ('VHT' + bw) : (pref + bw);
				c.set('wireless', radio, 'htmode', target);
				changed = true;
			}
		}
		let country_out = '';
		if (exists(body, 'country')) {
			let cn = uc(trim('' + body.country));
			if (cn == 'AUTO') c.delete('wireless', radio, 'country');
			else if (match(cn, /^[A-Z]{2}$/)) c.set('wireless', radio, 'country', cn);
			else return ctx.error('国家码无效', 400);
			country_out = lc(cn);
			cfg.update_state({ hotspot_country: cn });
			changed = true;
		}
		if (changed) c.commit('wireless');
		let restart = !!body.restart;
		if (restart || country_out != '') reload_wireless_async();
		return ctx.json({
			result: 'success',
			data: { output: 'ok', restart, country: country_out }
		});
	}

	return false;
};
