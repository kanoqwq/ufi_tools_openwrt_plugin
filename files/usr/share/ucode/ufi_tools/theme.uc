// Theme configuration & uploaded static assets module.
'use strict';

import * as fs from 'fs';
import * as digest from 'ufi_tools.hash';
import * as cfg from 'ufi_tools.config';

const DEFAULT_THEME = {
	backgroundEnabled: 'false',
	backgroundUrl: '',
	textColor: 'rgba(255, 255, 255, 1)',
	textColorPer: '100',
	themeColor: '201',
	colorPer: '67',
	saturationPer: '100',
	brightPer: '21',
	opacityPer: '21',
	blurSwitch: 'true',
	overlaySwitch: 'true'
};

function theme_file() {
	return cfg.data_dir() + '/theme.json';
}

function safe_upload_path(rel) {
	let r = trim(rel || '');
	if (r == '' || substr(r, 0, 1) == '/' || index(r, '\0') >= 0 || index(r, '..') >= 0 || index(r, '\\') >= 0)
		return null;
	let base = fs.realpath(cfg.uploads_dir());
	if (!base) return null;
	let target = base + '/' + r;
	let real_t = fs.realpath(target);
	if (real_t) {
		if (real_t != base && substr(real_t, 0, length(base) + 1) != (base + '/'))
			return null;
		return real_t;
	}
	return target;
}

function random_uuid() {
	let raw = fs.readfile('/proc/sys/kernel/random/uuid');
	if (raw && trim(raw) != '') return trim(raw);
	let h = digest.sha256(`${time()}-${clock(true)[1]}-upload`);
	return `${substr(h, 0, 8)}-${substr(h, 8, 4)}-4${substr(h, 13, 3)}-a${substr(h, 17, 3)}-${substr(h, 20, 12)}`;
}

export function handle(ctx) {
	let p = ctx.path;
	let m = ctx.method;

	if (substr(p, 0, 13) == '/api/uploads/' && m == 'GET') {
		cfg.ensure_dirs();
		let rel = substr(p, 13);
		let full = safe_upload_path(rel);
		if (!full) return ctx.text('403 Forbidden', 403);
		return ctx.send_file(full, { 'Cache-Control': 'public, max-age=86400' });
	}

	if (p == '/api/upload_img' && m == 'POST') {
		cfg.ensure_dirs();
		let saved_name = null;
		let out_fd = null;
		try {
			ctx.receive_multipart(function(field, chunk, eof) {
				if (!out_fd && field.filename) {
					let orig = '' + field.filename;
					let dot = rindex(orig, '.');
					let ext = (dot >= 0) ? lc(substr(orig, dot + 1)) : 'bin';
					if (!match(ext, /^[a-z0-9]{1,10}$/)) ext = 'bin';
					saved_name = `${random_uuid()}.${ext}`;
					out_fd = fs.open(cfg.uploads_dir() + '/' + saved_name, 'w');
					if (!out_fd) die('无法创建上传文件');
				}
				if (out_fd && chunk != null && chunk != '')
					out_fd.write(chunk);
				if (eof && out_fd) {
					out_fd.close();
					out_fd = null;
				}
			});
		} catch (e) {
			if (out_fd) out_fd.close();
			if (saved_name) fs.unlink(cfg.uploads_dir() + '/' + saved_name);
			return ctx.error('上传文件出错: ' + e, 500);
		}
		if (!saved_name) return ctx.error('文件上传失败', 500);
		return ctx.json({ url: '/uploads/' + saved_name });
	}

	if (p == '/api/delete_img' && m == 'POST') {
		let b = ctx.read_json();
		let fname = trim('' + (b?.file_name || ''));
		let full = safe_upload_path(fname);
		if (!full) return ctx.error('非法文件名', 403);
		let st = fs.stat(full);
		if (st && st.type == 'file')
			fs.unlink(full);
		return ctx.json({ result: 'success' });
	}

	if (p == '/api/delete_all_uploads_data' && m == 'POST') {
		cfg.ensure_dirs();
		let dir = cfg.uploads_dir();
		let deleted = {};
		for (let name in fs.lsdir(dir) || []) {
			let full = dir + '/' + name;
			let st = fs.stat(full);
			if (st && st.type == 'file')
				deleted[name] = fs.unlink(full) == true;
		}
		return ctx.json({ result: 'success', deleted_list: deleted });
	}

	if (p == '/api/get_theme' && m == 'GET') {
		let saved = cfg.read_json(theme_file(), {});
		let out = {};
		for (let k, def in DEFAULT_THEME)
			out[k] = (saved && exists(saved, k) && saved[k] != null) ? trim('' + saved[k]) : def;
		return ctx.json(out);
	}

	if (p == '/api/set_theme' && m == 'POST') {
		let b = ctx.read_json();
		if (!b) return ctx.error('JSON 解析失败', 400);
		let out = {};
		for (let k, def in DEFAULT_THEME)
			out[k] = (exists(b, k) && b[k] != null) ? trim('' + b[k]) : def;
		cfg.write_json(theme_file(), out, 0o644);
		return ctx.json({ result: 'success' });
	}

	return false;
};
