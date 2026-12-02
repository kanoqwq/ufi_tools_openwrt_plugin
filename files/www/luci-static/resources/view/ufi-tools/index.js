'use strict';
'require view';
'require form';
'require uci';
'require rpc';
'require fs';
'require ui';

var VROOT_MGR = '/usr/libexec/ufi-tools/vroot-mgr';
var BACKUP_PATH = '/tmp/ufi-tools-backup.tar.gz';
var RESTORE_PATH = '/tmp/ufi-tools-restore.tar.gz';

var SCOPED_CSS = [
	'.ufi-luci-root { container-type: inline-size; min-width: 0; max-width: 100%; }',
	'.ufi-luci-root, .ufi-luci-root * { box-sizing: border-box; }',
	'.ufi-luci-root .cbi-value-field { min-width: 0; }',
	'.ufi-luci-root .ufi-status-pills { display: flex; flex-wrap: wrap; gap: 6px 8px; align-items: center; }',
	'.ufi-luci-root .ufi-pill { display: inline-flex; align-items: center; gap: 5px; padding: 3px 10px; border-radius: 999px; font-size: 12.5px; line-height: 1.45; border: 1px solid rgba(127,127,127,.28); background: rgba(127,127,127,.08); max-width: 100%; overflow-wrap: anywhere; }',
	'.ufi-luci-root .ufi-pill-ok { border-color: rgba(22,163,74,.45); background: rgba(22,163,74,.14); color: #15803d; font-weight: 600; }',
	'.ufi-luci-root .ufi-pill-err { border-color: rgba(220,38,38,.45); background: rgba(220,38,38,.14); color: #b91c1c; font-weight: 600; }',
	'.ufi-luci-root .ufi-pill-muted { color: #6b7280; }',
	'.ufi-luci-root .ufi-pill code { font-size: 12px; padding: 0 3px; background: transparent; word-break: break-all; }',
	'@media (prefers-color-scheme: dark) {',
	'  .ufi-luci-root .ufi-pill-ok { color: #4ade80; }',
	'  .ufi-luci-root .ufi-pill-err { color: #f87171; }',
	'  .ufi-luci-root .ufi-pill-muted { color: #9ca3af; }',
	'}',
	'.ufi-luci-root .ufi-btn-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; width: 100%; }',
	'.ufi-luci-root .ufi-btn-row .btn, .ufi-luci-root .ufi-btn-row a.btn { margin: 0 !important; min-height: 36px; display: inline-flex; align-items: center; justify-content: center; text-align: center; white-space: normal; line-height: 1.35; overflow-wrap: anywhere; }',
	'.ufi-luci-root .ufi-url-hint { font-size: 12px; opacity: .75; overflow-wrap: anywhere; word-break: break-all; margin-top: 6px; }',
	'.ufi-luci-root .ufi-pwd-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; width: 100%; }',
	'.ufi-luci-root .ufi-pwd-input { flex: 1 1 200px; min-width: 0; max-width: 280px; width: 100%; min-height: 36px; margin: 0 !important; }',
	'.ufi-luci-root .ufi-pwd-row .btn { margin: 0 !important; min-height: 36px; flex: 0 0 auto; }',
	'.ufi-luci-root .ufi-storage-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; width: 100%; }',
	'.ufi-luci-root .ufi-storage-card { padding: 10px 12px; border-radius: 8px; border: 1px solid rgba(127,127,127,.26); background: rgba(127,127,127,.06); min-width: 0; }',
	'.ufi-luci-root .ufi-storage-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 6px; }',
	'.ufi-luci-root .ufi-storage-title { font-weight: 600; font-size: 13px; }',
	'.ufi-luci-root .ufi-storage-path { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; opacity: .82; word-break: break-all; margin-bottom: 6px; }',
	'.ufi-luci-root .ufi-storage-meta { font-size: 12.5px; line-height: 1.55; overflow-wrap: anywhere; }',
	'.ufi-luci-root .ufi-warn-note { color: #d97706; font-size: 12.5px; line-height: 1.5; overflow-wrap: anywhere; }',
	'.ufi-luci-root .ufi-err-note { color: #dc2626; font-size: 12.5px; line-height: 1.5; width: 100%; overflow-wrap: anywhere; }',
	'.ufi-modal-body p, .ufi-modal-body li { overflow-wrap: anywhere; word-break: break-word; line-height: 1.55; }',
	'.ufi-modal-body ul { padding-left: 18px; margin: 8px 0; }',
	'.ufi-modal-pre { max-height: 200px; overflow: auto; font-size: 12px; line-height: 1.45; white-space: pre-wrap; word-break: break-all; padding: 8px 10px; border-radius: 6px; border: 1px solid rgba(127,127,127,.25); background: rgba(127,127,127,.08); }',
	'.ufi-modal-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 14px; }',
	'.ufi-modal-actions .btn { margin: 0 !important; min-height: 38px; }',
	'@container (max-width: 640px) {',
	'  .ufi-luci-root .ufi-storage-grid { grid-template-columns: minmax(0, 1fr); }',
	'  .ufi-luci-root .cbi-value { display: flex !important; flex-direction: column; align-items: stretch; gap: 6px; }',
	'  .ufi-luci-root .cbi-value-title { width: 100% !important; max-width: 100% !important; text-align: left !important; float: none !important; padding: 0 !important; margin: 0 !important; }',
	'  .ufi-luci-root .cbi-value-field { width: 100% !important; max-width: 100% !important; margin-left: 0 !important; padding: 0 !important; }',
	'  .ufi-luci-root .cbi-value-field input[type="text"], .ufi-luci-root .cbi-value-field input[type="password"], .ufi-luci-root .cbi-value-field select { width: 100% !important; max-width: 100% !important; min-height: 40px; font-size: 16px; }',
	'  .ufi-luci-root .ufi-pwd-input { max-width: none; flex: 1 1 100%; min-height: 40px; font-size: 16px; }',
	'  .ufi-luci-root .ufi-pwd-row .btn { width: 100%; min-height: 40px; }',
	'  .ufi-luci-root .ufi-btn-row .btn, .ufi-luci-root .ufi-btn-row a.btn { flex: 1 1 calc(50% - 4px); min-height: 40px; padding: 8px 10px; }',
	'  .ufi-luci-root .ufi-btn-row .ufi-btn-primary { flex: 1 1 100%; }',
	'}',
	'@container (max-width: 400px) {',
	'  .ufi-luci-root .ufi-btn-row .btn, .ufi-luci-root .ufi-btn-row a.btn { flex: 1 1 100%; }',
	'}',
	'@media (max-width: 640px) {',
	'  .ufi-luci-root .ufi-storage-grid { grid-template-columns: minmax(0, 1fr); }',
	'  .ufi-luci-root .ufi-pwd-input { max-width: none; flex: 1 1 100%; min-height: 40px; font-size: 16px; }',
	'  .ufi-luci-root .ufi-pwd-row .btn { width: 100%; min-height: 40px; }',
	'  .ufi-luci-root .ufi-btn-row .btn, .ufi-luci-root .ufi-btn-row a.btn { flex: 1 1 100%; min-height: 40px; }',
	'  .ufi-modal-actions { flex-direction: column-reverse; }',
	'  .ufi-modal-actions .btn { width: 100%; min-height: 42px; }',
	'}'
].join('\n');

