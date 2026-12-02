// Unified platform adapter across e5-linux, mu300-linux-clean-tf-7.2, and u30pro_openwrt.
// Reuses existing OpenWrt ubus services, unisoc-modem adapters, and sysfs/procfs nodes.
'use strict';

import * as fs from 'fs';
import { cursor } from 'uci';
import { connect } from 'ubus';
import * as cfg from 'ufi_tools.config';

let rt = null;
try { rt = require('rtnl'); } catch (e) { rt = null; }

const SYSROOT = getenv('UFI_SYSROOT') || '';

function rd(path) {
	let v = fs.readfile(SYSROOT + path);
	return v == null ? '' : trim(replace(v, chr(0), ''));
}

function exists_path(path) {
	return fs.stat(SYSROOT + path) != null;
}

function is_exec(path) {
	return fs.access(SYSROOT + path, 'x') == true;
}

export function shell_quote(s) {
	return "'" + replace('' + (s ?? ''), /'/g, "'\\''") + "'";
};

let cached_bus = null;
export function get_bus() {
	if (cached_bus) return cached_bus;
	try {
		cached_bus = connect(null, 3);
	} catch (e) {
		cached_bus = null;
	}
	return cached_bus;
};

export function ubus_call(obj, method, args) {
	let bus = get_bus();
	if (!bus) return null;
	try {
		return bus.call(obj, method, args || {});
	} catch (e) {
		return null;
	}
};

export function detect_firmware_family() {
	if (exists_path('/usr/libexec/e5-sms') || exists_path('/usr/libexec/unisoc-modem/t551m-at'))
		return 'e5';
	if (rd('/etc/mu300/platform') == 'u30pro')
		return 'u30pro';
	if (exists_path('/opt/mu300/bin/mu300-at') || exists_path('/etc/mu300'))
		return 'mu300';
	return 'generic';
};

export function detect_board() {
	let plat = rd('/etc/mu300/platform');
	if (plat == 'u30pro') return 'u30pro';
	if (exists_path('/usr/libexec/e5-sms')) return 'e5';
	if (exists_path('/proc/device-tree/charger_policy_service')) return 'u30air';
	if (exists_path('/proc/device-tree/soc/soc:ap-ahb/i2c@2270000/aw9523b_led@5b')) return 'v50';
	if (exists_path('/etc/mu300')) return 'f50';
	return rd('/run/mu300/device') || 'openwrt';
};

export function detect_model() {
	for (let p in ['/etc/mu300/model', '/etc/e5/model', '/tmp/sysinfo/model', '/proc/device-tree/model']) {
		let v = rd(p);
		if (v != '') {
			if (index(v, 'MU5352') >= 0) return 'U30 Lite';
			return v;
		}
	}
	let b = detect_board();
	if (b == 'u30pro') return 'U30 Pro';
	if (b == 'u30air') return 'U30 Air';
	if (b == 'e5') return 'E5';
	if (b == 'v50') return 'V50';
	if (b == 'f50') return 'F50';
	return 'OpenWrt-Unisoc';
};

export function detect_os_version() {
	let v = rd('/etc/openwrt_version');
	if (v != '') return v;
	let rel = rd('/etc/openwrt_release');
	let m = match(rel, /DISTRIB_DESCRIPTION='([^']+)'/);
	if (m) return m[1];
	return rd('/proc/sys/kernel/osrelease') || 'OpenWrt';
};

export function get_default_data_sim_slot() {
	// e5-linux exposes active data card via sipc_wwan paramete
	let card = rd('/sys/module/sipc_wwan/parameters/card');
	if (card == '0' || card == '1') return int(card);

	// mu300 / u30pro store active data SIM in UCI unisoc_modem.main.data_sim
	try {
		let c = cursor();
		let s = c.get('unisoc_modem', 'main', 'data_sim');
		if (s == '0' || s == '1') return int(s);
	} catch (e) {}

	return 0;
};

export function get_sim_slot_count() {
	if (detect_firmware_family() == 'e5') return 2;
	try {
		let c = cursor();
		let n = int(c.get('unisoc_modem', 'main', 'sim_slots') || 1);
		return (n == 2) ? 2 : 1;
	} catch (e) {
		return 1;
	}
};

export function get_gateway_ip() {
	let st = ubus_call('network.interface.lan', 'status', {});
	if (st && type(st['ipv4-address']) == 'array' && length(st['ipv4-address']) > 0)
		return st['ipv4-address'][0].address || '192.168.1.1';
	try {
		let c = cursor();
		let ip = c.get('network', 'lan', 'ipaddr');
		if (ip && ip != '') return replace(ip, /\/.*/, '');
	} catch (e) {}
	return '192.168.1.1';
};

export function get_wan_device() {
	try {
		let c = cursor();
		let explicit = c.get('unisoc_modem', 'main', 'data_device');
		if (explicit && explicit != '') return explicit;
		let iface = c.get('unisoc_modem', 'main', 'data_interface') || 'wan';
		let st = ubus_call('network.interface.' + iface, 'status', {});
		if (st && (st.l3_device || st.device))
			return st.l3_device || st.device;
	} catch (e) {}
	for (let dev in ['sipa_eth0', 'usb0', 'wwan0', 'rmnet0']) {
		if (exists_path('/sys/class/net/' + dev)) return dev;
	}
	return 'sipa_eth0';
};

