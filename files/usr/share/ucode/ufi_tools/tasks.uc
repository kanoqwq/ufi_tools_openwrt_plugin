// Scheduled tasks module (CRUD + action executor shared with daemon.uc).
'use strict';

import * as cfg from 'ufi_tools.config';
import * as plat from 'ufi_tools.platform';
import * as cell from 'ufi_tools.cellular';
import * as sms from 'ufi_tools.sms';

function tasks_file() {
	return cfg.data_dir() + '/tasks.json';
}

export function load_tasks() {
	let list = cfg.read_json(tasks_file(), []);
	return type(list) == 'array' ? list : [];
};

export function save_tasks(list) {
	cfg.write_json(tasks_file(), list, 0o600);
	plat.ubus_call('ufi.tools', 'reload_tasks', {});
};

function normalize_time(t) {
	let s = trim('' + (t || ''));
	let m = match(s, /^([0-9]{1,2}):([0-9]{2})(:[0-9]{2})?$/);
	if (m) return sprintf('%02d:%02d', int(m[1]), int(m[2]));
	return s;
}

export function execute_task_action(task) {
	let act = task.actionMap || {};
	let slot = int(act.slot || 0);
	if (slot != 0 && slot != 1) slot = 0;

	if (act.kano_do_sms_forward_action == '1') {
		let st = cfg.load_state();
		if (st.sms_forward_enabled == '1') {
			try {
				sms.do_forward({
					address: 'ScheduledTask',
					body: '定时任务触发测试消息 (' + (task.id || '') + ')',
					timestamp: time() * 1000
				}, st, true);
			} catch (e) {
				cfg.append_log('task', 'sms_forward error: ' + e);
			}
		}
	}

	if (act.kano_do_root_shell_action == '1' && act.cmd) {
		if (cfg.advanced_enabled()) {
			let r = plat.run_vroot_shell(act.cmd, 60000);
			cfg.append_log('task', `root_shell(${task.id}): rc=${r.rc}`);
		}
	}

	if (act.kano_do_user_shell_action == '1' && act.cmd) {
		let r = plat.run_vroot_shell(act.cmd, 60000);
		cfg.append_log('task', `user_shell(${task.id}): rc=${r.rc}`);
	}

	if (act.kano_do_at_cmd_action == '1' && act.cmd) {
		let r = plat.send_at(act.cmd, slot, 10);
		cfg.append_log('task', `at(${task.id}): ok=${r.ok}`);
	}

	if (act.kano_do_cells_lock_action == '1') {
		let sub = lc(act.cmd || '');
		if (sub == 'unlock_all') {
			let r = plat.run_lock_tool(['start', 'cell', 'off'], slot);
			if (!r.ok) r = plat.run_lock_tool(['apply', 'cell', 'off'], slot);
			cfg.append_log('task', `cell_unlock(${task.id}): ok=${r.ok}`);
		} else if (sub == 'lock') {
			let rat = cell.normalize_rat(act.rat);
			if (rat && act.freq != null && act.pci != null) {
				let val = `${lc(rat)}:${int(act.freq)},${int(act.pci)}`;
				let r = plat.run_lock_tool(['start', 'cell', val], slot);
				if (!r.ok) r = plat.run_lock_tool(['apply', 'cell', val], slot);
				cfg.append_log('task', `cell_lock(${task.id}): ${val} ok=${r.ok}`);
			}
		}
	}

	if (act.kano_do_bands_lock_action == '1') {
		let sub = lc(act.cmd || '');
		if (sub == 'unlock_all') {
			let r1 = plat.run_lock_tool(['apply', 'lte', ''], slot);
			let r2 = plat.run_lock_tool(['apply', 'nr', ''], slot);
			cfg.append_log('task', `band_unlock(${task.id}): lte=${r1.ok} nr=${r2.ok}`);
		} else if (sub == 'lock') {
			let rat = cell.normalize_rat(act.rat);
			let bands = [];
			for (let b in split('' + (act.bands || ''), ','))
				if (match(trim(b), /^[0-9]+$/)) push(bands, int(trim(b)));
			if (rat && length(bands) > 0) {
				let kind = (rat == 'LTE') ? 'lte' : 'nr';
				let val = join(',', bands);
				let r = plat.run_lock_tool(['start', kind, val], slot);
				if (!r.ok) r = plat.run_lock_tool(['apply', kind, val], slot);
				cfg.append_log('task', `band_lock(${task.id}): ${kind}=${val} ok=${r.ok}`);
			}
		}
	}

	// Unified OpenWrt-native scheduled actions (no legacy ZTE goformId)
	if (act.kano_do_sim_switch_action == '1') {
		let tgt = trim('' + (act.target ?? ''));
		if (tgt != '') {
			let r = plat.start_sim_switch(tgt);
			cfg.append_log('task', `switch_sim(${task.id}): target=${tgt} ok=${r.ok} ${r.error || ''}`);
		}
	}

	if (act.kano_do_net_mode_action == '1') {
		let mode = lc(trim('' + (act.mode || 'auto')));
		if (!(mode in ['auto', '4g', 'sa', 'nsa'])) mode = 'auto';
		let r = plat.run_lock_tool(['start', 'mode', mode], slot);
		if (!r.ok) r = plat.run_lock_tool(['apply', 'mode', mode], slot);
		cfg.append_log('task', `net_mode(${task.id}): ${mode} slot=${slot} ok=${r.ok}`);
	}

	if (act.kano_do_wifi_action == '1') {
		let on = ('' + (act.enabled ?? '1') != '0');
		system(`/usr/libexec/unisoc-modem/hotspot ${on ? 'on' : 'off'} >/dev/null 2>&1`);
		cfg.append_log('task', `wifi(${task.id}): ${on ? 'on' : 'off'}`);
	}

	if (act.kano_do_send_sms_action == '1' && act.number && act.body) {
		try {
			let r = sms.send_sms('' + act.number, '' + act.body, slot);
			cfg.append_log('task', `send_sms(${task.id}): to=${act.number} ok=${!!(r && r.ok)}`);
		} catch (e) {
			cfg.append_log('task', `send_sms(${task.id}) failed: ${e}`);
		}
	}
};

