// Plugins module: custom_head (up to 5MB JS/HTML plugin scripts) & Alist plugins_store.
'use strict';

import * as fs from 'fs';
import * as cfg from 'ufi_tools.config';
import * as plat from 'ufi_tools.platform';

const MAX_PLUGIN_BYTES = 5 * 1024 * 1024;

function plugin_file() {
	return cfg.data_dir() + '/custom_head.html';
}

export function handle(ctx) {
	let p = ctx.path;
	let m = ctx.method;

	if (p == '/api/get_custom_head' && m == 'GET') {
		let txt = fs.readfile(plugin_file()) || '';
		return ctx.json({ text: txt });
	}

	if (p == '/api/set_custom_head' && m == 'POST') {
		let raw = ctx.read_body(MAX_PLUGIN_BYTES + 65536);
		if (length(raw) > MAX_PLUGIN_BYTES) {
			return ctx.error(`插件总容量超出限制: ${int(length(raw) / 1024)}KB/${int(MAX_PLUGIN_BYTES / 1024)}KB`, 500);
		}
		let b;
		try { b = json(raw); } catch (e) { return ctx.error('JSON 解析失败', 400); }
		let txt = trim('' + (b?.text || ''));
		if (!cfg.atomic_write(plugin_file(), txt, 0o600))
			return ctx.error('保存插件失败', 500);
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/plugins_store' && m == 'GET') {
		let st = cfg.load_state();
		let base = rtrim(st.res_server || 'https://pan.kanokano.cn', '/');
		let download_url = `${base}/d/UFI-TOOLS-UPDATE/plugins/ufi-tools-plugins`;
		let list_url = `${base}/api/fs/list`;
		let req_body = sprintf('%J', {
			path: '/UFI-TOOLS-UPDATE/plugins/ufi-tools-plugins',
			password: '',
			page: 1,
			per_page: 0,
			refresh: false
		});
		let cmd;
		if (fs.access('/usr/bin/curl', 'x') || fs.access('/bin/curl', 'x')) {
			cmd = `curl -fsSL --connect-timeout 10 --max-time 20 -H 'Content-Type: application/json' -d ${plat.shell_quote(req_body)} ${plat.shell_quote(list_url)} 2>&1`;
		} else if (fs.access('/bin/uclient-fetch', 'x') || fs.access('/usr/bin/uclient-fetch', 'x')) {
			cmd = `uclient-fetch -q -T 20 --header='Content-Type: application/json' --post-data=${plat.shell_quote(req_body)} -O - ${plat.shell_quote(list_url)} 2>&1`;
		} else {
			return ctx.error('请求插件商店出错: 缺少 curl 或 uclient-fetch', 500);
		}
		let pf = fs.popen(cmd, 'r');
		let out = pf ? (pf.read('all') || '') : '';
		let rc = pf ? pf.close() : 1;
		if (rc != 0 || trim(out) == '')
			return ctx.error('请求插件商店出错: ' + trim(out), 500);
		let parsed;
		try { parsed = json(out); } catch (e) { return ctx.error('插件商店返回非 JSON', 500); }
		return ctx.json({ download_url, res: parsed });
	}

	return false;
};
