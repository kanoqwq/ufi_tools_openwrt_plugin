// APN API module reusing OpenWrt UCI unisoc_apn and /usr/libexec/unisoc-modem/apn.
'use strict';

import * as fs from 'fs';
import { cursor } from 'uci';
import * as plat from 'ufi_tools.platform';

const APN_TOOL = getenv('UFI_APN_BIN') || '/usr/libexec/unisoc-modem/apn';

const APN_ERRORS = {
	apn_busy: '模组或切卡操作正在执行，请稍后重试',
	apn_duplicate: '已存在完全相同的 APN 配置',
	apn_current: '当前正在使用的 APN 不能删除',
	apn_bound: '该 APN 已绑定到某张 SIM 卡，无法删除',
	apn_identity: '尚未读取到 SIM 卡信息（ICCID/IMSI），无法执行绑定',
	apn_invalid: 'APN 参数格式无效',
	apn_missing: '指定的 APN 配置不存在',
	apn_limit: 'APN 配置数量已达上限（32 条）',
	apn_unsaved: '存在未提交的 UCI 配置变更，请先保存或丢弃后重试',
	apn_storage: 'APN 配置保存失败',
	apn_reload: 'APN 已保存，但网络接口重连失败，请手动重连',
	apn_scope: '当前 SIM 已存在独立 APN 绑定',
	apn_unsupported: '当前数据接口不支持 APN 管理',
	apn_auth_unsupported: '当前固件调制解调器组件不支持 APN 认证凭据'
};

function translate_apn_error(err) {
	let s = trim('' + (err || ''));
	return APN_ERRORS[s] || s;
}

function normalize_pdp(raw) {
	let pdp = uc(trim('' + (raw || 'IPV4V6')));
	if (pdp == 'IPV4') pdp = 'IP';
	if (!(pdp in ['IP', 'IPV6', 'IPV4V6'])) pdp = 'IPV4V6';
	return pdp;
}

function auth_to_int(a) {
	let s = lc(a || 'none');
	if (s == 'none') return 0;
	if (s == 'pap') return 1;
	if (s == 'chap') return 2;
	if (s == 'papchap') return 3;
	return -1;
}

function int_to_auth(n) {
	let v = int(n ?? -1);
	if (v == 1) return 'pap';
	if (v == 2) return 'chap';
	if (v == 3) return 'papchap';
	return 'none';
}

function call_apn_tool(args, payload) {
	if (!fs.access(APN_TOOL, 'x')) return null;
	let qargs = join(' ', map(args, a => plat.shell_quote(a)));
	let cmd = payload != null
		? `printf '%s' ${plat.shell_quote(sprintf('%J', payload))} | ${APN_TOOL} ${qargs} 2>&1`
		: `${APN_TOOL} ${qargs} 2>&1`;
	let p = fs.popen(cmd, 'r');
	if (!p) return null;
	let out = p.read('all') || '';
	p.close();
	try { return json(out); } catch (e) { return { ok: 0, error: trim(out) }; }
}

function build_snapshot(slot) {
	let c = cursor();
	let entries = [];
	let id_map = [];
	let selected_id = -1;
	let idx = 1;
	let live = call_apn_tool(['get'], null);
	let mode = 'global';
	let remembered = false;
	let identity_ready = false;
	let source = '';
	let current_apn = '';

	if (live && live.ok && type(live.profiles) == 'array') {
		mode = '' + (live.mode || 'global');
		remembered = !!live.remembered;
		identity_ready = !!live.identity_ready;
		source = '' + (live.source || '');
		current_apn = '' + (live.current?.apn || '');
		for (let p in live.profiles) {
			let cur = !!p.current;
			if (cur) selected_id = idx;
			push(id_map, p.id);
			push(entries, {
				id: idx,
				name: p.name || p.apn || ('APN ' + idx),
				apn: p.apn || '',
				proxy: '',
				port: '',
				user: p.username || '',
				authType: auth_to_int(p.auth),
				protocol: p.pdptype || 'IPV4V6',
				roamingProtocol: p.roaming || p.pdptype || 'IPV4V6',
				type: 'default',
				server: '',
				mmsc: '',
				mmsProxy: '',
				mmsPort: '',
				bearer: null,
				mvnoType: '',
				mvnoMatchData: '',
				mcc: 460,
				mnc: 0,
				edited: 1,
				carrierEnabled: true,
				current: cur ? 1 : 0,
				selected: cur
			});
			idx++;
		}
	} else {
		// Fallback directly reading UCI unisoc_apn
		let iface = c.get('unisoc_modem', 'main', 'data_interface') || 'wan';
		current_apn = c.get('network', iface, 'apn') || '';
		c.foreach('unisoc_apn', 'profile', (s) => {
			let cur = (s.apn || '') == current_apn && current_apn != '';
			if (cur && selected_id < 0) selected_id = idx;
			push(id_map, s['.name']);
			push(entries, {
				id: idx,
				name: s.name || s['.name'],
				apn: s.apn || '',
				proxy: '',
				port: '',
				user: s.username || '',
				authType: auth_to_int(s.auth),
				protocol: s.pdptype || 'IPV4V6',
				roamingProtocol: s.roaming || s.pdptype || 'IPV4V6',
				type: 'default',
				server: '',
				mmsc: '',
				mmsProxy: '',
				mmsPort: '',
				bearer: null,
				mvnoType: '',
				mvnoMatchData: '',
				mcc: 460,
				mnc: 0,
				edited: 1,
				carrierEnabled: true,
				current: cur ? 1 : 0,
				selected: cur
			});
			idx++;
		});
	}

	return {
		snapshot: {
			success: true,
			slot,
			subId: slot + 1,
			numeric: '',
			mode,
			source,
			remembered,
			identity_ready,
			currentApn: current_apn,
			selectedId: selected_id,
			supportedColumns: ['name', 'apn', 'user', 'password', 'authType', 'protocol', 'roamingProtocol'],
			entries
		},
		id_map,
		live
	};
}