export function handle(ctx) {
	let p = ctx.path;
	let m = ctx.method;

	if (p == '/api/add_task' && m == 'POST') {
		let b = ctx.read_json();
		if (!b) return ctx.error('JSON 解析失败', 400);
		let id = trim('' + (b.id || ''));
		let t = normalize_time(b.time || '');
		let repeat = exists(b, 'repeatDaily') ? !!b.repeatDaily : true;
		let act = b.action;
		if (id == '' || t == '' || type(act) != 'object')
			return ctx.error('添加任务失败: 参数不完整', 400);

		let action_map = {};
		for (let k, v in act)
			action_map[k] = '' + (v ?? '');

		let list = filter(load_tasks(), x => x.id != id);
		push(list, {
			key: time() * 1000,
			id,
			time: t,
			repeatDaily: repeat,
			actionMap: action_map,
			lastRunTimestamp: null,
			hasTriggered: false
		});
		save_tasks(list);
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/remove_task' && m == 'POST') {
		let b = ctx.read_json();
		let id = trim('' + (b?.id || ''));
		if (id == '') return ctx.error('删除任务失败: 参数id不能为空', 400);
		let list = filter(load_tasks(), x => x.id != id);
		save_tasks(list);
		return ctx.json({ result: 'removed' });
	}

	if (p == '/api/clear_task' && m == 'POST') {
		save_tasks([]);
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/list_tasks' && m == 'GET') {
		let list = sort(load_tasks(), (a, b) => (a.key || 0) - (b.key || 0));
		return ctx.json({ tasks: list });
	}

	if (p == '/api/get_task' && m == 'GET') {
		let id = trim('' + (ctx.query.id || ''));
		if (id == '') return ctx.error('缺少任务ID', 400);
		for (let t in load_tasks()) {
			if (t.id == id) return ctx.json(t);
		}
		return ctx.error('任务不存在', 404);
	}

	return false;
};
