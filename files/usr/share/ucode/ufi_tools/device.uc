// Device info, system config, and traffic endpoints.
'use strict';

import * as fs from 'fs';
import * as digest from 'ufi_tools.hash';
import * as cfg from 'ufi_tools.config';
import * as plat from 'ufi_tools.platform';
import * as cell from 'ufi_tools.cellular';

function parse_bool(val) {
	if (val === true || val === 1) return true;
	if (val === false || val === 0 || val == null) return false;
	let s = lc(trim('' + val));
	return s == '1' || s == 'true' || s == 'yes' || s == 'on';
}

function power_saving_payload(st) {
	let pwr = plat.read_power_info();
	let enabled = !!st.power_saving_mode_enabled;
	let charge_auto = !!st.power_saving_charge_auto_enabled;
	let active = enabled && !(charge_auto && pwr.power_connected);
	return {
		power_saving_mode_enabled: enabled,
		power_saving_mode_active: active,
		charge_auto_enabled: charge_auto,
		is_power_connected: pwr.power_connected,
		base_wakelock_held: !active,
		screen_wakelock_held: !active && !!st.wakelock_enabled,
		legacy_wakelock_enabled: !!st.wakelock_enabled
	};
}

export function handle(ctx) {
	let p = ctx.path;
	let m = ctx.method;

	if (p == '/api/need_token' && m == 'GET') {
		let st = cfg.load_state();
		return ctx.json({ need_token: st.login_token_enabled == 'true' || st.login_token_enabled === true });
	}

	if (p == '/api/is_weak_token' && m == 'GET') {
		let st = cfg.load_state();
		return ctx.json({ is_weak_token: !!st.is_weak_token });
	}

	if (p == '/api/set_token' && m == 'POST') {
		let body = ctx.read_json();
		if (!body) return ctx.error('JSON 解析失败', 400);
		let token = trim('' + (body.token || ''));
		if (token == '') return ctx.error('请提供 token', 400);
		if (length(token) < 8 || length(token) > 128) return ctx.error('token 长度需为 8~128 位', 400);
		if (!match(token, /[a-zA-Z]/) || !match(token, /[0-9]/)) return ctx.error('口令需要至少同时包含数字和字母', 400);
		cfg.set_login_token(token);
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/get_res_server' && m == 'GET') {
		let st = cfg.load_state();
		return ctx.json({ res_server: st.res_server || 'https://pan.kanokano.cn' });
	}

	if (p == '/api/set_res_server' && m == 'POST') {
		let body = ctx.read_json();
		let url = trim('' + (body?.res_server || ''));
		if (url == '') return ctx.error('请提供 res_server', 400);
		cfg.update_state({ res_server: rtrim(url, '/') });
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/get_log_status' && m == 'GET') {
		let st = cfg.load_state();
		return ctx.json({ debug_log_enabled: st.debug_log_enabled ? 'true' : 'false' });
	}

	if (p == '/api/set_log_status' && m == 'POST') {
		let body = ctx.read_json();
		cfg.update_state({ debug_log_enabled: parse_bool(body?.debug_log_enabled) });
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/set_wakelock_status' && m == 'POST') {
		let body = ctx.read_json();
		cfg.update_state({ wakelock_enabled: parse_bool(body?.wakelock_enabled) });
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/power_saving_mode' && m == 'GET') {
		return ctx.json(power_saving_payload(cfg.load_state()));
	}

	if (p == '/api/power_saving_mode' && m == 'POST') {
		let body = ctx.read_json();
		if (!body || (!exists(body, 'enabled') && !exists(body, 'charge_auto_enabled')))
			return ctx.error('请提供 enabled 或 charge_auto_enabled', 400);
		let patch = {};
		if (exists(body, 'enabled')) {
			if (type(body.enabled) != 'bool') return ctx.error('enabled 必须是布尔值', 400);
			patch.power_saving_mode_enabled = body.enabled;
		}
		if (exists(body, 'charge_auto_enabled')) {
			if (type(body.charge_auto_enabled) != 'bool') return ctx.error('charge_auto_enabled 必须是布尔值', 400);
			patch.power_saving_charge_auto_enabled = body.charge_auto_enabled;
		}
		let st = cfg.update_state(patch);
		let out = power_saving_payload(st);
		out.result = 'success';
		return ctx.json(out);
	}

	if (p == '/api/set_auto_update_status' && m == 'POST') {
		let body = ctx.read_json();
		cfg.update_state({ auto_update_enabled: parse_bool(body?.auto_update_enabled) });
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/set_data_limit' && m == 'POST') {
		let body = ctx.read_json();
		if (!body) return ctx.error('JSON 解析失败', 400);
		let st = cfg.load_state();
		let lim_raw = exists(body, 'data_flow_max_limit') ? trim('' + (body.data_flow_max_limit ?? '')) : '';
		let max_lim = -1;
		if (lim_raw != '' && lim_raw != '-1') {
			if (!match(lim_raw, /^-?[0-9]+(\.[0-9]+)?$/))
				return ctx.error('data_flow_max_limit 必须是数字', 400);
			let n = int(+lim_raw);
			max_lim = n <= 0 ? -1 : n;
		}
		let flow_type = body.data_flow_check_daily_or_monthly;
		if (!(flow_type in ['daily', 'monthly', 'billing_cycle']))
			flow_type = 'monthly';

		let sday = exists(body, 'data_flow_settlement_day')
			? int(body.data_flow_settlement_day)
			: int(st.data_flow_settlement_day || 1);
		if (sday < 1 || sday > 31)
			return ctx.error('结日必须为 1–31 日', 400);

		let enabled = parse_bool(body.data_flow_limit_enabled);
		let fwd = parse_bool(body.data_limit_status_forward_enabled);
		let patch = {
			data_flow_limit_enabled: enabled ? '1' : '0',
			data_flow_max_limit: max_lim,
			data_flow_check_daily_or_monthly: flow_type,
			data_flow_settlement_day: sday,
			data_limit_status_forward_enabled: fwd ? '1' : '0'
		};
		if (!enabled) {
			patch.data_flow_limit_reached = false;
			// Restore WAN interface if previously brought down by limit
			if (st.data_flow_limit_reached)
				plat.ubus_call('network.interface.wan', 'up', {});
		}
		cfg.update_state(patch);
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/get_data_limit' && m == 'GET') {
		let st = cfg.load_state();
		let mode = st.data_flow_check_daily_or_monthly || 'monthly';
		let sday = int(st.data_flow_settlement_day || 1);
		let out = {
			data_flow_limit_enabled: st.data_flow_limit_enabled || '0',
			data_flow_max_limit: int(st.data_flow_max_limit ?? -1),
			data_flow_check_daily_or_monthly: mode,
			data_flow_settlement_day: sday,
			data_flow_limit_reached: !!st.data_flow_limit_reached,
			data_check_reference: 'openwrt',
			data_limit_status_forward_enabled: st.data_limit_status_forward_enabled || '0'
		};
		if (mode == 'billing_cycle') {
			let slot = plat.get_default_data_sim_slot();
			let tr = plat.get_traffic_summary(slot, sday);
			out.billing_cycle_start = tr.billing_cycle_start;
			out.billing_cycle_end = tr.billing_cycle_end;
			out.billing_cycle_data = tr.billing_cycle_data;
		}
		return ctx.json(out);
	}

	if (p == '/api/version_info' && m == 'GET') {
		let st = cfg.load_state();
		let model = plat.detect_model();
		return ctx.json({
			app_ver: cfg.APP_VER,
			app_ver_code: cfg.APP_VER_CODE,
			model,
			nickname: (st.nickname && st.nickname != '') ? st.nickname : model,
			accept_terms: !!st.accept_terms
		});
	}

	if (p == '/api/accept_terms' && m == 'POST') {
		cfg.update_state({ accept_terms: true });
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/set_nickname' && m == 'POST') {
		let body = ctx.read_json();
		let nick = trim('' + (body?.nickname || ''));
		if (length(nick) > 255) nick = substr(nick, 0, 255);
		cfg.update_state({ nickname: nick });
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/SELinux' && m == 'GET') {
		return ctx.json({ selinux: 'Disabled' });
	}

	if (p == '/api/sim_slot' && m == 'GET') {
		return ctx.json({ slot: '' + plat.get_default_data_sim_slot() });
	}

	if (p == '/api/getSubIds' && m == 'GET') {
		let cnt = plat.get_sim_slot_count();
		return ctx.json({ subIds: cnt == 2 ? [1, 2] : [1] });
	}

	if (p == '/api/getCurrentSubId' && m == 'GET') {
		return ctx.json({ subId: plat.get_default_data_sim_slot() + 1 });
	}

	if (p == '/api/connInfo' && m == 'GET') {
		return ctx.json({ result: 'success', data: plat.read_net_conn_count() });
	}

	if (p == '/api/usb_status' && m == 'GET') {
		return ctx.json(plat.read_usb_status());
	}

	if (p == '/api/get_current_location' && m == 'GET') {
		return ctx.json({ lat: null, lon: null, accuracy: null, time: null, ageMs: null });
	}

	if (p == '/api/beep_my_device' && m == 'POST') {
		let body = ctx.read_json() || {};
		let beep = trim('' + (body.beep ?? '1'));
		// Trigger LED blink or sound on E5 if available
		if (beep == '1' && fs.access('/usr/libexec/rpcd/e5-sounds', 'x')) {
			plat.ubus_call('e5-sounds', 'play', { name: 'find' });
		}
		return ctx.json({ beep, result: 'success' });
	}

	if (p == '/api/cellularUsage' && m == 'GET') {
		let method = ctx.query.method || 'date-range';
		let start_ms = ctx.param_int('startTime', null);
		let end_ms = ctx.param_int('endTime', null);
		let req_slot = ctx.query.slot || 'all';
		if (start_ms == null || end_ms == null)
			return ctx.error('缺少参数 startTime 或 endTime', 400);

		let slots = (req_slot == 'current') ? [plat.get_default_data_sim_slot()] : (plat.get_sim_slot_count() == 2 ? [0, 1] : [0]);
		let by_date = {};
		for (let s in slots) {
			let td = plat.read_traffic_data(s);
			if (td && type(td.days) == 'array') {
				for (let row in td.days) {
					let b = int(row.rx || 0) + int(row.tx || 0);
					by_date[row.date] = (by_date[row.date] || 0) + b;
				}
			}
		}

		let start_sec = int(start_ms / 1000);
		let end_sec = int(end_ms / 1000);
		let s_lt = localtime(start_sec);
		let cur = timelocal({ year: s_lt.year, mon: s_lt.mon, mday: s_lt.mday, hour: 0, min: 0, sec: 0 });
		let list = [];
		let total = 0;
		let guard = 0;
		while (cur <= end_sec && guard < 400) {
			let lt = localtime(cur);
			let ds = sprintf('%04d-%02d-%02d', lt.year, lt.mon, lt.mday);
			let b = by_date[ds] || 0;
			total += b;
			push(list, { date: ds, usage: '' + b });
			cur += 86400;
			guard++;
		}

		if (method == 'mills-range')
			return ctx.json({ result: 'success', usage: '' + total });
		return ctx.json({ result: 'success', usage: list });
	}

	if (p == '/api/baseDeviceInfo' && m == 'GET') {
		let st = cfg.load_state();
		let req_slot = ctx.param_int('slot', 0);
		let active_slot = plat.get_default_data_sim_slot();
		let sday = int(st.data_flow_settlement_day || 1);
		let mode = st.data_flow_check_daily_or_monthly || 'monthly';

		let pwr = plat.read_power_info();
		let therm = plat.read_thermal_zones();
		let cpu_freq = plat.read_cpu_freq();
		let cpu_use = plat.read_cpu_usage();
		let mem = plat.read_mem_info();
		let storage = plat.read_storage_info();
		let speed = plat.read_net_speed();
		let traffic = plat.get_traffic_summary(active_slot, sday);
		let op = cell.get_operator_info(req_slot);

		let client_ip = ctx.header('http-client-ip')
			|| ctx.header('x-forwarded-for')
			|| ctx.header('remote-addr')
			|| ctx.remote_addr
			|| '';

		return ctx.json({
			app_ver: cfg.APP_VER,
			app_ver_code: cfg.APP_VER_CODE,
			model: plat.detect_model(),
			battery: '' + pwr.capacity,
			daily_data: traffic.daily,
			monthly_data: traffic.monthly,
			billing_cycle_data: (mode == 'billing_cycle') ? traffic.billing_cycle_data : null,
			billing_cycle_start: (mode == 'billing_cycle') ? traffic.billing_cycle_start : null,
			billing_cycle_end: (mode == 'billing_cycle') ? traffic.billing_cycle_end : null,
			internal_available_storage: storage.internal.available,
			internal_used_storage: storage.internal.used,
			internal_total_storage: storage.internal.total,
			external_total_storage: storage.external.total,
			external_used_storage: storage.external.used,
			external_available_storage: storage.external.available,
			cpu_temp_list: therm.zones,
			cpu_temp: therm.max,
			client_ip,
			cpu_usage: cpu_use.overall,
			mem_usage: mem.usage_percent,
			cpuFreqInfo: cpu_freq,
			cpuUsageInfo: cpu_use.map,
			memInfo: mem.info,
			current_now: pwr.current_uA,
			voltage_now: pwr.voltage_uV,
			usb_port_switch: '0',
			cr_version: plat.detect_os_version(),
			lan_ipaddr: plat.get_gateway_ip(),
			ipv6_wan_ipaddr: plat.get_wan_ipv6(),
			realtime_rx_thrpt: '' + speed.rx,
			realtime_tx_thrpt: '' + speed.tx,
			battery_charging: pwr.charging ? '1' : '0',
			network_provider: op.displayNameZh,
			network_type: op.networkType,
			sim_slot: '' + active_slot,
			msisdn: '',
			data_flow_limit_reached: !!st.data_flow_limit_reached,
			boot_time: plat.read_uptime_ms()
		});
	}

	return false;
};