export function get_wan_ipv6() {
	try {
		let c = cursor();
		let if6 = c.get('unisoc_modem', 'main', 'data_interface_v6') || 'wan6';
		let if4 = c.get('unisoc_modem', 'main', 'data_interface') || 'wan';
		for (let iface in [if6, if4]) {
			let st = ubus_call('network.interface.' + iface, 'status', {});
			if (st && type(st['ipv6-address']) == 'array') {
				for (let a in st['ipv6-address']) {
					if (a.address && match(a.address, /^[23]/))
						return a.address;
				}
			}
			if (st && type(st['ipv6-prefix']) == 'array' && length(st['ipv6-prefix']) > 0) {
				let p = st['ipv6-prefix'][0].address;
				if (p && match(p, /^[23]/)) return p;
			}
		}
		let dev = get_wan_device();
		if (rt && rt.request) {
			let addrs = rt.request(rt.const.RTM_GETADDR, rt.const.NLM_F_DUMP, { family: 10 });
			for (let row in addrs || []) {
				if (row.dev == dev && row.address) {
					let a = replace(row.address, /\/.*/, '');
					if (match(a, /^[23]/)) return a;
				}
			}
		} else {
			let if6txt = fs.readfile(SYSROOT + '/proc/net/if_inet6') || '';
			for (let line in split(if6txt, '\n')) {
				let cols = split(trim(line), /[[:space:]]+/);
				if (length(cols) >= 6 && cols[5] == dev && length(cols[0]) == 32 && match(cols[0], /^[23]/)) {
					let h = cols[0];
					return join(':', [
						substr(h, 0, 4), substr(h, 4, 4), substr(h, 8, 4), substr(h, 12, 4),
						substr(h, 16, 4), substr(h, 20, 4), substr(h, 24, 4), substr(h, 28, 4)
					]);
				}
			}
		}
	} catch (e) {}
	return '';
};

// Run AT command strictly through the host firmware's unisoc-modem AT owner.
// Never opens raw /dev/stty_nr* directly; preserves NR0 URC and AT ordering.
export function send_at(command, slot, timeout_sec) {
	let cmd = trim('' + (command || ''));
	if (!match(uc(cmd), /^AT/))
		return { ok: false, raw: '', error: 'AT指令需要以 "AT" 开头' };

	// Hard guard from mu300dash: AT+SPENGMD=0,1,0 enters streaming mode and kills AT until reboot.
	if (match(uc(replace(cmd, /[[:space:]]+/g, '')), /AT\+SPENGMD=0,1,0/))
		return { ok: false, raw: '', error: '禁止执行 AT+SPENGMD=0,1,0（会导致基带串口进入流模式）' };

	let at_bin = getenv('UFI_AT_BIN') || '/usr/libexec/unisoc-modem/at';
	if (!is_exec(at_bin))
		return { ok: false, raw: '', error: '未找到 OpenWrt AT 适配器: ' + at_bin };

	let s = (slot == 1 || slot == '1') ? '1' : '0';
	let t = int(timeout_sec || 8);
	if (t < 2) t = 2;
	if (t > 20) t = 20;

	let scope_prefix = (!getenv('UFI_AT_BIN') && exists_path('/usr/libexec/unisoc-modem/sim-scope.sh'))
		? `. /usr/libexec/unisoc-modem/sim-scope.sh && sim_scope ${s} && `
		: `MU300_SIM_SLOT=${s} `;
	let full_cmd = `${scope_prefix}${shell_quote(at_bin)} -t ${t} ${shell_quote(cmd)} 2>&1`;
	let p = fs.popen(full_cmd, 'r');
	if (!p)
		return { ok: false, raw: '', error: '无法启动 AT 适配器' };
	let raw = p.read('all') || '';
	let rc = p.close();
	raw = trim(replace(raw, /\r/g, ''));
	let ok = (rc == 0) && raw != '' && !match(uc(raw), /(^|\n)(ERROR|\+CME ERROR|\+CMS ERROR)/);
	return { ok, raw, rc };
};

export function run_lock_tool(args, slot) {
	let lock_bin = getenv('UFI_LOCK_BIN') || '/usr/libexec/unisoc-modem/lock';
	if (!is_exec(lock_bin))
		return { ok: false, out: '', error: 'lock tool unavailable' };
	let s = (slot == 1 || slot == '1') ? '1' : '0';
	let quoted = join(' ', map(args, a => shell_quote(a)));
	let scope_prefix = (!getenv('UFI_LOCK_BIN') && exists_path('/usr/libexec/unisoc-modem/sim-scope.sh'))
		? `. /usr/libexec/unisoc-modem/sim-scope.sh && sim_scope ${s} && `
		: `MU300_SIM_SLOT=${s} `;
	let p = fs.popen(`${scope_prefix}${shell_quote(lock_bin)} ${quoted} 2>&1`, 'r');
	if (!p) return { ok: false, out: '', error: 'popen failed' };
	let out = p.read('all') || '';
	let rc = p.close();
	return { ok: rc == 0, out: trim(out), rc };
};

