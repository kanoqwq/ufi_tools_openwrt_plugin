#!/usr/bin/ucode
// UFI-TOOLS OpenWrt background daemon (uloop + ubus).
// - Publishes ubus object `ufi.tools`
// - Runs /sdcard/ufi_tools_boot.sh inside ufi-vroot once on startup
// - Schedules tasks.json with deadline timers (no busy polling)
// - Monitors data-limit threshold and low-battery alerts via OpenWrt services
'use strict';

import * as fs from 'fs';
import * as uloop from 'uloop';
import * as ubus from 'ubus';
import * as cfg from 'ufi_tools.config';
import * as digest from 'ufi_tools.hash';
import * as plat from 'ufi_tools.platform';
import * as tasks from 'ufi_tools.tasks';
import * as sms from 'ufi_tools.sms';

cfg.ensure_dirs();
uloop.init();

const bus = ubus.connect(null, 5);
if (!bus) die('ufi-tools daemon: ubus connect failed\n');

let task_timer = null;
let last_low_bat_alert = 0;
let seen_sms_keys = {};
let sms_watch_initialized = false;
let schedule_script_running = false;

function next_trigger_delay_ms() {
	let list = tasks.load_tasks();
	let now = time();
	let lt = localtime(now);
	let best_sec = null;

	for (let t in list) {
		if (!t.repeatDaily && t.hasTriggered) continue;
		let m = match(t.time || '', /^([0-9]{1,2}):([0-9]{2})$/);
		if (!m) continue;
		let hh = int(m[1]), mm = int(m[2]);
		let cand = timelocal({ year: lt.year, mon: lt.mon, mday: lt.mday, hour: hh, min: mm, sec: 0 });
		let last_run_sec = t.lastRunTimestamp ? int(t.lastRunTimestamp / 1000) : 0;
		// If today's slot is in the past (or already ran in this minute), schedule tomorrow if daily
		if (cand < now - 30 || (last_run_sec >= cand && last_run_sec < cand + 60)) {
			if (!t.repeatDaily) continue;
			cand += 86400;
		}
		let delta = cand - now;
		if (delta < 1) delta = 1;
		if (best_sec == null || delta < best_sec) best_sec = delta;
	}

	return best_sec == null ? null : (best_sec * 1000);
}

function run_due_tasks() {
	let list = tasks.load_tasks();
	let now = time();
	let lt = localtime(now);
	let changed = false;

	for (let t in list) {
		if (!t.repeatDaily && t.hasTriggered) continue;
		let m = match(t.time || '', /^([0-9]{1,2}):([0-9]{2})$/);
		if (!m) continue;
		let hh = int(m[1]), mm = int(m[2]);
		let slot_ts = timelocal({ year: lt.year, mon: lt.mon, mday: lt.mday, hour: hh, min: mm, sec: 0 });
		let last_run_sec = t.lastRunTimestamp ? int(t.lastRunTimestamp / 1000) : 0;
		if (now >= slot_ts && now <= slot_ts + 59 && last_run_sec < slot_ts) {
			t.lastRunTimestamp = now * 1000;
			t.hasTriggered = true;
			changed = true;
			cfg.append_log('daemon', 'triggering scheduled task: ' + (t.id || ''));
			try {
				tasks.execute_task_action(t);
			} catch (e) {
				cfg.append_log('daemon', 'task failed: ' + e);
			}
		}
	}
	if (changed) cfg.write_json(cfg.data_dir() + '/tasks.json', list, 0o600);
}

function arm_task_timer() {
	if (task_timer) {
		task_timer.cancel();
		task_timer = null;
	}
	let delay = next_trigger_delay_ms();
	if (delay == null) return;
	if (delay > 3600000) delay = 3600000; // Re-evaluate hourly for DST / clock sync
	task_timer = uloop.timer(delay, function() {
		run_due_tasks();
		arm_task_timer();
	});
}

