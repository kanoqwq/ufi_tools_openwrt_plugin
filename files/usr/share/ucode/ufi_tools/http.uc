// HTTP request/response abstraction for uhttpd-mod-ucode and unit tests.
'use strict';

import * as fs from 'fs';
import { urldecode, DECODE_IF_NEEDED, DECODE_PLUS, multipart_parser, header_attribute } from 'lucihttp';

const STATUS_TEXT = {
	'200': 'OK',
	'201': 'Created',
	'204': 'No Content',
	'302': 'Found',
	'400': 'Bad Request',
	'401': 'Unauthorized',
	'403': 'Forbidden',
	'404': 'Not Found',
	'405': 'Method Not Allowed',
	'413': 'Payload Too Large',
	'429': 'Too Many Requests',
	'500': 'Internal Server Error',
	'502': 'Bad Gateway',
	'503': 'Service Unavailable'
};

const MIME_MAP = {
	html: 'text/html; charset=utf-8',
	htm: 'text/html; charset=utf-8',
	css: 'text/css; charset=utf-8',
	js: 'application/javascript; charset=utf-8',
	json: 'application/json; charset=utf-8',
	txt: 'text/plain; charset=utf-8',
	svg: 'image/svg+xml',
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	gif: 'image/gif',
	webp: 'image/webp',
	ico: 'image/x-icon',
	woff: 'font/woff',
	woff2: 'font/woff2',
	mp3: 'audio/mpeg',
	wav: 'audio/wav',
	ogg: 'audio/ogg',
	mp4: 'video/mp4',
	webm: 'video/webm',
	pdf: 'application/pdf'
};

export function mime_for_path(path) {
	let m = match(lc(path || ''), /\.([a-z0-9]+)$/);
	return (m && MIME_MAP[m[1]]) ? MIME_MAP[m[1]] : 'application/octet-stream';
};

export function decode_component(s) {
	if (s == null) return '';
	return urldecode('' + s, DECODE_IF_NEEDED | DECODE_PLUS) ?? ('' + s);
};

export function parse_query(qs) {
	let out = {};
	if (!qs || qs == '') return out;
	for (let pair in split(qs, '&')) {
		if (pair == '') continue;
		let eq = index(pair, '=');
		let k, v;
		if (eq >= 0) {
			k = decode_component(substr(pair, 0, eq));
			v = decode_component(substr(pair, eq + 1));
		} else {
			k = decode_component(pair);
			v = '';
		}
		out[k] = v;
	}
	return out;
};

export function normalize_leading_slashes(raw) {
	let p = '' + (raw || '/');
	let q = index(p, '?');
	if (q >= 0) p = substr(p, 0, q);
	p = replace(p, /^\/+/, '/');
	if (substr(p, 0, 1) != '/') p = '/' + p;
	return p;
};

export function normalize_path(raw) {
	let p = normalize_leading_slashes(raw);
	let parts = split(p, '/');
	let stack = [];
	for (let seg in parts) {
		if (seg == '' || seg == '.') continue;
		if (seg == '..') {
			if (length(stack) > 0) pop(stack);
		} else {
			push(stack, seg);
		}
	}
	return '/' + join('/', stack);
};