const SIM_ERRORS = {
	dual_sim_unavailable: '当前设备或配置不支持双卡切换',
	invalid_sim: 'SIM 卡槽无效',
	modem_busy: '另一项模组操作正在执行，请稍后重试',
	sim_read_failed: '无法核验当前上网卡',
	sim_not_ready: '目标 SIM 尚未就绪',
	data_disconnect_failed: '旧数据连接未停止，已取消切换',
	sim_switch_failed_restored: '切换失败，已恢复原上网卡',
	sim_rollback_failed: '切换失败且恢复不完整，请检查 SIM 和信号',
	storage_failed: '设置保存失败',
	dual_boot_required: '双卡尚未共同初始化，请重启后检查状态',
	physical_board_unknown: '无法识别硬件卡槽版本，未更改选卡',
	physical_card_unsupported: '此功能不适用于当前机型',
	physical_card_unavailable: '此硬件版本没有所选 SIM',
	physical_mux_unavailable: 'SIM 选择驱动尚未就绪，请更新内核并重启',
	physical_card_power_failed: 'SIM 电源切换未完成',
	physical_mux_write_failed: 'SIM 硬件选择失败',
	v50_board_unknown: '无法识别 V50 硬件版本，未更改选卡',
	v50_card_unsupported: '此功能仅适用于 V50',
	v50_card_unavailable: '此硬件版本没有所选 SIM',
	v50_mux_unavailable: 'SIM 选择驱动尚未就绪，请更新内核并重启',
	v50_card_power_failed: 'SIM 电源切换未完成',
	v50_mux_write_failed: 'SIM 硬件选择失败',
	'Enable the target SIM radio before switching': '请先开启目标 SIM 的射频，再切换上网卡',
	'A data SIM switch is already running': '已有切卡任务正在执行，请稍候',
	'Data SIM changed; refresh before switching': '当前上网卡已变化，请刷新后重试'
};

export function translate_sim_error(err) {
	let s = trim('' + (err || ''));
	if (s == '') return '';
	return SIM_ERRORS[s] || s;
};

function data_sim_bin() {
	return getenv('UFI_DATA_SIM_BIN') || '/usr/libexec/unisoc-modem/data-sim';
}

function is_e5_data_sim(bin) {
	let head = fs.readfile(bin) || '';
	return index(substr(head, 0, 80), 'python') >= 0;
}

function physical_card_label(model, n) {
	if (model == 'f50pro' && (n == 3 || n == 4))
		return '外置 SIM ' + (n == 4 ? '1' : '2');
	return (n == 3 ? '外置 SIM 1' : ('内置 SIM ' + (n + 1)));
}

export function get_sim_switch_info() {
	let active_slot = get_default_data_sim_slot();
	let phys_bin = getenv('UFI_PHYSICAL_SIM_BIN') || '/opt/mu300/bin/mu300-physical-sim';
	if (is_exec(phys_bin)) {
		let pp = fs.popen(`${shell_quote(phys_bin)} status 2>/dev/null`, 'r');
		let pout = pp ? trim(pp.read('all') || '') : '';
		if (pp) pp.close();
		let phys = null;
		try { phys = json(pout); } catch (e) {}
		if (phys && phys.supported) {
			let model = '' + (phys.model || 'v50');
			let cards = type(phys.cards) == 'array' ? [...phys.cards] : [];
			if (model == 'f50pro') {
				let ord = (n) => (n == 4 ? 3 : (n == 3 ? 4 : n));
				cards = sort(cards, (a, b) => ord(int(a)) - ord(int(b)));
			} else {
				cards = sort(cards, (a, b) => int(a) - int(b));
			}
			let prefix = (model == 'f50pro') ? 'f50pro' : ((model == 'u30pro') ? 'u30pro' : 'v50');
			let options = [];
			for (let c in cards) {
				let n = int(c);
				push(options, {
					value: `${prefix}-card-${n}`,
					card: n,
					label: physical_card_label(model, n)
				});
			}
			let cur_card = (phys.active_card != null) ? int(phys.active_card) : phys.saved_card;
			return {
				ok: true,
				supported: true,
				mode: 'physical',
				model,
				ready: phys.ready !== false,
				active_card: phys.active_card,
				saved_card: phys.saved_card,
				current_target: cur_card != null ? `${prefix}-card-${cur_card}` : (length(options) > 0 ? options[0].value : ''),
				slot: active_slot,
				slots: get_sim_slot_count(),
				options
			};
		}
	}

	let bin = data_sim_bin();
	let slots = get_sim_slot_count();
	let d = null;
	if (is_exec(bin)) {
		let p = fs.popen(`${shell_quote(bin)} get 2>/dev/null`, 'r');
		let out = p ? trim(p.read('all') || '') : '';
		if (p) p.close();
		try { d = json(out); } catch (e) {}
	}
	let actual = (d && d.actual_sim != null) ? int(d.actual_sim)
		: ((d && d.data_sim != null) ? int(d.data_sim) : active_slot);
	let saved = (d && d.saved_sim != null) ? int(d.saved_sim) : actual;
	let ok_flag = d ? (d.ok === true || d.ok == 1) : false;
	let ready = d ? (d.ready !== false && d.ready !== 0) : false;
	let options = slots == 2
		? [{ value: '0', label: 'SIM1' }, { value: '1', label: 'SIM2' }]
		: [{ value: '0', label: 'SIM1' }];
	return {
		ok: ok_flag,
		supported: slots == 2 && ok_flag,
		mode: 'dual',
		slots,
		ready: ready && slots == 2 && ok_flag,
		actual_sim: actual,
		saved_sim: saved,
		current_target: '' + actual,
		slot: actual,
		options
	};
};