function check_data_limit_and_power() {
	let st = cfg.load_state();

	// 1. Data limit enforcement reusing unisoc.traffic ledger
	if (st.data_flow_limit_enabled == '1' && int(st.data_flow_max_limit ?? -1) > 0) {
		let slot = plat.get_default_data_sim_slot();
		let mode = st.data_flow_check_daily_or_monthly || 'monthly';
		let tr = plat.get_traffic_summary(slot, int(st.data_flow_settlement_day || 1));
		let used = (mode == 'daily') ? tr.daily : ((mode == 'billing_cycle') ? tr.billing_cycle_data : tr.monthly);
		let lim = int(st.data_flow_max_limit);

		if (used >= lim && !st.data_flow_limit_reached) {
			cfg.update_state({ data_flow_limit_reached: true });
			bus.call('network.interface.wan', 'down', {});
			cfg.append_log('daemon', `data limit reached: ${used} >= ${lim}, WAN brought down`);
			if (st.data_limit_status_forward_enabled == '1' && st.sms_forward_enabled == '1') {
				try {
					sms.do_forward({
						address: 'DataLimit',
						body: `流量已达到限额 (${used} / ${lim} bytes)，已自动断开数据连接。`,
						timestamp: time() * 1000
					}, st, false);
				} catch (e) {}
			}
		} else if (used < lim && st.data_flow_limit_reached) {
			// New period started below threshold -> restore connection
			cfg.update_state({ data_flow_limit_reached: false });
			bus.call('network.interface.wan', 'up', {});
			cfg.append_log('daemon', 'new billing period below limit, WAN restored');
		}
	}

	// 2. Low battery alert forwarding
	if (st.power_status_forward_enabled == '1' && st.sms_forward_enabled == '1') {
		let pwr = plat.read_power_info();
		let now = time();
		if (pwr.present && !pwr.charging && pwr.capacity <= 20 && (now - last_low_bat_alert) >= 1800) {
			last_low_bat_alert = now;
			try {
				sms.do_forward({
					address: 'BatteryAlert',
					body: `设备电量低: ${pwr.capacity}% (未充电)`,
					timestamp: now * 1000
				}, st, false);
			} catch (e) {}
		}
	}
}

// Ensure clean side-effect-free user boot & schedule scripts exist inside vroot /sdcard
// (No Android iptables/socat/ADB hacks; OpenWrt manages system services natively.)
function has_executable_lines(path) {
	let txt = fs.readfile(path);
	if (!txt) return false;
	for (let ln in split(txt, '\n')) {
		let t = trim(ln);
		if (t == '' || substr(t, 0, 1) == '#' || t == 'sync') continue;
		return true;
	}
	return false;
}

function ensure_user_scripts() {
	let sd = cfg.vroot_dir() + '/sdcard';
	if (!fs.stat(sd)) return;
	let boot_sh = sd + '/ufi_tools_boot.sh';
	if (!fs.stat(boot_sh)) {
		fs.writefile(boot_sh, '#!/system/bin/sh\n# put script content here\n');
		fs.chmod(boot_sh, 0o755);
	}
	let sched_sh = sd + '/ufi_tools_schedule.sh';
	if (!fs.stat(sched_sh)) {
		fs.writefile(sched_sh, '#!/system/bin/sh\n# put periodic script content here\n');
		fs.chmod(sched_sh, 0o755);
	}
}

// Run user's /sdcard/ufi_tools_boot.sh inside ufi-vroot once on boot if it contains commands
function run_boot_script() {
	ensure_user_scripts();
	let boot_sh = cfg.vroot_dir() + '/sdcard/ufi_tools_boot.sh';
	if (has_executable_lines(boot_sh)) {
		cfg.append_log('daemon', 'running /sdcard/ufi_tools_boot.sh inside ufi-vroot');
		uloop.process('/usr/bin/ufi-vroot', [
			'sh', '--root', cfg.vroot_dir(), '--ns', cfg.vroot_ns(),
			'--timeout', '60000', 'sh /sdcard/ufi_tools_boot.sh'
		], { PATH: '/usr/sbin:/usr/bin:/sbin:/bin' }, function(rc) {
			cfg.append_log('daemon', 'ufi_tools_boot.sh exited rc=' + rc);
		});
	}
}

