// Shared HTTP API router used by both uhttpd-mod-ucode (api.uc) and uhttpd CGI (cgi-bin/ufi-api).
'use strict';

import * as http from 'ufi_tools.http';
import * as auth from 'ufi_tools.auth';
import * as device from 'ufi_tools.device';
import * as cellular from 'ufi_tools.cellular';
import * as hotspot from 'ufi_tools.hotspot';
import * as apn from 'ufi_tools.apn';
import * as sms from 'ufi_tools.sms';
import * as advanced from 'ufi_tools.advanced';
import * as plugins from 'ufi_tools.plugins';
import * as theme from 'ufi_tools.theme';
import * as tasks from 'ufi_tools.tasks';
import * as proxy from 'ufi_tools.proxy';
import * as misc from 'ufi_tools.misc';

const MODULES = [
	device,
	cellular,
	hotspot,
	apn,
	sms,
	advanced,
	plugins,
	theme,
	tasks,
	proxy,
	misc
];

export function dispatch(env, recv_fn, send_fn) {
	let ctx = http.create_context(env, recv_fn, send_fn);

	if (ctx.method == 'OPTIONS') {
		ctx.send_headers(200, 'text/plain', {
			'Access-Control-Allow-Origin': '*',
			'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
			'Access-Control-Allow-Headers': 'Content-Type, Authorization, kano-t, kano-sign, Kano-Cookie, kano-Authorization, X-Requested-With'
		});
		return;
	}

	if (!auth.check_auth(ctx)) {
		ctx.text('', 401);
		return;
	}

	try {
		for (let mod in MODULES) {
			let handled = mod.handle(ctx);
			if (handled !== false)
				return;
		}
		ctx.error('Not Found: ' + ctx.path, 404);
	} catch (e) {
		ctx.error('服务器内部错误: ' + e, 500);
	}
};