export function start_sim_switch(target) {
	let tgt = trim('' + (target ?? ''));
	if (!match(tgt, /^(0|1|(v50|u30pro|f50pro)-card-[0-4])$/))
		return { ok: false, error: 'SIM 卡槽参数无效' };

	let bin = data_sim_bin();
	if (!is_exec(bin))
		return { ok: false, error: '当前固件未提供 OpenWrt 切卡适配器' };

	if (is_e5_data_sim(bin)) {
		if (tgt != '0' && tgt != '1')
			return { ok: false, error: '当前机型仅支持双卡槽 0/1 切换' };
		let cur = '' + get_default_data_sim_slot();
		let gp = fs.popen(`${shell_quote(bin)} get 2>/dev/null`, 'r');
		let gout = gp ? trim(gp.read('all') || '') : '';
		if (gp) gp.close();
		try {
			let g = json(gout);
			if (g && (g.data_sim === 0 || g.data_sim === 1)) cur = '' + g.data_sim;
		} catch (e) {}
		let payload = sprintf('%J', { slot: tgt, current: cur, confirm: true });
		let p = fs.popen(`printf '%s' ${shell_quote(payload)} | ${shell_quote(bin)} set 2>&1`, 'r');
		let out = p ? trim(p.read('all') || '') : '';
		let rc = p ? p.close() : 1;
		let r = null;
		try { r = json(out); } catch (e) {}
		if (r && r.ok) {
			return {
				ok: true,
				id: r.id || '',
				state: r.state || (r.unchanged ? 'done' : 'running'),
				unchanged: !!r.unchanged,
				target: tgt
			};
		}
		return { ok: false, error: translate_sim_error((r && r.error) || out || '切卡启动失败'), rc };
	}

	let p = fs.popen(`${shell_quote(bin)} start ${shell_quote(tgt)} 2>&1`, 'r');
	let out = p ? trim(p.read('all') || '') : '';
	let rc = p ? p.close() : 1;
	let r = null;
	try { r = json(out); } catch (e) {}
	if (r && (r.ok === true || r.ok == 1) && r.id) {
		return { ok: true, id: '' + r.id, state: 'running', target: tgt };
	}
	return { ok: false, error: translate_sim_error((r && r.error) || out || '切卡启动失败'), rc };
};

export function get_sim_switch_status(job_id) {
	let id = trim('' + (job_id || ''));
	if (!match(id, /^[A-Za-z0-9]{8,64}$/))
		return { ok: false, state: 'error', error: '无效的切卡任务 ID' };
	let bin = data_sim_bin();
	if (!is_exec(bin))
		return { ok: false, state: 'error', error: '切卡适配器不可用' };
	let p = fs.popen(`${shell_quote(bin)} status ${shell_quote(id)} 2>&1`, 'r');
	let out = p ? trim(p.read('all') || '') : '';
	if (p) p.close();
	let r = null;
	try { r = json(out); } catch (e) {}
	if (!r)
		return { ok: false, state: 'error', error: out || '读取切卡状态失败' };
	let st = '' + (r.state || 'running');
	let ok = (r.ok === true || r.ok == 1);
	return {
		ok,
		id,
		state: st,
		error: r.error ? translate_sim_error(r.error) : ''
	};
};

export function read_power_info() {
	const base = '/sys/class/power_supply';
	let board = detect_board();
	let model = rd('/etc/mu300/model');
	let batteryless = (board == 'f50' || board == 'v50' || model == 'f50pro');

	let entries = fs.lsdir(SYSROOT + base) || [];
	let names = ['battery', 'sc27xx-fgu', ...entries];
	let seen = {};
	let bat_dir = null;
	let usb_online = null;

	for (let name in names) {
		if (seen[name]) continue;
		seen[name] = true;
		let p = base + '/' + name;
		if (!exists_path(p)) continue;
		let kind = rd(p + '/type');
		if (!batteryless && !bat_dir && (name == 'battery' || name == 'sc27xx-fgu' || kind == 'Battery')) {
			if (rd(p + '/present') != '0') {
				let cap_s = rd(p + '/capacity');
				if (match(cap_s, /^[0-9]+$/) && int(cap_s) <= 100)
					bat_dir = p;
			}
		}
		if (name in ['usb', 'ac', 'bq256xx-charger', 'u30pro-charger-master'] || match(kind, /^(USB|Mains)/)) {
			let on = rd(p + '/online');
			if (on == '1') usb_online = true;
			else if (on == '0' && usb_online == null) usb_online = false;
		}
	}

	if (!bat_dir) {
		return {
			present: false,
			capacity: 100,
			charging: usb_online == true,
			status: usb_online ? 'Full' : 'Unknown',
			current_uA: -1,
			voltage_uV: -1,
			power_connected: usb_online == true
		};
	}

	let cap = int(rd(bat_dir + '/capacity') || 0);
	let status = rd(bat_dir + '/status');
	if (status == '' && board == 'u30pro')
		status = rd(base + '/u30pro-charger-master/status');
	let cur_s = rd(bat_dir + '/current_now');
	let vol_s = rd(bat_dir + '/voltage_now');
	let cur = match(cur_s, /^-?[0-9]+$/) ? int(cur_s) : -1;
	let vol = match(vol_s, /^-?[0-9]+$/) ? int(vol_s) : -1;
	let charging = (status == 'Charging' || status == 'Full' || (usb_online == true && status != 'Discharging'));

	return {
		present: true,
		capacity: cap,
		charging,
		status: status || 'Unknown',
		current_uA: cur,
		voltage_uV: vol,
		power_connected: usb_online == true || charging
	};
};