// Run user's /sdcard/ufi_tools_schedule.sh periodically ONLY if it has user commands
function run_schedule_script() {
	if (schedule_script_running) return;
	let sched_sh = cfg.vroot_dir() + '/sdcard/ufi_tools_schedule.sh';
	if (!has_executable_lines(sched_sh)) return;
	schedule_script_running = true;
	uloop.process('/usr/bin/ufi-vroot', [
		'sh', '--root', cfg.vroot_dir(), '--ns', cfg.vroot_ns(),
		'--timeout', '25000', 'sh /sdcard/ufi_tools_schedule.sh'
	], { PATH: '/usr/sbin:/usr/bin:/sbin:/bin' }, function(rc) {
		schedule_script_running = false;
		if (rc != 0) cfg.append_log('daemon', 'ufi_tools_schedule.sh exited rc=' + rc);
	});
}

// Independent SMS forwarding watcher (reads local SMS pool / e5-sms with zero AT contention)
function check_new_sms_forward() {
	let st = cfg.load_state();
	if (st.sms_forward_enabled != '1') {
		sms_watch_initialized = false;
		return;
	}
	let list = sms.read_all_sms();
	if (!sms_watch_initialized) {
		seen_sms_keys = {};
		for (let m in list)
			if (m._key) seen_sms_keys[m._key] = true;
		sms_watch_initialized = true;
		return;
	}
	for (let i = length(list) - 1; i >= 0; i--) {
		let m = list[i];
		if (!m._key || seen_sms_keys[m._key]) continue;
		seen_sms_keys[m._key] = true;
		if (m.tag == '2') continue; // Do not forward outgoing sent SMS
		if (sms.is_blacklisted(m.number, m._body, st)) continue;
		try {
			sms.do_forward({
				address: m.number,
				body: m._body,
				timestamp: m._ts
			}, st, true);
			cfg.append_log('sms_forward', 'forwarded SMS from ' + m.number);
		} catch (e) {
			cfg.append_log('sms_forward', 'forward failed: ' + e);
		}
	}
}

const ubus_obj = bus.publish('ufi.tools', {
	status: {
		call: function() {
			let st = cfg.load_state();
			return {
				running: true,
				app_ver: cfg.APP_VER,
				model: plat.detect_model(),
				firmware_family: plat.detect_firmware_family(),
				board: plat.detect_board(),
				vroot_dir: cfg.vroot_dir(),
				vroot_ns: cfg.vroot_ns(),
				advanced_enabled: cfg.advanced_enabled(),
				token_enabled: st.login_token_enabled == 'true' || st.login_token_enabled === true,
				is_weak_token: !!st.is_weak_token,
				tasks_count: length(tasks.load_tasks()),
				data_flow_limit_reached: !!st.data_flow_limit_reached
			};
		}
	},
	set_token: {
		args: { token: '' },
		call: function(req) {
			let tok = trim('' + (req.args?.token || ''));
			if (tok == '')
				return { ok: false, error: '口令不能为空' };
			if (length(tok) < 4 || length(tok) > 128)
				return { ok: false, error: '口令长度需为 4~128 位' };
			cfg.set_login_token(tok);
			cfg.append_log('auth', 'login token updated via LuCI ubus');
			return { ok: true, is_weak_token: cfg.is_weak_token(tok) };
		}
	},
	restart: {
		call: function() {
			cfg.append_log('daemon', 'service restart requested via LuCI ubus');
			uloop.process('/bin/sh', ['-c', 'sleep 1; /etc/init.d/ufi-tools restart >/dev/null 2>&1'], {}, function() {});
			return { ok: true };
		}
	},
	reload_tasks: {
		call: function() {
			arm_task_timer();
			return { ok: true };
		}
	},
	emit_log: {
		args: { tag: '', msg: '' },
		call: function(req) {
			cfg.append_log(req.args?.tag || 'ufi', req.args?.msg || '');
			return { ok: true };
		}
	}
});

if (!ubus_obj) die('ufi-tools daemon: failed to publish ubus object ufi.tools\n');

run_boot_script();
arm_task_timer();
check_new_sms_forward();

// Run user schedule script & independent SMS forward watcher every 30s (zero AT polling)
let fast_timer;
fast_timer = uloop.timer(30000, function() {
	run_schedule_script();
	check_new_sms_forward();
	fast_timer.set(30000);
});

// Check traffic limit & battery alerts every 60 seconds (reusing existing OpenWrt accounting)
let health_timer;
health_timer = uloop.timer(60000, function() {
	check_data_limit_and_power();
	health_timer.set(60000);
});

uloop.signal(15, () => uloop.end());
uloop.signal(2, () => uloop.end());
uloop.run();