function resolve_uci_id(slot, num_id) {
	let snap = build_snapshot(slot);
	let i = int(num_id) - 1;
	if (i < 0 || i >= length(snap.id_map)) return { uci_id: null, snap };
	return { uci_id: snap.id_map[i], snap };
}

export function handle(ctx) {
	let p = ctx.path;
	let m = ctx.method;
	let slot = ctx.param_int('slot', 0);

	if (p == '/api/apn/list' && m == 'GET') {
		return ctx.json(build_snapshot(slot).snapshot);
	}

	if (p == '/api/apn/auto' && m == 'POST') {
		let r = call_apn_tool(['auto'], {});
		if (!r) return ctx.json({ success: false, error: '当前固件未提供 OpenWrt APN 适配器' }, 400);
		if (!r.ok)
			return ctx.json({ success: false, error: translate_apn_error(r.error) || '切换自动 APN 失败' }, 400);
		return ctx.json(build_snapshot(slot).snapshot);
	}

	if (p == '/api/apn' && m == 'POST') {
		let b = ctx.read_json();
		if (!b || trim('' + (b.apn || '')) == '')
			return ctx.json({ success: false, error: '缺少参数 apn' }, 400);
		let pdp = normalize_pdp(b.protocol);
		let roam = trim('' + (b.roamingProtocol || '')) != '' ? normalize_pdp(b.roamingProtocol) : pdp;
		let payload = {
			name: trim('' + (b.name || b.apn)),
			apn: trim('' + b.apn),
			username: '' + (b.user || ''),
			password: '' + (b.password || ''),
			auth: int_to_auth(b.authType),
			pdptype: pdp,
			roaming: roam
		};
		let r = call_apn_tool(['save'], payload);
		if (r && !r.ok)
			return ctx.json({ success: false, error: translate_apn_error(r.error) || '新增 APN 失败' }, 400);
		if (!r) {
			let c = cursor();
			let sid = c.add('unisoc_apn', 'profile');
			for (let k, v in payload) c.set('unisoc_apn', sid, k, v);
			c.commit('unisoc_apn');
		}
		return ctx.json(build_snapshot(slot).snapshot);
	}

	let m_sel = match(p, /^\/api\/apn\/([0-9]+)\/select$/);
	if (m_sel && m == 'POST') {
		let resolved = resolve_uci_id(slot, int(m_sel[1]));
		let uci_id = resolved.uci_id;
		if (!uci_id) return ctx.json({ success: false, error: 'APN 不存在' }, 400);
		let prefer_remember = !!(resolved.snap.live && (resolved.snap.live.remembered || resolved.snap.live.identity_ready));
		let r = call_apn_tool(['apply'], { id: uci_id, remember: prefer_remember });
		if (r && !r.ok && prefer_remember && r.error == 'apn_identity') {
			// Fallback to global apply if SIM ICCID is transiently unreadable
			r = call_apn_tool(['apply'], { id: uci_id, remember: false });
		}
		if (r && !r.ok)
			return ctx.json({ success: false, error: translate_apn_error(r.error) || '选择 APN 失败' }, 400);
		return ctx.json(build_snapshot(slot).snapshot);
	}

	let m_id = match(p, /^\/api\/apn\/([0-9]+)$/);
	if (m_id && m == 'PUT') {
		let b = ctx.read_json();
		if (!b || trim('' + (b.apn || '')) == '')
			return ctx.json({ success: false, error: '缺少参数 apn' }, 400);
		let uci_id = resolve_uci_id(slot, int(m_id[1])).uci_id;
		if (!uci_id) return ctx.json({ success: false, error: 'APN 不存在' }, 400);
		let pdp = normalize_pdp(b.protocol);
		let roam = trim('' + (b.roamingProtocol || '')) != '' ? normalize_pdp(b.roamingProtocol) : pdp;
		let payload = {
			id: uci_id,
			name: trim('' + (b.name || b.apn)),
			apn: trim('' + b.apn),
			username: '' + (b.user || ''),
			auth: int_to_auth(b.authType),
			pdptype: pdp,
			roaming: roam
		};
		if (exists(b, 'password') && b.password != null)
			payload.password = '' + b.password;
		let r = call_apn_tool(['save'], payload);
		if (r && !r.ok)
			return ctx.json({ success: false, error: translate_apn_error(r.error) || '修改 APN 失败' }, 400);
		return ctx.json(build_snapshot(slot).snapshot);
	}

	if (m_id && m == 'DELETE') {
		let uci_id = resolve_uci_id(slot, int(m_id[1])).uci_id;
		if (!uci_id) return ctx.json({ success: false, error: 'APN 不存在' }, 400);
		let r = call_apn_tool(['delete'], { id: uci_id });
		if (r && !r.ok)
			return ctx.json({ success: false, error: translate_apn_error(r.error) || '删除 APN 失败' }, 400);
		return ctx.json(build_snapshot(slot).snapshot);
	}

	return false;
};