// Filter out virtual case estimators (frame/front/back/bkchg/skin/shell),
// unpopulated constant-~60C NTC channels on Unisoc boards (wcn/usb),
// charger/power-supply thermal zones (chg/battery/bms/tcpm/pd/typec),
// and abnormal/disabled sensor values (<= 0 mC or >= 120000 mC).
const THERMAL_EXCLUDE_RE = /(chg|charger|front|back|frame|skin|shell|wcn|usb|battery|bms|tcpm|typec|virtual|dummy)/;
const THERMAL_CPU_RE = /^(soc|apcpu[0-9]*|core[0-9]*|cluster[0-9]*|big[0-9]*|mid[0-9]*|lit[0-9]*|cpu[0-9]*|gpu)(-|$)/;

export function is_excluded_thermal_zone(ztype) {
	let lt = lc(trim('' + (ztype || '')));
	if (lt == '') return true;
	if (lt == 'soc-thmzone') return false;
	return !!match(lt, THERMAL_EXCLUDE_RE);
};

export function read_thermal_zones(root_override) {
	let base = (root_override != null ? root_override : SYSROOT) + '/sys/class/thermal';
	let items = sort(filter(fs.lsdir(base) || [], n => !!match(n, /^thermal_zone[0-9]+$/)));
	let zones = [];
	let seen = {};
	let cpu_max = -1;
	let all_max = -1;
	for (let name in items) {
		let zdir = `${base}/${name}`;
		let mode = trim(fs.readfile(`${zdir}/mode`) || '');
		if (lc(mode) == 'disabled') continue;
		let ztype = trim(fs.readfile(`${zdir}/type`) || '');
		if (is_excluded_thermal_zone(ztype)) continue;
		let ts = trim(fs.readfile(`${zdir}/temp`) || '');
		if (!match(ts, /^-?[0-9]+$/)) continue;
		let tv = int(ts);
		// Reject dead/disconnected (<= 0 mC) and open-circuit/abnormal (>= 120 C) readings
		if (tv <= 0 || tv >= 120000) continue;
		let lt = lc(ztype);
		if (exists(seen, lt)) {
			let idx = seen[lt];
			if (tv > zones[idx].temp) zones[idx].temp = tv;
		} else {
			seen[lt] = length(zones);
			push(zones, { type: ztype, temp: tv });
		}
		if (tv > all_max) all_max = tv;
		if (match(lt, THERMAL_CPU_RE) && tv > cpu_max) cpu_max = tv;
	}
	return { max: (cpu_max >= 0 ? cpu_max : all_max), zones };
};

export function read_cpu_freq() {
	let out = {};
	let dir = '/sys/devices/system/cpu';
	for (let name in sort(fs.lsdir(SYSROOT + dir) || [])) {
		if (!match(name, /^cpu[0-9]+$/)) continue;
		let cur_s = rd(`${dir}/${name}/cpufreq/scaling_cur_freq`);
		let max_s = rd(`${dir}/${name}/cpufreq/cpuinfo_max_freq`);
		out[name] = {
			cur: match(cur_s, /^[0-9]+$/) ? int(int(cur_s) / 1000) : 0,
			max: match(max_s, /^[0-9]+$/) ? int(int(max_s) / 1000) : 0
		};
	}
	return out;
};

function read_proc_stat() {
	let txt = fs.readfile(SYSROOT + '/proc/stat') || '';
	let stats = {};
	for (let line in split(txt, '\n')) {
		if (substr(line, 0, 3) != 'cpu') continue;
		let parts = split(trim(line), /[[:space:]]+/);
		if (length(parts) < 5) continue;
		let name = parts[0];
		let total = 0;
		for (let i = 1; i < length(parts); i++)
			total += int(parts[i] || 0);
		let idle = int(parts[4] || 0) + int(parts[5] || 0);
		stats[name] = { total, idle };
	}
	return stats;
}

export function read_cpu_usage() {
	let cache_file = cfg.run_dir() + '/cpu_stat_prev.json';
	let prev = cfg.read_json(cache_file, null);
	let cur = read_proc_stat();
	let now_ms = clock(true)[0] * 1000 + int(clock(true)[1] / 1000000);

	if (!prev || !prev.stats || (now_ms - (prev.ts || 0)) > 5000 || (now_ms - (prev.ts || 0)) < 50) {
		prev = { ts: now_ms, stats: cur };
		sleep(100);
		cur = read_proc_stat();
		now_ms = clock(true)[0] * 1000 + int(clock(true)[1] / 1000000);
	}

	cfg.write_json(cache_file, { ts: now_ms, stats: cur }, 0o600);

	let usage_map = {};
	let overall = 0.0;
	for (let k, s1 in prev.stats) {
		let s2 = cur[k];
		if (!s2) continue;
		let dt = s2.total - s1.total;
		let di = s2.idle - s1.idle;
		let pct = (dt > 0) ? ((dt - di) * 100.0 / dt) : 0.0;
		if (pct < 0.0) pct = 0.0;
		if (pct > 100.0) pct = 100.0;
		let fmt = sprintf('%.1f', pct);
		usage_map[k] = fmt;
		if (k == 'cpu') overall = +fmt;
	}
	return { overall, map: usage_map };
};