export function create_context(env, recv_fn, send_fn) {
	let raw_uri = env.REQUEST_URI || env.PATH_INFO || '/';
	let qpos = index(raw_uri, '?');
	let raw_path = qpos >= 0 ? substr(raw_uri, 0, qpos) : raw_uri;
	let qs = (env.QUERY_STRING != null && env.QUERY_STRING != '')
		? env.QUERY_STRING
		: (qpos >= 0 ? substr(raw_uri, qpos + 1) : '');

	let headers_in = {};
	if (type(env.headers) == 'object') {
		for (let k, v in env.headers)
			headers_in[lc(k)] = '' + v;
	}
	for (let k, v in env) {
		if (substr(k, 0, 5) == 'HTTP_') {
			let hk = lc(replace(substr(k, 5), /_/g, '-'));
			if (!exists(headers_in, hk))
				headers_in[hk] = '' + v;
		}
	}
	if (env.CONTENT_TYPE && !exists(headers_in, 'content-type'))
		headers_in['content-type'] = '' + env.CONTENT_TYPE;
	if (env.CONTENT_LENGTH && !exists(headers_in, 'content-length'))
		headers_in['content-length'] = '' + env.CONTENT_LENGTH;

	let body_loaded = false;
	let body_cache = '';
	let json_loaded = false;
	let json_cache = null;
	let headers_sent = false;
	let resp_headers = {
		'Access-Control-Allow-Origin': '*'
	};

	const ctx = {
		env,
		method: uc(env.REQUEST_METHOD || 'GET'),
		raw_uri,
		raw_path: normalize_leading_slashes(raw_path),
		path: normalize_path(raw_path),
		query_string: qs,
		query: parse_query(qs),
		headers: headers_in,
		remote_addr: env.REMOTE_ADDR || '',

		header: function(name) {
			return this.headers[lc(name)];
		},

		set_header: function(name, value) {
			if (value == null)
				delete resp_headers[name];
			else
				resp_headers[name] = '' + value;
		},

		read_body: function(max_bytes) {
			if (body_loaded) return body_cache;
			body_loaded = true;
			let limit = max_bytes ?? (6 * 1024 * 1024);
			let cl = int(this.header('content-length') || 0);
			if (cl > limit)
				die(`Payload too large (${cl} > ${limit})`);
			if (!recv_fn) return '';
			let chunks = [];
			let total = 0;
			while (true) {
				let chunk = recv_fn(65536);
				if (chunk == null || chunk == '') break;
				total += length(chunk);
				if (total > limit)
					die(`Payload too large (>${limit})`);
				push(chunks, chunk);
				if (cl > 0 && total >= cl) break;
			}
			body_cache = join('', chunks);
			return body_cache;
		},

		read_json: function(max_bytes) {
			if (json_loaded) return json_cache;
			json_loaded = true;
			let txt = trim(this.read_body(max_bytes));
			if (txt == '') {
				json_cache = {};
				return json_cache;
			}
			try {
				let parsed = json(txt);
				json_cache = (type(parsed) == 'object') ? parsed : {};
			} catch (e) {
				json_cache = null;
			}
			return json_cache;
		},

		param_str: function(key, def) {
			if (exists(this.query, key) && this.query[key] != '')
				return '' + this.query[key];
			let b = this.read_json();
			if (b && exists(b, key) && b[key] != null)
				return '' + b[key];
			return def;
		},

		param_int: function(key, def) {
			let v = this.param_str(key, null);
			if (v == null || !match(trim(v), /^-?[0-9]+$/))
				return def;
			return int(trim(v));
		},

		send_headers: function(status, content_type, extra_headers) {
			if (headers_sent) return;
			headers_sent = true;
			let code = status ?? 200;
			let phrase = STATUS_TEXT['' + code] || 'OK';
			let lines = [`Status: ${code} ${phrase}`];
			let merged = { ...resp_headers };
			if (content_type)
				merged['Content-Type'] = content_type;
			if (extra_headers) {
				for (let k, v in extra_headers) {
					if (type(v) == 'array') {
						for (let item in v)
							push(lines, `${k}: ${item}`);
						delete merged[k];
					} else if (v != null) {
						merged[k] = '' + v;
					}
				}
			}
			for (let k, v in merged)
				push(lines, `${k}: ${v}`);
			send_fn(join('\r\n', lines) + '\r\n\r\n');
		},

		send_raw: function(data) {
			if (data != null && data != '')
				send_fn(data);
		},

		text: function(body, status, content_type, extra) {
			let payload = '' + (body ?? '');
			let hdrs = { ...(extra || {}) };
			if (!exists(hdrs, 'Content-Length'))
				hdrs['Content-Length'] = '' + length(payload);
			this.send_headers(status ?? 200, content_type || 'text/plain; charset=utf-8', hdrs);
			this.send_raw(payload);
		},

		json: function(obj, status, extra) {
			let payload = sprintf('%J', obj);
			let hdrs = { ...(extra || {}) };
			if (!exists(hdrs, 'Content-Length'))
				hdrs['Content-Length'] = '' + length(payload);
			this.send_headers(status ?? 200, 'application/json; charset=utf-8', hdrs);
			this.send_raw(payload);
		},

		error: function(msg, status) {
			this.json({ error: '' + (msg || 'Internal error') }, status ?? 500);
		},

		send_file: function(filepath, extra) {
			let st = fs.stat(filepath);
			if (!st || st.type != 'file') {
				this.text('404 Not Found', 404);
				return;
			}
			let fd = fs.open(filepath, 'r');
			if (!fd) {
				this.text('403 Forbidden', 403);
				return;
			}
			let hdrs = { ...(extra || {}), 'Content-Length': '' + st.size };
			this.send_headers(200, mime_for_path(filepath), hdrs);
			while (true) {
				let chunk = fd.read(65536);
				if (chunk == null || chunk == '') break;
				send_fn(chunk);
			}
			fd.close();
		},

		receive_multipart: function(on_file, max_bytes) {
			let ctype = this.header('content-type') || '';
			let limit = max_bytes ?? (64 * 1024 * 1024);
			let cl = int(this.header('content-length') || 0);
			if (cl > limit)
				die('Upload exceeds size limit');
			let field = null;
			let hname = null;
			let err = null;
			let parser;
			parser = multipart_parser(ctype, function(what, buf, len) {
				if (what == parser.PART_INIT) {
					field = { headers: {} };
				} else if (what == parser.HEADER_NAME) {
					hname = lc(buf);
				} else if (what == parser.HEADER_VALUE && hname && field) {
					if (hname == 'content-disposition' && header_attribute(buf, null) == 'form-data') {
						field.name = header_attribute(buf, 'name');
						field.filename = header_attribute(buf, 'filename');
					}
					field.headers[hname] = buf;
				} else if (what == parser.PART_BEGIN) {
					return field && !field.filename;
				} else if (what == parser.PART_DATA && field && len > 0) {
					if (field.filename)
						on_file(field, buf, false);
				} else if (what == parser.PART_END && field) {
					if (field.filename)
						on_file(field, '', true);
					field = null;
				} else if (what == parser.ERROR) {
					err = buf;
				}
				return true;
			}, 1024 * 1024);

			if (!parser)
				die('Invalid multipart/form-data Content-Type');

			let total = 0;
			while (true) {
				let chunk = recv_fn ? recv_fn(65536) : null;
				if (chunk == null || chunk == '') {
					parser.parse(null);
					break;
				}
				total += length(chunk);
				if (total > limit)
					die('Upload exceeds size limit');
				if (!parser.parse(chunk))
					die(err || 'Multipart parse error');
				if (cl > 0 && total >= cl) {
					parser.parse(null);
					break;
				}
			}
			if (err) die(err);
		}
	};

	return ctx;
};
