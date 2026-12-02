// Speedtest, OTA info, ADB settings, and SSE log stream endpoints.
'use strict';

import * as fs from 'fs';
import * as cfg from 'ufi_tools.config';
import * as plat from 'ufi_tools.platform';

function acquire_speedtest_slot() {
	cfg.ensure_dirs();
	let base = cfg.run_dir();
	for (let i = 1; i <= 3; i++) {
		let lock = `${base}/speedtest.${i}.lock`;
		if (fs.mkdir(lock, 0o700)) {
			fs.writefile(lock + '/pid', '' + fs.readlink('/proc/self'));
			return lock;
		}
		// Clean stale lock if owner PID is gone
		let pid = trim(fs.readfile(lock + '/pid') || '');
		if (match(pid, /^[0-9]+$/) && !fs.stat('/proc/' + pid)) {
			fs.unlink(lock + '/pid');
			fs.rmdir(lock);
			if (fs.mkdir(lock, 0o700)) {
				fs.writefile(lock + '/pid', '' + fs.readlink('/proc/self'));
				return lock;
			}
		}
	}
	return null;
}

function release_speedtest_slot(lock) {
	if (!lock) return;
	fs.unlink(lock + '/pid');
	fs.rmdir(lock);
}

export function handle(ctx) {
	let p = ctx.path;
	let m = ctx.method;

	if (p == '/api/speedtest' && m == 'GET') {
		let lock = acquire_speedtest_slot();
		if (!lock) return ctx.text('测速请求过多，请稍后再试', 429);
		let err = null;
		try {
			let ck = int(ctx.query.ckSize || 4);
			if (ck < 1) ck = 1;
			if (ck > 1024) ck = 1024;
			let chunk_bytes = 8 * 1024 * 1024;
			let total_len = ck * chunk_bytes;
			let hdrs = {
				'Content-Length': '' + total_len,
				'Content-Disposition': 'attachment; filename=random.dat',
				'Cache-Control': 'no-store',
				'Pragma': 'no-cache'
			};
			if (exists(ctx.query, 'cors')) {
				hdrs['Access-Control-Allow-Origin'] = '*';
				hdrs['Access-Control-Allow-Methods'] = 'GET, POST';
			}
			ctx.send_headers(200, 'application/octet-stream', hdrs);
			// Pre-read one 64KB random block and repeat to stream at full wire speed with minimal CPU/RAM
			let rfd = fs.open('/dev/urandom', 'r');
			let blk = rfd ? rfd.read(65536) : null;
			if (rfd) rfd.close();
			if (!blk || length(blk) < 65536) {
				let seed = 'UFI-TOOLS-SPEEDTEST-BLOCK-0123456789ABCDEF0123456789ABCDEF012345';
				while (length(seed) < 65536) seed += seed;
				blk = substr(seed, 0, 65536);
			}
			let blocks_total = ck * 128; // 128 * 64KB = 8MB
			for (let i = 0; i < blocks_total; i++)
				ctx.send_raw(blk);
		} catch (e) {
			err = e;
		}
		release_speedtest_slot(lock);
		if (err) die(err);
		return true;
	}

	if (p == '/api/adb_wifi_setting' && m == 'GET') {
		let st = cfg.load_state();
		return ctx.json({ enabled: st.adb_ip_enabled || 'false' });
	}

	if (p == '/api/adb_wifi_setting' && m == 'POST') {
		let b = ctx.read_json() || {};
		let en = !!b.enabled;
		cfg.update_state({
			adb_ip_enabled: en ? 'true' : 'false',
			admin_pwd: en ? ('' + (b.password || '')) : ''
		});
		return ctx.json({ result: 'success', enabled: en ? 'true' : 'false' });
	}

	if (p == '/api/update_admin_pwd' && m == 'POST') {
		let b = ctx.read_json() || {};
		cfg.update_state({ admin_pwd: '' + (b.password || '') });
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/adb_alive' && m == 'GET') {
		return ctx.json({ result: false });
	}

	if (p == '/api/log/stream' && m == 'GET') {
		ctx.send_headers(200, 'text/event-stream', {
			'Cache-Control': 'no-cache',
			'Connection': 'keep-alive'
		});
		ctx.send_raw(': log stream connected\n\n');
		let logf = cfg.run_dir() + '/ufi-tools.log';
		let content = fs.readfile(logf) || '';
		let lines = split(content, '\n');
		let start = length(lines) > 100 ? (length(lines) - 100) : 0;
		for (let i = start; i < length(lines); i++) {
			let ln = trim(lines[i]);
			if (ln != '') ctx.send_raw(`data: ${ln}\n\n`);
		}
		return true;
	}

	return false;
};