export function read_mem_info() {
	let txt = fs.readfile(SYSROOT + '/proc/meminfo') || '';
	let total = 0, avail = 0, free_kb = 0, buf_kb = 0, cache_kb = 0, swap_total = 0, swap_free = 0;
	let has_avail = false;
	for (let line in split(txt, '\n')) {
		let parts = split(trim(line), /[[:space:]]+/);
		if (length(parts) < 2) continue;
		let v = int(parts[1] || 0);
		if (parts[0] == 'MemTotal:') total = v;
		else if (parts[0] == 'MemAvailable:') { avail = v; has_avail = true; }
		else if (parts[0] == 'MemFree:') free_kb = v;
		else if (parts[0] == 'Buffers:') buf_kb = v;
		else if (parts[0] == 'Cached:') cache_kb = v;
		else if (parts[0] == 'SwapTotal:') swap_total = v;
		else if (parts[0] == 'SwapFree:') swap_free = v;
	}
	if (!has_avail) avail = free_kb + buf_kb + cache_kb;
	let used = total > avail ? (total - avail) : 0;
	let pct = total > 0 ? (used * 100.0 / total) : 0.0;
	let swap_used = swap_total > swap_free ? (swap_total - swap_free) : 0;
	let swap_pct = swap_total > 0 ? (swap_used * 100.0 / swap_total) : 0.0;
	let fmt = sprintf('%.1f', pct);
	return {
		usage_percent: +fmt,
		info: {
			mem_total_kb: total,
			mem_available_kb: avail,
			mem_used_kb: used,
			mem_usage_percent: fmt,
			swap_total_kb: swap_total,
			swap_free_kb: swap_free,
			swap_used_kb: swap_used,
			swap_usage_percent: sprintf('%.1f', swap_pct)
		}
	};
};

export function read_net_speed() {
	// Prefer native OpenWrt rate collector if present
	let r = ubus_call('mu300rates', 'rates', {});
	if (r && r.rx_bps != null && r.tx_bps != null) {
		return { rx: int(r.rx_bps), tx: int(r.tx_bps) };
	}
	let e5r = ubus_call('e5status', 'rates', { slot: '' + get_default_data_sim_slot() });
	if (e5r && e5r.rx_bps != null && e5r.tx_bps != null) {
		return { rx: int(e5r.rx_bps), tx: int(e5r.tx_bps) };
	}

	let dev = get_wan_device();
	let rx_s = rd(`/sys/class/net/${dev}/statistics/rx_bytes`);
	let tx_s = rd(`/sys/class/net/${dev}/statistics/tx_bytes`);
	if (!match(rx_s, /^[0-9]+$/) || !match(tx_s, /^[0-9]+$/))
		return { rx: 0, tx: 0 };

	let rx = int(rx_s), tx = int(tx_s);
	let now_ms = clock(true)[0] * 1000 + int(clock(true)[1] / 1000000);
	let cf = cfg.run_dir() + '/net_speed_prev.json';
	let prev = cfg.read_json(cf, null);
	cfg.write_json(cf, { ts: now_ms, dev, rx, tx }, 0o600);
	if (!prev || prev.dev != dev || now_ms <= prev.ts)
		return { rx: 0, tx: 0 };
	let dt = (now_ms - prev.ts) / 1000.0;
	let drx = rx >= prev.rx ? int((rx - prev.rx) / dt) : 0;
	let dtx = tx >= prev.tx ? int((tx - prev.tx) / dt) : 0;
	return { rx: drx, tx: dtx };
};

function is_removable_sd_dev(dev_path) {
	if (!dev_path || substr(dev_path, 0, 5) != '/dev/') return false;
	let dev = substr(dev_path, 5);
	// Resolve base block device name: mmcblk1p1 -> mmcblk1, sdb1 -> sdb
	let base = dev;
	let m_mmc = match(dev, /^(mmcblk[0-9]+)/);
	if (m_mmc) {
		base = m_mmc[1];
		// mmcblk0 is internal eMMC; mmcblk1+ is external TF/SD slot
		if (base == 'mmcblk0') return false;
		let dtype = rd(`/sys/block/${base}/device/type`);
		if (dtype == 'SD' || dtype == 'SDIO' || rd(`/sys/block/${base}/removable`) == '1')
			return true;
		return (base != 'mmcblk0');
	}
	let m_sd = match(dev, /^(sd[a-z]+)/);
	if (m_sd) {
		base = m_sd[1];
		// Internal UFS is sda..sdf with removable=0; USB/external SD reader has removable=1
		return rd(`/sys/block/${base}/removable`) == '1';
	}
	return false;
}

