// Advanced tools module: root_shell, user_shell, one_click_shell, ttyd probe, RNDIS switch.
// All plugin shell commands execute strictly inside the ufi-vroot virtual environment.
'use strict';

import * as fs from 'fs';
import * as sock from 'socket';
import { cursor } from 'uci';
import * as cfg from 'ufi_tools.config';
import * as plat from 'ufi_tools.platform';

function probe_local_http(port_num) {
	let s = sock.connect({ address: '127.0.0.1', port: port_num }, null, null, 2000);
	if (!s) return '503';
	let code = '200';
	try {
		s.send(`HEAD / HTTP/1.0\r\nHost: 127.0.0.1:${port_num}\r\nConnection: close\r\n\r\n`);
		let ready = sock.poll(2000, [s, sock.POLLIN]);
		if (ready && length(ready) > 0) {
			let data = s.recv(512) || '';
			let m = match(data, /^HTTP\/[0-9.]+[[:space:]]+([0-9]{3})/);
			if (m) code = m[1];
		}
	} catch (e) {}
	s.close();
	return code;
}

export function handle(ctx) {
	let p = ctx.path;
	let m = ctx.method;

	if (p == '/api/hasTTYD' && m == 'GET') {
		let port = ctx.query.port;
		if (!port || !match(port, /^[0-9]+$/))
			return ctx.error('query 缺少 port 参数', 400);
		let pnum = int(port);
		if (pnum < 1 || pnum > 65535)
			return ctx.error('port 参数非法', 400);
		let host = plat.get_gateway_ip();
		let code = probe_local_http(pnum);
		return ctx.json({ code, ip: `${host}:${port}` });
	}

	if (p == '/api/user_shell' && m == 'POST') {
		let b = ctx.read_json();
		if (!b) return ctx.error('解析请求的json出错', 400);
		let cmd = trim('' + (b.command || ''));
		if (cmd == '') return ctx.error('命令不能为空', 400);
		cfg.append_log('user_shell', cmd);
		let res = plat.run_vroot_shell(cmd, 300000);
		if (!res.done)
			return ctx.error('shell执行出错: ' + res.content, 500);
		return ctx.json({ result: { done: true, content: res.content } });
	}

	if (p == '/api/root_shell' && m == 'POST') {
		if (!cfg.advanced_enabled())
			return ctx.error('shell执行出错: 高级功能未开启 (请在 UCI ufi_tools.main.advanced_enabled 开启)', 500);
		let b = ctx.read_json();
		if (!b) return ctx.error('解析请求的json出错', 400);
		let cmd = trim('' + (b.command || ''));
		if (cmd == '') return ctx.error('命令不能为空', 400);
		let timeout = int(b.timeout || 100000);
		if (timeout <= 0 || timeout > 100000) timeout = 100000;
		cfg.append_log('root_shell', cmd);
		let res = plat.run_vroot_shell(cmd, timeout);
		if (!res.done) {
			// Treat empty-output exit code 1 (e.g. `ps -ef | grep foo | grep -v grep`
			// matching 0 processes) as an empty result matching original RootShell.kt,
			// while still returning HTTP 500 error for real failures (rc 126/127/124
			// or non-empty error messages like `not found` / `Permission denied`).
			if (res.rc == 1 && res.content == '')
				return ctx.json({ result: '' });
			return ctx.error(res.content != '' ? res.content : `命令执行失败 (rc=${res.rc})`, 500);
		}
		return ctx.json({ result: res.content });
	}

	if (p == '/api/one_click_shell' && m == 'GET') {
		if (!cfg.advanced_enabled())
			return ctx.error('one_click_shell执行错误：高级功能未开启', 500);
		let script = cfg.vroot_dir() + '/sdcard/one_click_shell.sh';
		if (!fs.stat(script))
			return ctx.error('one_click_shell执行错误：/sdcard/one_click_shell.sh 不存在', 500);
		let res = plat.run_vroot_shell('sh /sdcard/one_click_shell.sh', 100000);
		if (!res.done)
			return ctx.json({ error: 'one_click_shell执行错误：' + res.content });
		return ctx.json({ result: '执行成功', output: res.content });
	}

	if (p == '/api/getOnlyRndisSwitch' && m == 'GET') {
		let st = cfg.load_state();
		try {
			let c = cursor();
			let nm = c.get('unisoc_modem', 'usb', 'net_mode');
			if (nm == 'rndis') return ctx.json({ enabled: '1' });
		} catch (e) {}
		return ctx.json({ enabled: st.is_only_rndis ? '1' : '0' });
	}

	if (p == '/api/setOnlyRndisSwitch' && m == 'POST') {
		let en = ctx.param_str('enabled', '1') == '1';
		cfg.update_state({ is_only_rndis: en });
		try {
			let c = cursor();
			if (c.get('unisoc_modem', 'usb')) {
				c.set('unisoc_modem', 'usb', 'net_mode', en ? 'rndis' : 'ncm');
				c.commit('unisoc_modem');
			}
		} catch (e) {}
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/disable_fota' && m == 'GET') {
		if (fs.access('/usr/libexec/unisoc-modem/disable-stock-upgrade', 'x')) {
			system('/usr/libexec/unisoc-modem/disable-stock-upgrade >/dev/null 2>&1');
		}
		return ctx.json({ result: '执行成功,OpenWrt 已屏蔽原厂 FOTA！' });
	}

	if (p == '/api/vroot/status' && m == 'GET') {
		let vbin = getenv('UFI_VROOT_BIN') || '/usr/bin/ufi-vroot';
		let pf = fs.popen(`${plat.shell_quote(vbin)} status --root ${plat.shell_quote(cfg.vroot_dir())} --ns ${plat.shell_quote(cfg.vroot_ns())} 2>/dev/null`, 'r');
		let out = pf ? trim(pf.read('all') || '') : '';
		if (pf) pf.close();
		let parsed = null;
		try { parsed = json(out); } catch (e) {}
		return ctx.json({
			result: 'success',
			vroot: parsed || { active: false, vroot: cfg.vroot_dir(), ns_path: cfg.vroot_ns() },
			firmware_family: plat.detect_firmware_family(),
			board: plat.detect_board(),
			model: plat.detect_model()
		});
	}

	return false;
};