var callStatus = rpc.declare({
	object: 'ufi.tools',
	method: 'status',
	expect: {}
});

var callSetToken = rpc.declare({
	object: 'ufi.tools',
	method: 'set_token',
	params: [ 'token' ],
	expect: {}
});

var callUfiRestart = rpc.declare({
	object: 'ufi.tools',
	method: 'restart',
	expect: {}
});

var callRcInit = rpc.declare({
	object: 'rc',
	method: 'init',
	params: [ 'name', 'action' ],
	expect: {}
});

var callServiceList = rpc.declare({
	object: 'service',
	method: 'list',
	params: [ 'name' ],
	expect: {}
});

function formatBytes(bytes) {
	var n = Number(bytes || 0);
	if (!isFinite(n) || n <= 0) return '0 B';
	var units = [ 'B', 'KB', 'MB', 'GB', 'TB' ];
	var i = 0;
	while (n >= 1024 && i < units.length - 1) {
		n = n / 1024;
		i++;
	}
	return (i === 0 ? String(Math.round(n)) : n.toFixed(i >= 2 ? 2 : 1)) + ' ' + units[i];
}

function formatErr(err) {
	var msg = (err && err.message) ? err.message : String(err || '未知错误');
	if (/access denied|permission|403/i.test(msg))
		return msg + '（升级后如出现权限不足，请退出并重新登录 LuCI 后重试）';
	return msg;
}