export function read_storage_info() {
	let internal = { total: 0, used: 0, available: 0 };
	let external = { total: null, used: null, available: null };
	let p = fs.popen("df -k / 2>/dev/null | tail -n 1", 'r');
	if (p) {
		let line = trim(p.read('all') || '');
		p.close();
		let cols = split(line, /[[:space:]]+/);
		if (length(cols) >= 4 && match(cols[1], /^[0-9]+$/)) {
			internal.total = int(cols[1]) * 1024;
			internal.used = int(cols[2]) * 1024;
			internal.available = int(cols[3]) * 1024;
		}
	}
	// Only report SD card if an actual removable SD/TF or removable USB block device is mounted.
	let mounts = fs.readfile(SYSROOT + '/proc/mounts') || '';
	for (let ln in split(mounts, '\n')) {
		let cols = split(trim(ln), /[[:space:]]+/);
		if (length(cols) < 2) continue;
		let dev = cols[0], mp = cols[1];
		if (!is_removable_sd_dev(dev)) continue;
		if (mp == '/' || substr(mp, 0, 4) == '/rom' || substr(mp, 0, 8) == '/overlay') continue;
		let dp = fs.popen(`df -k ${shell_quote(mp)} 2>/dev/null | tail -n 1`, 'r');
		if (!dp) continue;
		let line = trim(dp.read('all') || '');
		dp.close();
		let dc = split(line, /[[:space:]]+/);
		if (length(dc) >= 4 && match(dc[1], /^[0-9]+$/)) {
			external.total = int(dc[1]) * 1024;
			external.used = int(dc[2]) * 1024;
			external.available = int(dc[3]) * 1024;
			break;
		}
	}
	return { internal, external };
};

export function read_usb_status() {
	let devices = [];
	let max_speed = 0;
	let usb_dir = '/sys/bus/usb/devices';
	for (let name in sort(fs.lsdir(SYSROOT + usb_dir) || [])) {
		if (substr(name, 0, 3) == 'usb') continue;
		let prod = rd(`${usb_dir}/${name}/product`);
		let spd_s = rd(`${usb_dir}/${name}/speed`);
		if (prod == '' || spd_s == '') continue;
		if (index(lc(prod), 'host controller') >= 0 || index(lc(prod), 'hdrc') >= 0) continue;
		let spd = int(spd_s);
		if (spd > max_speed) max_speed = spd;
		push(devices, { path: name, product: prod, speed: spd });
	}

	let typec_mode = 'unknown';
	let gadget_speed = 'unknown';
	let android_state = uc(rd('/sys/class/android_usb/android0/state'));
	if (android_state != '') {
		typec_mode = (android_state == 'DISCONNECTED') ? 'host' : 'gadget';
	} else {
		for (let port in fs.lsdir(SYSROOT + '/sys/class/typec') || []) {
			let role = lc(rd(`/sys/class/typec/${port}/data_role`));
			if (index(role, '[host]') >= 0) { typec_mode = 'host'; break; }
			if (index(role, '[device]') >= 0) { typec_mode = 'gadget'; break; }
		}
	}

	for (let udc in fs.lsdir(SYSROOT + '/sys/class/udc') || []) {
		let raw = rd(`/sys/class/udc/${udc}/current_speed`);
		if (raw != '' && uc(raw) != 'UNKNOWN') {
			if (typec_mode == 'unknown') typec_mode = 'gadget';
			if (raw == 'low-speed') gadget_speed = 'USB 1.0 (1.5Mbps)';
			else if (raw == 'full-speed') gadget_speed = 'USB 1.1 (12Mbps)';
			else if (raw == 'high-speed') gadget_speed = 'USB 2.0 (480Mbps)';
			else if (raw == 'super-speed') gadget_speed = 'USB 3.0 (5Gbps)';
			else if (raw == 'super-speed-plus') gadget_speed = 'USB 3.1 (10Gbps)';
			else gadget_speed = raw;
			break;
		}
	}

	return {
		maxSpeed: max_speed,
		details: {
			typec_mode,
			gadget_speed,
			devices
		}
	};
};

export function read_net_conn_count() {
	function count_lines(path, is_tcp) {
		let txt = fs.readfile(SYSROOT + path);
		if (txt == null) return is_tcp ? [-1, -1] : -1;
		let lines = split(txt, '\n');
		let total = 0, active = 0;
		for (let i = 1; i < length(lines); i++) {
			let ln = trim(lines[i]);
			if (ln == '') continue;
			total++;
			if (is_tcp) {
				let cols = split(ln, /[[:space:]]+/);
				if (length(cols) >= 4 && cols[3] == '01') active++;
			}
		}
		return is_tcp ? [total, active] : total;
	}
	let tcp_pair = count_lines('/proc/net/tcp', true);
	let tcp = tcp_pair[0], tcp_active = tcp_pair[1];
	return {
		tcp: '' + tcp,
		tcp_active: '' + tcp_active,
		tcp_other: '' + ((tcp >= 0 && tcp_active >= 0) ? (tcp - tcp_active) : -1),
		tcp6: '' + count_lines('/proc/net/tcp6', false),
		udp: '' + count_lines('/proc/net/udp', false),
		udp6: '' + count_lines('/proc/net/udp6', false),
		unix: '' + count_lines('/proc/net/unix', false)
	};
};

export function read_uptime_ms() {
	let raw = rd('/proc/uptime');
	let parts = split(raw, /[[:space:]]+/);
	if (length(parts) >= 1 && match(parts[0], /^[0-9]+(\.[0-9]+)?$/))
		return int(+parts[0] * 1000.0);
	return 0;
};