function execVrootMgr(args) {
	return fs.exec(VROOT_MGR, args).then(function(res) {
		var parsed = null;
		try {
			parsed = JSON.parse((res.stdout || '').trim());
		} catch (e) {}
		if (parsed && typeof parsed === 'object') {
			if (parsed.ok) return parsed;
			throw new Error(parsed.error || res.stderr || ('操作失败 (rc=' + res.code + ')'));
		}
		if (res.code !== 0)
			throw new Error((res.stderr || res.stdout || ('执行失败 (rc=' + res.code + ')')).trim());
		return { ok: true };
	});
}

function triggerDownload(path, filename) {
	var formEl = E('form', {
		'method': 'post',
		'action': L.env.cgi_base + '/cgi-download',
		'enctype': 'application/x-www-form-urlencoded',
		'style': 'display:none;'
	}, [
		E('input', { 'type': 'hidden', 'name': 'sessionid', 'value': rpc.getSessionID() }),
		E('input', { 'type': 'hidden', 'name': 'path', 'value': path }),
		E('input', { 'type': 'hidden', 'name': 'filename', 'value': filename }),
		E('input', { 'type': 'hidden', 'name': 'mimetype', 'value': 'application/gzip' })
	]);
	document.body.appendChild(formEl);
	formEl.submit();
	window.setTimeout(function() {
		if (formEl.parentNode) formEl.parentNode.removeChild(formEl);
	}, 1000);
}

// Pure-JS UTF-8 SHA-256 so LuCI can hash passwords over plain HTTP without crypto.subtle
function sha256Hex(str) {
	var utf8 = unescape(encodeURIComponent(str));
	var bytes = [];
	for (var i = 0; i < utf8.length; i++) bytes.push(utf8.charCodeAt(i));
	var bitLen = bytes.length * 8;
	bytes.push(0x80);
	while ((bytes.length % 64) !== 56) bytes.push(0);
	var hiLen = Math.floor(bitLen / 0x100000000);
	var loLen = bitLen >>> 0;
	bytes.push((hiLen >>> 24) & 255, (hiLen >>> 16) & 255, (hiLen >>> 8) & 255, hiLen & 255);
	bytes.push((loLen >>> 24) & 255, (loLen >>> 16) & 255, (loLen >>> 8) & 255, loLen & 255);

	var K = [
		0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
		0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
		0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
		0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
		0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
		0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
		0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
		0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
	];
	var H = [ 0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19 ];
	var W = new Array(64);
	var rrot = function(x, n) { return (x >>> n) | (x << (32 - n)); };

	for (var off = 0; off < bytes.length; off += 64) {
		for (var j = 0; j < 16; j++) {
			var idx = off + j * 4;
			W[j] = ((bytes[idx] << 24) | (bytes[idx + 1] << 16) | (bytes[idx + 2] << 8) | bytes[idx + 3]) >>> 0;
		}
		for (var j = 16; j < 64; j++) {
			var s0 = rrot(W[j - 15], 7) ^ rrot(W[j - 15], 18) ^ (W[j - 15] >>> 3);
			var s1 = rrot(W[j - 2], 17) ^ rrot(W[j - 2], 19) ^ (W[j - 2] >>> 10);
			W[j] = (W[j - 16] + s0 + W[j - 7] + s1) >>> 0;
		}
		var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
		for (var j = 0; j < 64; j++) {
			var S1 = rrot(e, 6) ^ rrot(e, 11) ^ rrot(e, 25);
			var ch = (e & f) ^ ((~e) & g);
			var t1 = (h + S1 + ch + K[j] + W[j]) >>> 0;
			var S0 = rrot(a, 2) ^ rrot(a, 13) ^ rrot(a, 22);
			var maj = (a & b) ^ (a & c) ^ (b & c);
			var t2 = (S0 + maj) >>> 0;
			h = g; g = f; f = e; e = (d + t1) >>> 0;
			d = c; c = b; b = a; a = (t1 + t2) >>> 0;
		}
		H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
		H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
	}
	var out = '';
	for (var k = 0; k < 8; k++) out += ('00000000' + H[k].toString(16)).slice(-8);
	return out;
}

function isWeakToken(tok) {
	return !tok || tok === 'admin' || tok.length < 8 || !/[a-zA-Z]/.test(tok) || !/[0-9]/.test(tok);
}

return view.extend({
	load: function() {
		return Promise.all([
			uci.load('ufi_tools'),
			callStatus().catch(function() { return {}; }),
			callServiceList('ufi-tools').catch(function() { return {}; }),
			execVrootMgr([ 'info' ]).catch(function(err) { return { _err: formatErr(err) }; })
		]);
	},

	handleBackup: function(scope, ev) {
		var btn = ev.currentTarget;
		var origText = btn.textContent;
		btn.disabled = true;
		btn.textContent = '正在打包备份…';
		var cmd = (scope === 'vroot') ? [ 'backup-vroot' ] : [ 'backup' ];

		execVrootMgr(cmd).then(function(res) {
			var fname = res.filename || 'ufi-tools-backup.tar.gz';
			ui.addNotification(null, E('p', '备份打包完成（' + formatBytes(res.size) + '），正在开始下载：' + fname), 'info');
			triggerDownload(res.path || BACKUP_PATH, fname);
		}).catch(function(err) {
			ui.addNotification(null, E('p', '打包备份失败: ' + formatErr(err)), 'danger');
		}).finally(function() {
			btn.disabled = false;
			btn.textContent = origText;
		});
	},

	handleRestoreUpload: function(ev) {
		var btn = ev.currentTarget;
		var origText = btn.textContent;

		ui.uploadFile(RESTORE_PATH, btn).then(function() {
			btn.disabled = true;
			btn.textContent = '正在校验备份包…';
			return execVrootMgr([ 'inspect', RESTORE_PATH ]);
		}).then(function(info) {
			var mf = info.manifest || {};
			var scopes = [];
			if (info.has_vroot) scopes.push('虚拟环境 (/data, /sdcard)');
			if (info.has_config) scopes.push('应用配置与上传文件 (/etc/ufi-tools)');
			if (info.has_uci) scopes.push('UCI 基础配置');

			var previewLines = (info.preview || []).join('\n');
			if (info.file_count > (info.preview || []).length)
				previewLines += '\n…（共 ' + info.file_count + ' 个条目）';

			ui.showModal('确认恢复备份', [
				E('div', { 'class': 'ufi-modal-body' }, [
					E('p', '备份包校验通过，确认恢复后将自动停止 UFI-TOOLS 服务、覆盖对应目录内容并重新启动服务：'),
					E('ul', {}, [
						E('li', {}, '备份时间：' + (mf.created_at || '未知')),
						E('li', {}, '备份内容：' + (scopes.join(' + ') || '未知')),
						E('li', {}, '压缩包大小：' + formatBytes(info.archive_size) + '（共 ' + info.file_count + ' 项）'),
						mf.model ? E('li', {}, '来源机型：' + mf.model + (mf.app_ver ? ' (' + mf.app_ver + ')' : '')) : ''
					]),
					E('pre', { 'class': 'ufi-modal-pre' }, previewLines),
					E('div', { 'class': 'ufi-modal-actions' }, [
						E('button', {
							'type': 'button',
							'class': 'btn',
							'click': function() {
								fs.remove(RESTORE_PATH).catch(function() {}).finally(function() {
									ui.hideModal();
								});
							}
						}, '取消'),
						E('button', {
							'type': 'button',
							'class': 'btn cbi-button-action important',
							'click': function(cev) {
								var cbtn = cev.currentTarget;
								cbtn.disabled = true;
								cbtn.textContent = '正在恢复…';
								execVrootMgr([ 'restore', RESTORE_PATH ]).then(function() {
									ui.hideModal();
									ui.addNotification(null, E('p', '备份已成功恢复并重启 UFI-TOOLS 服务，正在刷新页面…'), 'info');
									window.setTimeout(function() {
										window.location.reload();
									}, 1800);
								}).catch(function(err) {
									ui.hideModal();
									ui.addNotification(null, E('p', '恢复备份失败: ' + formatErr(err)), 'danger');
								});
							}
						}, '确认恢复')
					])
				])
			]);
		}).catch(function(err) {
			fs.remove(RESTORE_PATH).catch(function() {});
			if (err && /cancel/i.test(String(err.message || err))) return;
			ui.addNotification(null, E('p', '上传或校验备份失败: ' + formatErr(err)), 'danger');
		}).finally(function() {
			btn.disabled = false;
			btn.textContent = origText;
		});
	},

	handleCleanConfirm: function(mode, vInfo) {
		var isAll = (mode === 'all');
		var vdir = (vInfo && vInfo.vroot_dir) || uci.get('ufi_tools', 'main', 'vroot_dir') || '/opt/ufi-tools/vroot';
		var title = isAll ? '确认清空全部数据并重置' : '确认清理虚拟环境目录';
		var desc = isAll
			? '此操作将停止 UFI-TOOLS 服务，永久删除虚拟环境目录 (' + vdir + ') 以及全部配置数据 (/etc/ufi-tools：登录口令、主题、上传图片、定时任务、自定义插件)，并将口令重置为默认 admin 后自动重启服务。'
			: '此操作将停止 UFI-TOOLS 服务、卸载虚拟挂载命名空间，并永久删除宿主机上的虚拟环境目录 (' + vdir + '，包含已安装的 OpenList/EasyTier 与 /sdcard 文件) 以释放空间。保留 /etc/ufi-tools 配置；如需继续使用，随时点击上方「重启服务」即可自动创建干净虚拟环境，或直接卸载插件做到零残留。';

		ui.showModal(title, [
			E('div', { 'class': 'ufi-modal-body' }, [
				E('p', { 'style': 'color:#dc2626;font-weight:bold;' }, '警告：删除后无法撤销，建议先点击「打包完整备份」下载到本地。'),
				E('p', {}, desc),
				E('div', { 'class': 'ufi-modal-actions' }, [
					E('button', {
						'type': 'button',
						'class': 'btn',
						'click': ui.hideModal
					}, '取消'),
					E('button', {
						'type': 'button',
						'class': 'btn cbi-button-negative important',
						'click': function(cev) {
							var cbtn = cev.currentTarget;
							cbtn.disabled = true;
							cbtn.textContent = '正在清理…';
							execVrootMgr([ isAll ? 'clean-all' : 'clean-vroot' ]).then(function(res) {
								ui.hideModal();
								var freed = formatBytes(res.freed_bytes || 0);
								var msg = isAll
									? '已清空全部数据并恢复出厂默认（释放约 ' + freed + '），正在刷新页面…'
									: '虚拟环境目录已清理完成（释放约 ' + freed + '），服务已停止。正在刷新页面…';
								ui.addNotification(null, E('p', msg), 'info');
								window.setTimeout(function() {
									window.location.reload();
								}, 1800);
							}).catch(function(err) {
								ui.hideModal();
								ui.addNotification(null, E('p', '清理失败: ' + formatErr(err)), 'danger');
							});
						}
					}, isAll ? '确认重置' : '确认删除虚拟环境')
				])
			])
		]);
	},

	render: function(data) {
		var self = this;
		var status = data[1] || {};
		var svc = (data[2] && data[2]['ufi-tools'] && data[2]['ufi-tools'].instances) || {};
		var vInfo = data[3] || {};
		var httpdRunning = !!(svc.httpd && svc.httpd.running);
		var daemonRunning = !!(svc.daemon && svc.daemon.running);
		var isRunning = !!(status.running || httpdRunning || daemonRunning);
		var port = uci.get('ufi_tools', 'main', 'port') || '2333';
		var url = window.location.protocol + '//' + window.location.hostname + ':' + port + '/';

		var m = new form.Map('ufi_tools', 'UFI-TOOLS',
			'兼容 UFI-TOOLS Web 后台与插件生态（通过独立 Linux Mount Namespace 虚拟 /data 与 /sdcard，不污染 OpenWrt 根目录）。');

		var sInfo = m.section(form.NamedSection, 'main', 'ufi_tools', '运行状态');
		sInfo.anonymous = true;

		var oStatus = sInfo.option(form.DummyValue, '_status', '服务状态');
		oStatus.renderWidget = function() {
			var pills = [];
			if (isRunning) {
				pills.push(E('span', { 'class': 'ufi-pill ufi-pill-ok' }, '● 运行中'));
				if (status.firmware_family)
					pills.push(E('span', { 'class': 'ufi-pill' }, [ '固件: ', E('code', {}, status.firmware_family) ]));
				if (status.model)
					pills.push(E('span', { 'class': 'ufi-pill' }, [ '机型: ', E('code', {}, status.model) ]));
				if (status.app_ver)
					pills.push(E('span', { 'class': 'ufi-pill' }, [ '版本: ', E('code', {}, status.app_ver) ]));
				if (!status.running)
					pills.push(E('span', { 'class': 'ufi-pill' }, [
						'实例: ',
						E('code', {}, 'httpd=' + (httpdRunning ? 'up' : 'down') + ', daemon=' + (daemonRunning ? 'up' : 'down'))
					]));
			} else {
				pills.push(E('span', { 'class': 'ufi-pill ufi-pill-err' }, '● 未运行'));
			}
			return E('div', { 'class': 'ufi-status-pills' }, pills);
		};

		var oCtrl = sInfo.option(form.DummyValue, '_open', '控制操作');
		oCtrl.renderWidget = function() {
			var openBtn = E('a', {
				'class': 'btn cbi-button cbi-button-apply ufi-btn-primary',
				'target': '_blank',
				'rel': 'noopener',
				'href': url
			}, '打开 UFI-TOOLS');

			var restartBtn = E('button', {
				'type': 'button',
				'class': 'btn cbi-button cbi-button-action',
				'click': function(ev) {
					var btn = ev.currentTarget;
					btn.disabled = true;
					btn.textContent = '正在重启…';
					var done = function() {
						ui.addNotification(null, E('p', '已触发 UFI-TOOLS 服务重启，正在刷新状态…'), 'info');
						window.setTimeout(function() {
							window.location.reload();
						}, 2200);
					};
					callRcInit('ufi-tools', 'restart').then(done).catch(function() {
						return callUfiRestart().then(function(r) {
							if (r && r.ok) return done();
							throw new Error('请重新登录 LuCI 以刷新权限后重试');
						});
					}).catch(function(err) {
						btn.disabled = false;
						btn.textContent = '重启服务';
						ui.addNotification(null, E('p', '重启失败: ' + formatErr(err)), 'danger');
					});
				}
			}, '重启服务');

			return E('div', { 'style': 'width:100%;' }, [
				E('div', { 'class': 'ufi-btn-row' }, [ openBtn, restartBtn ]),
				E('div', { 'class': 'ufi-url-hint' }, '访问地址：' + url)
			]);
		};

		var s = m.section(form.NamedSection, 'main', 'ufi_tools', '基本设置');
		s.anonymous = true;

		var o;
		o = s.option(form.Flag, 'enabled', '启用服务');
		o.rmempty = false;

		o = s.option(form.Value, 'port', '监听端口');
		o.datatype = 'port';
		o.default = '2333';
		o.rmempty = false;

		o = s.option(form.Flag, 'listen_ipv6', '监听 IPv6');
		o.default = '1';
		o.rmempty = false;

		o = s.option(form.Flag, 'token_enabled', '启用登录认证');
		o.description = '开启后访问 UFI-TOOLS Web 后台需要输入口令（初始默认口令为 admin）。';
		o.default = '1';
		o.rmempty = false;

		var uciWeak = uci.get('ufi_tools', 'main', 'is_weak_token');
		var isWeak = (uciWeak != null) ? (uciWeak === '1') : (status.is_weak_token !== false);
		var oPwd = s.option(form.DummyValue, '_set_token', '修改登录口令');
		oPwd.description = isWeak
			? '当前仍为弱口令（默认 admin），建议修改为 8 位以上包含字母和数字的口令。'
			: '直接修改 Web 后台登录口令（保存为 SHA-256 哈希，立即生效，无需重启）。';
		oPwd.renderWidget = function() {
			var pwdInput = E('input', {
				'type': 'password',
				'class': 'cbi-input-password ufi-pwd-input',
				'placeholder': '输入新口令（4~128位）',
				'autocomplete': 'new-password'
			});
			var savePwdBtn = E('button', {
				'type': 'button',
				'class': 'btn cbi-button cbi-button-save',
				'click': function(ev) {
					var val = (pwdInput.value || '').trim();
					if (!val || val.length < 4 || val.length > 128) {
						ui.addNotification(null, E('p', '口令长度需为 4~128 位'), 'warning');
						return;
					}
					var btn = ev.currentTarget;
					btn.disabled = true;
					btn.textContent = '设置中…';

					var saveViaUci = function() {
						var hash = sha256Hex(val);
						var weak = isWeakToken(val) ? '1' : '0';
						uci.set('ufi_tools', 'main', 'token_hash', hash);
						uci.set('ufi_tools', 'main', 'is_weak_token', weak);
						return uci.save().then(function() {
							return uci.apply();
						});
					};

					callSetToken(val).then(function(res) {
						if (res && res.ok) return true;
						if (res && res.error) throw new Error(res.error);
						// Existing LuCI session may not hold new ubus ACL yet; fall back to UCI token_hash
						return saveViaUci();
					}, function() {
						return saveViaUci();
					}).then(function() {
						pwdInput.value = '';
						ui.addNotification(null, E('p', '登录口令已更新并立即生效'), 'info');
					}).catch(function(err) {
						ui.addNotification(null, E('p', '修改口令失败: ' + formatErr(err)), 'danger');
					}).finally(function() {
						btn.disabled = false;
						btn.textContent = '设置口令';
					});
				}
			}, '设置口令');

			return E('div', { 'class': 'ufi-pwd-row' }, [
				pwdInput,
				savePwdBtn
			]);
		};

		o = s.option(form.Flag, 'advanced_enabled', '启用高级功能 (/api/root_shell)');
		o.description = '允许已安装插件在虚拟化环境 (ufi-vroot) 内执行 Root Shell 命令。';
		o.default = '1';
		o.rmempty = false;

		o = s.option(form.Value, 'vroot_dir', '虚拟环境宿主机存储目录');
		o.description = '插件写入的 /data 与 /sdcard 文件实际集中保存在此目录，OpenWrt 根目录保持整洁。';
		o.default = '/opt/ufi-tools/vroot';

		o = s.option(form.Value, 'res_server', '资源/插件商店服务器');
		o.default = 'https://pan.kanokano.cn';

		// === Virtual Environment & Data Management Section ===
		var sMgr = m.section(form.NamedSection, 'main', 'ufi_tools', '虚拟环境与数据管理');
		sMgr.anonymous = true;

		var oStorage = sMgr.option(form.DummyValue, '_vroot_storage', '存储占用');
		oStorage.renderWidget = function() {
			if (vInfo._err) {
				return E('div', { 'class': 'ufi-warn-note' }, vInfo._err);
			}
			var vdir = vInfo.vroot_dir || uci.get('ufi_tools', 'main', 'vroot_dir') || '/opt/ufi-tools/vroot';
			var ddir = vInfo.data_dir || '/etc/ufi-tools';

			var vCard = E('div', { 'class': 'ufi-storage-card' }, [
				E('div', { 'class': 'ufi-storage-head' }, [
					E('span', { 'class': 'ufi-storage-title' }, '虚拟环境目录'),
					E('span', {
						'class': 'ufi-pill ' + (vInfo.ns_active ? 'ufi-pill-ok' : 'ufi-pill-muted')
					}, vInfo.ns_active ? '命名空间已激活' : '未挂载')
				]),
				E('div', { 'class': 'ufi-storage-path' }, vdir),
				E('div', { 'class': 'ufi-storage-meta' }, vInfo.vroot_exists
					? [
						'已占用 ', E('strong', {}, formatBytes(vInfo.vroot_bytes)),
						vInfo.vroot_avail_bytes ? (' · 分区剩余 ' + formatBytes(vInfo.vroot_avail_bytes)) : ''
					]
					: '目录不存在（已清理，启动服务时自动重建）')
			]);

			var dCard = E('div', { 'class': 'ufi-storage-card' }, [
				E('div', { 'class': 'ufi-storage-head' }, [
					E('span', { 'class': 'ufi-storage-title' }, '配置与上传数据'),
					E('span', {
						'class': 'ufi-pill ' + (vInfo.data_exists ? 'ufi-pill-ok' : 'ufi-pill-muted')
					}, vInfo.data_exists ? '已就绪' : '不存在')
				]),
				E('div', { 'class': 'ufi-storage-path' }, ddir),
				E('div', { 'class': 'ufi-storage-meta' }, vInfo.data_exists
					? [ '已占用 ', E('strong', {}, formatBytes(vInfo.data_bytes)), '（口令/主题/图片/插件/任务）' ]
					: '目录不存在')
			]);

			return E('div', { 'class': 'ufi-storage-grid' }, [ vCard, dCard ]);
		};

		var oBackup = sMgr.option(form.DummyValue, '_vroot_backup', '备份与恢复');
		oBackup.description = '将虚拟环境（/data、/sdcard，自动排除可重建的 /system/bin 链接）及配置打包为 .tar.gz 下载，或上传历史备份包一键恢复。';
		oBackup.renderWidget = function() {
			var fullBtn = E('button', {
				'type': 'button',
				'class': 'btn cbi-button cbi-button-action ufi-btn-primary',
				'click': function(ev) { self.handleBackup('full', ev); }
			}, '打包完整备份（虚拟环境 + 配置）');

			var vrootOnlyBtn = E('button', {
				'type': 'button',
				'class': 'btn cbi-button cbi-button-neutral',
				'click': function(ev) { self.handleBackup('vroot', ev); }
			}, '仅备份虚拟环境');

			var restoreBtn = E('button', {
				'type': 'button',
				'class': 'btn cbi-button cbi-button-apply',
				'click': function(ev) { self.handleRestoreUpload(ev); }
			}, '上传备份并恢复…');

			return E('div', { 'class': 'ufi-btn-row' }, [
				fullBtn,
				vrootOnlyBtn,
				restoreBtn
			]);
		};

		var oClean = sMgr.option(form.DummyValue, '_vroot_clean', '清理与重置');
		oClean.description = '卸载插件默认保留虚拟环境数据以防重装丢失；如需彻底清除宿主机残留或重置环境，可在此操作。';
		oClean.renderWidget = function() {
			var canCleanVroot = vInfo.vroot_safe_to_clean !== false;
			var cleanVrootBtn = E('button', {
				'type': 'button',
				'class': 'btn cbi-button cbi-button-negative',
				'disabled': (!canCleanVroot || (!vInfo.vroot_exists && !vInfo._err)) ? 'disabled' : null,
				'title': (!canCleanVroot && vInfo.vroot_unsafe_reason) ? vInfo.vroot_unsafe_reason : '',
				'click': function() { self.handleCleanConfirm('vroot', vInfo); }
			}, '清理虚拟环境');

			var cleanAllBtn = E('button', {
				'type': 'button',
				'class': 'btn cbi-button cbi-button-negative',
				'disabled': !canCleanVroot ? 'disabled' : null,
				'title': (!canCleanVroot && vInfo.vroot_unsafe_reason) ? vInfo.vroot_unsafe_reason : '',
				'click': function() { self.handleCleanConfirm('all', vInfo); }
			}, '清空全部数据并重置');

			var items = [ cleanVrootBtn, cleanAllBtn ];
			if (!canCleanVroot && vInfo.vroot_unsafe_reason) {
				items.push(E('div', { 'class': 'ufi-err-note' }, vInfo.vroot_unsafe_reason));
			}

			return E('div', { 'class': 'ufi-btn-row' }, items);
		};

		return m.render().then(function(mapNode) {
			return E('div', { 'class': 'ufi-luci-root' }, [
				E('style', {}, SCOPED_CSS),
				mapNode
			]);
		});
	}
});