export function read_traffic_data(slot) {
	let s = (slot == 1 || slot == '1') ? 1 : 0;
	let res = ubus_call('unisoc.traffic', 'get', { slot: s });
	if (res && type(res) == 'object')
		return res;

	// Fallback: read unisoc-modem traffic ledger directly
	let dir = (s == 1) ? '/etc/unisoc-modem/traffic/sim1' : '/etc/unisoc-modem/traffic';
	let state = cfg.read_json(SYSROOT + dir + '/state.json', null);
	if (!state) return null;
	let days = [];
	for (let k in reverse(sort(keys(state.days || {}))))
		push(days, { date: k, rx: state.days[k].rx || 0, tx: state.days[k].tx || 0 });
	let months = [];
	for (let k in reverse(sort(keys(state.months || {}))))
		push(months, { date: k, rx: state.months[k].rx || 0, tx: state.months[k].tx || 0 });
	return { config: state.config || {}, status: {}, days, months };
};

export function compute_billing_cycle(settlement_day, now_ts) {
	let sday = int(settlement_day || 1);
	if (sday < 1) sday = 1;
	if (sday > 31) sday = 31;
	let now = localtime(now_ts ?? time());
	let y = now.year, m = now.mon, d = now.mday;

	function days_in_month(yr, mo) {
		let next_y = mo == 12 ? yr + 1 : yr;
		let next_m = mo == 12 ? 1 : mo + 1;
		let t = timelocal({ year: next_y, mon: next_m, mday: 1, hour: 0, min: 0, sec: 0 }) - 86400;
		return localtime(t).mday;
	}

	let cur_anchor = sday <= days_in_month(y, m) ? sday : days_in_month(y, m);
	let sy = y, sm = m, sd = cur_anchor;
	let ey, em, ed;
	if (d >= cur_anchor) {
		ey = (m == 12) ? y + 1 : y;
		em = (m == 12) ? 1 : m + 1;
		ed = sday <= days_in_month(ey, em) ? sday : days_in_month(ey, em);
	} else {
		sy = (m == 1) ? y - 1 : y;
		sm = (m == 1) ? 12 : m - 1;
		sd = sday <= days_in_month(sy, sm) ? sday : days_in_month(sy, sm);
		ey = y; em = m; ed = cur_anchor;
	}
	let start_ts = timelocal({ year: sy, mon: sm, mday: sd, hour: 0, min: 0, sec: 0 });
	let end_excl_ts = timelocal({ year: ey, mon: em, mday: ed, hour: 0, min: 0, sec: 0 });
	let end_incl = localtime(end_excl_ts - 86400);
	return {
		start: sprintf('%04d-%02d-%02d', sy, sm, sd),
		end: sprintf('%04d-%02d-%02d', end_incl.year, end_incl.mon, end_incl.mday),
		start_ts,
		end_excl_ts
	};
};

export function get_traffic_summary(slot, settlement_day) {
	let td = read_traffic_data(slot);
	let now = localtime(time());
	let today_str = sprintf('%04d-%02d-%02d', now.year, now.mon, now.mday);
	let month_str = sprintf('%04d-%02d', now.year, now.mon);
	let daily = 0, monthly = 0, billing_total = 0;
	let cycle = compute_billing_cycle(settlement_day);

	if (td && type(td.days) == 'array') {
		for (let row in td.days) {
			let b = int(row.rx || 0) + int(row.tx || 0);
			if (row.date == today_str) daily = b;
			if (row.date >= cycle.start && row.date <= cycle.end) billing_total += b;
		}
	}
	if (td && type(td.months) == 'array') {
		for (let row in td.months) {
			if (row.date == month_str) {
				monthly = int(row.rx || 0) + int(row.tx || 0);
				break;
			}
		}
	}
	if (monthly == 0 && td && td.status && td.status.month_bytes != null)
		monthly = int(td.status.month_bytes);
	if (daily == 0 && td && td.status && td.status.today_bytes != null)
		daily = int(td.status.today_bytes);

	return {
		daily,
		monthly,
		billing_cycle_start: cycle.start,
		billing_cycle_end: cycle.end,
		billing_cycle_data: billing_total,
		days: (td && type(td.days) == 'array') ? td.days : []
	};
};

// Execute a shell command strictly inside the ufi-vroot virtual environment (/data, /sdcard, /system/bin).
export function run_vroot_shell(command, timeout_ms) {
	let vbin = getenv('UFI_VROOT_BIN') || '/usr/bin/ufi-vroot';
	let tms = int(timeout_ms || 100000);
	if (tms <= 0) tms = 100000;
	if (tms > 300000) tms = 300000;

	if (!is_exec(vbin)) {
		return { done: false, content: 'ufi-vroot binary not found: ' + vbin, rc: 127 };
	}

	let tmp_cmd = `${cfg.run_dir()}/cmd.${time()}.${int(clock(true)[1])}.sh`;
	cfg.ensure_dirs();
	fs.writefile(tmp_cmd, '' + command);
	let full = `${shell_quote(vbin)} sh --root ${shell_quote(cfg.vroot_dir())} --ns ${shell_quote(cfg.vroot_ns())} --timeout ${tms} < ${shell_quote(tmp_cmd)} 2>&1`;
	let p = fs.popen(full, 'r');
	if (!p) {
		fs.unlink(tmp_cmd);
		return { done: false, content: '无法启动 ufi-vroot', rc: 1 };
	}
	let out = p.read('all') || '';
	let rc = p.close();
	fs.unlink(tmp_cmd);
	return {
		done: rc == 0,
		content: rtrim(out, '\r\n'),
		rc
	};
};
