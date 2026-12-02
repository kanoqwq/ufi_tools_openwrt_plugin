// Unisoc cellular AT & lock API module (ported from UniSocCellularUtils.kt & atModule.kt).
// Routes strictly through OpenWrt's /usr/libexec/unisoc-modem/at and lock tools.
'use strict';

import * as cfg from 'ufi_tools.config';
import * as plat from 'ufi_tools.platform';

const NR_BAND_V1 = [1, 2, 3, 5, 7, 8, 12, 20, 25, 28, 66, 70, 71, 74];
const NR_BAND_V3 = [34, 38, 39, 40, 41, 50, 51, 77, 78, 79];
const NR_SUPER_BAND = [75, 76, 80, 81, 82, 83, 84, 86];

export function clean_at_result(raw) {
	let res = '' + (raw || '');
	res = replace(res, /"/g, '\\"');
	res = replace(res, /[\r\n]/g, '');
	res = ltrim(res);
	if (lc(substr(res, -2)) == 'ok')
		res = rtrim(substr(res, 0, length(res) - 2)) + ' OK';
	if (substr(res, 0, 1) == ',')
		res = ltrim(substr(res, 1));
	return res;
};

export function normalize_rat(raw) {
	let u = uc(trim('' + (raw || '')));
	if (u == 'LTE') return 'LTE';
	if (u == 'NR' || u == '5G') return 'NR';
	return null;
};

function parse_payload_ints(raw) {
	if (!raw || trim(raw) == '') return [];
	let s = '' + raw;
	let colon = index(s, ':');
	if (colon >= 0) s = substr(s, colon + 1);
	let okp = index(s, 'OK');
	if (okp >= 0) s = substr(s, 0, okp);
	s = replace(s, /[\r\n]/g, ' ');
	let out = [];
	let tokens = split(s, /[^0-9-]+/);
	for (let t in tokens) {
		if (match(t, /^-?[0-9]+$/))
			push(out, int(t));
	}
	return out;
}

export function build_lte_band_cmd(bands) {
	let b49 = 0, b33 = 0, b17 = 0, b1 = 0, b65 = 0;
	let seen = {};
	for (let b in bands) {
		let v = int(b);
		if (seen[v]) continue;
		seen[v] = true;
		if (v >= 1 && v <= 16) b1 |= (1 << (v - 1));
		else if (v >= 17 && v <= 32) b17 |= (1 << (v - 17));
		else if (v >= 33 && v <= 48) b33 |= (1 << (v - 33));
		else if (v >= 49 && v <= 64) b49 |= (1 << (v - 49));
		else if (v >= 65 && v <= 80) b65 |= (1 << (v - 65));
	}
	return `AT+SPLBAND=1,${b49},${b33},${b17},${b1},${b65}`;
};

export function build_nr_band_cmd(bands) {
	let v1 = 0, v3 = 0, sup = 0;
	let seen = {};
	for (let b in bands) {
		let v = int(b);
		if (seen[v]) continue;
		seen[v] = true;
		let i1 = index(NR_BAND_V1, v);
		if (i1 >= 0) { v1 |= (1 << i1); continue; }
		let i3 = index(NR_BAND_V3, v);
		if (i3 >= 0) { v3 |= (1 << i3); continue; }
		let isup = index(NR_SUPER_BAND, v);
		if (isup >= 0) { sup |= (1 << isup); }
	}
	return `AT+SPLBAND=2,${v1},0,${v3},${sup}`;
};

export function parse_lte_bands(raw) {
	let vals = parse_payload_ints(raw);
	let bases = [49, 33, 17, 1, 65];
	let res = [];
	for (let g = 0; g < 5 && g < length(vals); g++) {
		let mask = vals[g];
		for (let bit = 0; bit < 16; bit++) {
			if ((mask & (1 << bit)) != 0)
				push(res, bases[g] + bit);
		}
	}
	return sort(res, (a, b) => a - b);
};

export function parse_nr_bands(raw) {
	let vals = parse_payload_ints(raw);
	let res = [];
	if (length(vals) >= 1) {
		for (let i = 0; i < length(NR_BAND_V1); i++)
			if ((vals[0] & (1 << i)) != 0) push(res, NR_BAND_V1[i]);
	}
	if (length(vals) >= 3) {
		for (let i = 0; i < length(NR_BAND_V3); i++)
			if ((vals[2] & (1 << i)) != 0) push(res, NR_BAND_V3[i]);
	}
	if (length(vals) >= 4) {
		for (let i = 0; i < length(NR_SUPER_BAND); i++)
			if ((vals[3] & (1 << i)) != 0) push(res, NR_SUPER_BAND[i]);
	}
	return sort(res, (a, b) => a - b);
};

export function parse_locked_cells(raw) {
	let vals = parse_payload_ints(raw);
	let cells = [];
	if (length(vals) < 4) return cells;
	for (let i = 2; i + 1 < length(vals); i += 2) {
		let freq = vals[i], pci = vals[i + 1];
		if (freq > 0 && pci >= 0)
			push(cells, { freq, pci });
	}
	return cells;
};

function lte_band_from_earfcn(e) {
	let ranges = [
		[0, 599, 1], [600, 1199, 2], [1200, 1949, 3], [1950, 2399, 4], [2400, 2649, 5],
		[2650, 2749, 6], [2750, 3449, 7], [3450, 3799, 8], [3800, 4149, 9], [4150, 4749, 10],
		[4750, 4949, 11], [5010, 5179, 12], [5180, 5279, 13], [5280, 5379, 14], [5730, 5849, 17],
		[5850, 5999, 18], [6000, 6149, 19], [6150, 6449, 20], [6450, 6599, 21], [6600, 7399, 22],
		[7500, 7699, 23], [7700, 8039, 24], [8040, 8689, 25], [8690, 9039, 26], [9040, 9209, 27],
		[9210, 9659, 28], [9660, 9769, 29], [9770, 9869, 30], [9870, 9919, 31], [9920, 10359, 32],
		[36000, 36199, 33], [36200, 36349, 34], [36350, 36949, 35], [36950, 37549, 36],
		[37550, 37749, 37], [37750, 38249, 38], [38250, 38649, 39], [38650, 39649, 40],
		[39650, 41589, 41], [41590, 43589, 42], [43590, 45589, 43], [45590, 46589, 44],
		[46590, 46789, 45], [46790, 54539, 46], [54540, 55239, 47], [55240, 56739, 48],
		[65536, 66435, 65], [66436, 67335, 66]
	];
	for (let r in ranges)
		if (e >= r[0] && e <= r[1]) return '' + r[2];
	return null;
}

function normalize_spengmd(raw) {
	if (!raw) return [];
	let s = replace('' + raw, /\r/g, '');
	s = replace(s, /,-/g, ',+');
	s = replace(s, /--/g, '-+');
	let nl = index(s, '\n');
	if (nl >= 0) s = substr(s, 0, nl);
	let okp = index(s, 'OK');
	if (okp >= 0) s = substr(s, 0, okp);
	s = trim(s);
	return s == '' ? [] : split(s, '-');
}

function restore_neg(v) {
	return v == null ? null : replace('' + v, /\+/g, '-');
}

function rsrp_to_level(rsrp) {
	if (rsrp == null) return -255;
	let v = int(rsrp);
	if (v >= -85) return 5;
	if (v >= -95) return 4;
	if (v >= -105) return 3;
	if (v >= -115) return 2;
	if (v >= -120) return 1;
	return 0;
}

function bw_code(code) {
	let m = { '0': '1.4M', '1': '3M', '2': '5M', '3': '10M', '4': '15M', '5': '20M' };
	return m[trim('' + (code || ''))] || 'NA';
}

function qam_name(id) {
	let m = { '0': '0', '1': 'BPSK', '2': 'QPSK', '4': 'QAM16', '6': 'QAM64', '8': 'QAM256' };
	return m[trim('' + (id || ''))] || 'NA';
}

function convert_qam(raw) {
	if (!raw || raw == '') return 'NA';
	return join(',', map(split('' + raw, ','), p => qam_name(p)));
}

function val_or_na(v) {
	if (v == null || trim('' + v) == '' || uc(trim('' + v)) == 'NA') return 'N/A';
	return '' + v;
}

export function parse_lte_neighbor(raw) {
	if (!raw) return [];
	let s = replace('' + raw, /,-/g, ',+');
	s = replace(s, /--/g, '-+');
	let first = null;
	for (let ln in split(s, '\n')) {
		let t = trim(ln);
		if (t != '' && index(t, 'OK') < 0) { first = t; break; }
	}
	if (!first) return [];
	let cells = [];
	for (let blk in split(first, '-')) {
		if (index(blk, ',') < 0) continue;
		let p = split(blk, ',');
		if (length(p) < 4) continue;
		let earfcn = int(trim(p[0]));
		let pci = int(trim(p[1]));
		let rsrp = int(int(trim(restore_neg(p[2]))) / 100);
		let rsrq = int(int(trim(restore_neg(p[3]))) / 100);
		if (earfcn == 0 && pci == 0 && rsrp == 0 && rsrq == 0) continue;
		push(cells, {
			band: lte_band_from_earfcn(earfcn),
			earfcn,
			pci,
			rsrp,
			rsrq,
			sinr: rsrq + 20
		});
	}
	return cells;
};

export function parse_nr_neighbor(raw) {
	if (!raw) return [];
	let s = replace('' + raw, /,-/g, ',+');
	s = replace(s, /--/g, '-+');
	let first = null;
	for (let ln in split(s, '\n')) {
		let t = trim(ln);
		if (t != '' && index(t, 'OK') < 0) { first = t; break; }
	}
	if (!first) return [];
	let parts = split(first, '-');
	if (length(parts) < 5) return [];
	let bands = split(parts[0], ',');
	let arfcns = split(parts[1], ',');
	let pcis = split(parts[2], ',');
	let rsrps = split(parts[3], ',');
	let rsrqs = split(parts[4], ',');
	let sinrs = length(parts) > 5 ? split(parts[5], ',') : [];
	let lens = [length(bands), length(arfcns), length(pcis), length(rsrps), length(rsrqs), length(sinrs)];
	let n = lens[0];
	for (let v in lens) if (v < n) n = v;
	let cells = [];
	for (let i = 0; i < n; i++) {
		let earfcn = int(trim(arfcns[i]));
		let pci = int(trim(pcis[i]));
		let rsrp = int(int(trim(restore_neg(rsrps[i]))) / 100);
		let rsrq = int(int(trim(restore_neg(rsrqs[i]))) / 100);
		let sinr = int(int(trim(restore_neg(sinrs[i]))) / 100);
		if (earfcn == 0 && pci == 0 && rsrp == 0 && rsrq == 0) continue;
		push(cells, {
			band: trim(restore_neg(bands[i])),
			earfcn,
			pci,
			rsrp,
			rsrq,
			sinr
		});
	}
	return cells;
};

export function parse_serving_lte(raw060, raw006) {
	if (!raw060 || index(raw060, 'OK') < 0) return null;
	let p = normalize_spengmd(raw060);
	if (length(p) == 0) return null;
	let g = (i) => (i < length(p) && p[i] != '') ? restore_neg(p[i]) : null;
	let rsrp_s = g(3);
	let rsrp = (rsrp_s && match(rsrp_s, /^-?[0-9]+$/)) ? ('' + int(int(rsrp_s) / 100)) : null;
	let rsrq_s = g(4);
	let rsrq = (rsrq_s && match(rsrq_s, /^-?[0-9]+$/)) ? ('' + int(int(rsrq_s) / 100)) : null;
	let bw = g(7) ? join(',', map(split(g(7), ','), x => bw_code(x))) : null;

	let sinr = null, ul_mcs = null, dl_mcs = null, ul_qam = null, dl_qam = null;
	let ul_bler = null, dl_bler = null, ts_mode = null, sa = null, ssp = null, cqi = null, ri = null;
	let pusch_rb = null, pdsch_rb = null, ul_hist = null, dl_hist = null;
	if (raw006 && index(raw006, 'OK') >= 0) {
		let q = normalize_spengmd(raw006);
		let gq = (i) => (i < length(q) && q[i] != '') ? trim(restore_neg(q[i])) : null;
		let s2 = gq(2);
		if (s2) {
			let tok = split(s2, ',')[0];
			if (match(tok, /^-?[0-9]+$/)) {
				let v = int(tok) / 100.0;
				sinr = (v == int(v)) ? ('' + int(v)) : sprintf('%.2f', v);
			}
		}
		function dom_mcs(h) {
			if (!h) return null;
			let arr = split(h, ',');
			let best_i = null, best_v = 0;
			for (let i = 0; i < length(arr); i++) {
				let c = int(trim(arr[i]) || 0);
				if (c > best_v) { best_v = c; best_i = i; }
			}
			return best_i;
		}
		function mcs_qam(m) {
			if (m == null) return null;
			if ((m >= 0 && m <= 9) || m == 29) return 'QPSK';
			if ((m >= 10 && m <= 16) || m == 30) return 'QAM16';
			if ((m >= 17 && m <= 28) || m == 31) return 'QAM64';
			return null;
		}
		ul_hist = gq(3); dl_hist = gq(4);
		let um = dom_mcs(ul_hist), dm = dom_mcs(dl_hist);
		ul_mcs = um != null ? ('' + um) : null;
		dl_mcs = dm != null ? ('' + dm) : null;
		ul_qam = mcs_qam(um); dl_qam = mcs_qam(dm);
		ul_bler = gq(5); dl_bler = gq(6); ts_mode = gq(7);
		sa = gq(0); ssp = gq(1); cqi = gq(12); ri = gq(13);
		let rb = gq(18) ? split(gq(18), ',') : [];
		pusch_rb = rb[0] ? trim(rb[0]) : null;
		pdsch_rb = rb[1] ? trim(rb[1]) : null;
	}

	let band = g(0), earfcn = g(1), pci = g(2);
	let empty = true;
	for (let x in [band, earfcn, pci, rsrp, rsrq]) {
		if (x != null && x != '0' && x != '0,0' && x != 'NA') { empty = false; break; }
	}
	if (empty) return null;

	return {
		rssi: rsrp_to_level(rsrp),
		band, earfcn, pci, rsrp, sinr, rsrq,
		bandWidth: bw,
		ulQam: val_or_na(ul_qam), dlQam: val_or_na(dl_qam),
		ulMcs: val_or_na(ul_mcs), dlMcs: val_or_na(dl_mcs),
		ulMcsHistogram: ul_hist, dlMcsHistogram: dl_hist,
		ulBler: val_or_na(ul_bler), dlBler: val_or_na(dl_bler),
		tsMode: ts_mode, sa, ssp,
		enodebId: g(10), cellId: g(11),
		earfcnUl: g(25), earfcnDl: g(1),
		rrcState: g(26), tac: g(29),
		cqi, ri, puschRb: pusch_rb, pdschRb: pdsch_rb
	};
};

export function parse_serving_nr(raw0141) {
	if (!raw0141 || index(raw0141, 'OK') < 0) return null;
	let p = normalize_spengmd(raw0141);
	if (length(p) == 0) return null;
	let tok = (i) => {
		if (i >= length(p) || p[i] == '') return null;
		let t = trim(split(p[i], ',')[0] || '');
		return t == '' ? null : t;
	};
	let g = (i) => { let t = tok(i); return t ? restore_neg(t) : null; };
	let dbm = (i) => {
		let t = g(i);
		return (t && match(t, /^-?[0-9]+$/)) ? ('' + int(int(t) / 100)) : null;
	};
	let band = g(0), earfcn_dl = g(1), pci = g(2), rsrp = dbm(3), rsrq = dbm(4);
	let bw = tok(7), gnb = tok(8), cid = tok(9), sinr = dbm(15);
	let empty = true;
	for (let x in [band, earfcn_dl, pci, rsrp, rsrq, bw, gnb, cid, sinr]) {
		if (x != null && x != '0' && x != '0,0') { empty = false; break; }
	}
	if (empty) return null;
	return {
		rssi: rsrp_to_level(rsrp),
		band, earfcnDl: earfcn_dl, pci, rsrp, rsrq,
		bandWidth: bw, gnbId: gnb, cellId: cid, sinr,
		ulMcs: val_or_na(g(16)), dlMcs: val_or_na(g(17)),
		ulBler: val_or_na(g(18)), dlBler: val_or_na(g(19)),
		ulQam: val_or_na(convert_qam(g(42))), dlQam: val_or_na(convert_qam(g(43)))
	};
};

function to_zh_operator(numeric, long_name, short_name) {
	let map_num = {
		'46000': '中国移动', '46002': '中国移动', '46004': '中国移动', '46007': '中国移动', '46008': '中国移动', '46013': '中国移动',
		'46001': '中国联通', '46006': '中国联通', '46009': '中国联通', '46010': '中国联通',
		'46003': '中国电信', '46005': '中国电信', '46011': '中国电信', '46012': '中国电信',
		'46015': '中国广电'
	};
	if (map_num[numeric]) return map_num[numeric];
	let combo = uc((long_name || '') + ' ' + (short_name || ''));
	if (index(combo, 'CMCC') >= 0 || index(combo, 'MOBILE') >= 0) return '中国移动';
	if (index(combo, 'UNICOM') >= 0 || index(combo, 'CUCC') >= 0) return '中国联通';
	if (index(combo, 'TELECOM') >= 0 || index(combo, 'CTCC') >= 0) return '中国电信';
	if (index(combo, 'BROADNET') >= 0) return '中国广电';
	return (long_name && long_name != '') ? long_name : ((short_name && short_name != '') ? short_name : '未知');
}

export function get_operator_info(slot) {
	let s = (slot == 1 || slot == '1') ? 1 : 0;
	let cf = `${cfg.run_dir()}/operator_cache_${s}.json`;
	let cached = cfg.read_json(cf, null);
	if (cached && (time() - (cached.ts || 0)) <= 3)
		return cached.val;

	// Prefer cached dashboard snapshot first (zero extra AT contention!)
	let dash = plat.ubus_call('mu300status', 'status', { slot: '' + s })
		|| plat.ubus_call('e5status', 'status', { slot: '' + s });
	if (dash && dash.cell && (dash.cell.operator || dash.cell.plmn)) {
		let c = dash.cell;
		// Note: unisoc-modem/operator.uc emits operator as { name, plmn, act } object!
		let op_obj = (type(c.operator) == 'object') ? c.operator : null;
		let op_name = op_obj ? (op_obj.name || '') : ((type(c.operator) == 'string') ? c.operator : '');
		let plmn = (type(c.plmn) == 'string' && c.plmn != '') ? c.plmn : (op_obj && op_obj.plmn ? ('' + op_obj.plmn) : '');
		let act = (op_obj && op_obj.act != null) ? int(op_obj.act) : null;

		let net_t = '';
		if (c.nr && c.lte) net_t = '5G NSA';
		else if (c.nr_band && c.lte_band) net_t = '5G NSA';
		else if (c.nr || c.nr_band) net_t = '5G SA';
		else if (c.lte || c.lte_band) net_t = '4G';
		else if (type(c.rat) == 'string' && c.rat != '') net_t = c.rat;
		else if (type(c.network_type) == 'string' && c.network_type != '') net_t = c.network_type;
		else if (act != null) {
			if (act >= 10 && act <= 13) net_t = '5G';
			else if (act == 7) net_t = '4G';
			else if (act >= 2 && act <= 6) net_t = '3G';
		}
		if (net_t == '') net_t = '4G';

		let val = {
			numeric: '' + plmn,
			displayNameZh: '' + to_zh_operator(plmn, op_name, op_name),
			networkType: '' + net_t
		};
		cfg.write_json(cf, { ts: time(), val }, 0o600);
		return val;
	}

	// Fallback: query AT+COPS? safely via unisoc-modem/at
	let res = plat.send_at('AT+COPS?', s, 5);
	let op = '未知', num = '', nt = 'unknown';
	if (res.ok) {
		let m = match(res.raw, /\+COPS:[[:space:]]*[0-9]+,[0-9]+,"([^"]*)"(,([0-9]+))?/);
		if (m) {
			op = to_zh_operator(m[1], m[1], m[1]);
			let act = m[3] != null ? int(m[3]) : -1;
			if (act == 7) nt = '4G';
			else if (act >= 10 && act <= 13) nt = '5G';
			else if (act >= 2 && act <= 6) nt = '3G';
		}
	}
	let val = { numeric: '' + num, displayNameZh: '' + op, networkType: '' + nt };
	cfg.write_json(cf, { ts: time(), val }, 0o600);
	return val;
};

function get_bands_param(ctx) {
	let qb = ctx.query.bands;
	if (qb != null && trim(qb) != '') {
		let out = [];
		for (let t in split(qb, ','))
			if (match(trim(t), /^[0-9]+$/)) push(out, int(trim(t)));
		return out;
	}
	let b = ctx.read_json() || {};
	if (type(b.bands) == 'array') {
		let out = [];
		for (let v in b.bands)
			if (match('' + v, /^[0-9]+$/)) push(out, int(v));
		return out;
	}
	if (type(b.bands) == 'string') {
		let out = [];
		for (let t in split(b.bands, ','))
			if (match(trim(t), /^[0-9]+$/)) push(out, int(trim(t)));
		return out;
	}
	return [];
}

function mode_num_to_name(num, sa_mode, is_slot0) {
	if (num == 3) return '4G_ONLY';
	if (num == 134 || num == 152) return '5G_4G_3G';
	if (num == 128) return (is_slot0 && sa_mode == 0) ? '5G_NSA_ONLY' : '5G_SA_ONLY';
	if (num == 131) return is_slot0 ? ((sa_mode == 0) ? '5G_NSA_ONLY' : '5G_SA_ONLY') : '5G_4G';
	return '';
}

function parse_single_int_after_colon(raw, col_idx) {
	if (!raw) return null;
	let s = '' + raw;
	let c = index(s, ':');
	if (c >= 0) s = substr(s, c + 1);
	let o = index(s, 'OK');
	if (o >= 0) s = substr(s, 0, o);
	s = replace(s, /["\r\n]/g, ' ');
	let parts = map(split(s, ','), x => trim(x));
	let idx = col_idx ?? 0;
	if (idx < length(parts) && match(parts[idx], /^-?[0-9]+$/))
		return int(parts[idx]);
	return null;
}

function lock_get_json(slot, fresh) {
	let r = plat.run_lock_tool(fresh ? ['get', 'fresh'] : ['get'], slot);
	if (!r.ok || !r.out) return null;
	try {
		let obj = json(r.out);
		return (type(obj) == 'object') ? obj : null;
	} catch (e) {
		return null;
	}
}

function lock_apply(slot, kind, val) {
	let r = plat.run_lock_tool(['apply', kind, val], slot);
	let parsed = null;
	try { parsed = json(r.out); } catch (e) {}
	let ok = r.ok && (!parsed || parsed.ok !== 0);
	let err = (parsed && parsed.error) ? parsed.error : (!ok ? (r.out || r.error || 'lock apply failed') : '');
	return { ok, out: r.out, parsed, error: err };
}

function openwrt_label_to_ufi_mode(lbl) {
	let l = lc(trim('' + (lbl || '')));
	if (l == '4g') return '4G_ONLY';
	if (l == 'sa') return '5G_SA_ONLY';
	if (l == 'nsa') return '5G_NSA_ONLY';
	return '5G_4G_3G';
}

function ufi_mode_to_openwrt_label(mode) {
	let u = uc(trim('' + (mode || '')));
	if (u == '4G_ONLY') return '4g';
	if (u == '5G_SA_ONLY') return 'sa';
	if (u == '5G_NSA_ONLY') return 'nsa';
	return 'auto';
}

function parse_lock_cells_for_rat(lock_obj, rat) {
	let want = lc(rat); // 'lte' or 'nr'
	let out = [];
	let arr = (lock_obj && type(lock_obj.cells) == 'array') ? lock_obj.cells : [];
	for (let entry in arr) {
		let m = match('' + entry, /^(lte|nr):([0-9]+),([0-9]+)$/i);
		if (m && lc(m[1]) == want)
			push(out, { freq: int(m[2]), pci: int(m[3]) });
	}
	return out;
}

function is_encodable_nr_band(b) {
	let v = int(b);
	return index(NR_BAND_V1, v) >= 0 || index(NR_BAND_V3, v) >= 0 || index(NR_SUPER_BAND, v) >= 0;
}

function parse_band_csv(csv, only_nr_encodable) {
	let out = [];
	let seen = {};
	if (!csv) return out;
	for (let tok in split('' + csv, ',')) {
		let t = trim(tok);
		if (!match(t, /^[1-9][0-9]*$/)) continue;
		let v = int(t);
		if (only_nr_encodable && !is_encodable_nr_band(v)) continue;
		if (seen[v]) continue;
		seen[v] = true;
		push(out, v);
	}
	return sort(out, (a, b) => a - b);
}

function get_supported_bands(lock_obj, rat) {
	let key = (rat == 'LTE') ? 'lte' : 'nr';
	let raw = (lock_obj && lock_obj.write_caps && lock_obj.write_caps[key])
		|| (lock_obj && lock_obj.caps && lock_obj.caps[key])
		|| '';
	let list = parse_band_csv(raw, rat == 'NR');
	if (length(list) == 0) {
		list = (rat == 'LTE') ? [1, 3, 5, 8, 34, 38, 39, 40, 41] : [1, 5, 8, 28, 41, 78];
	}
	return list;
}

function bands_is_auto(locked_arr, supported_arr) {
	if (length(locked_arr) == 0) return true;
	if (length(supported_arr) == 0) return false;
	for (let b in supported_arr) {
		if (index(locked_arr, b) < 0) return false;
	}
	return true;
}

export function handle(ctx) {
	let p = ctx.path;
	let slot = ctx.param_int('slot', 0);
	if (slot != 0 && slot != 1) slot = 0;

	if (p == '/api/AT' && ctx.method == 'GET') {
		let cmd = ctx.param_str('command', '');
		if (cmd == '') return ctx.error('缺少 query 参数 command', 400);
		let res = plat.send_at(cmd, slot, 10);
		if (!res.ok && res.raw == '')
			return ctx.error('AT指令执行错误：' + (res.error || 'AT 指令没有输出'), 500);
		return ctx.json({ result: clean_at_result(res.raw) });
	}

	if (p == '/api/getNetworkMode' && ctx.method == 'GET') {
		let l0 = lock_get_json(0, false);
		if (l0 && type(l0.mode) == 'object') {
			let m0 = openwrt_label_to_ufi_mode(l0.mode.label);
			let m1 = m0;
			if (plat.get_sim_slot_count() == 2) {
				let l1 = lock_get_json(1, false);
				if (l1 && type(l1.mode) == 'object')
					m1 = openwrt_label_to_ufi_mode(l1.mode.label);
			}
			let gran = (l0.mode.gran != null && l0.mode.gran != '') ? int(l0.mode.gran) : 1;
			let prim = (l0.mode.prim != null && l0.mode.prim != '') ? int(l0.mode.prim) : plat.get_default_data_sim_slot();
			return ctx.json({
				slot,
				mode0: m0,
				mode1: m1,
				slot0_sa_mode: gran,
				primary_sim: prim,
				auto_apply: !!l0.auto_apply
			});
		}
		// Fallback if unisoc-modem/lock is absent
		let tm = plat.send_at('AT+SPTESTMODE?', slot, 6);
		let sa = plat.send_at('AT+SP5GRAN?', 0, 6);
		let vals = parse_payload_ints(tm.raw);
		let sa_mode = parse_single_int_after_colon(sa.raw, 0);
		let m0 = length(vals) >= 1 ? mode_num_to_name(vals[0], sa_mode, true) : '5G_4G_3G';
		let m1 = length(vals) >= 2 ? mode_num_to_name(vals[1], 1, false) : '5G_4G_3G';
		let primary = length(vals) >= 3 ? vals[2] : plat.get_default_data_sim_slot();
		return ctx.json({ slot, mode0: m0, mode1: m1, slot0_sa_mode: sa_mode, primary_sim: primary });
	}

	if (p == '/api/setNetworkMode' && ctx.method == 'POST') {
		let has_slot_param = exists(ctx.query, 'slot') || exists(ctx.read_json() || {}, 'slot');
		let a0 = uc(ctx.param_str('mode0', '5G_4G_3G'));
		let a1 = uc(ctx.param_str('mode1', '5G_4G_3G'));
		let target_slot = has_slot_param ? slot : 0;
		let target_mode = (target_slot == 1) ? a1 : a0;
		let lbl = ufi_mode_to_openwrt_label(target_mode);

		let r = lock_apply(target_slot, 'mode', lbl);
		if (!r.ok) return ctx.error('设置网络模式失败：' + r.error, 500);
		return ctx.json({ success: true, slot: target_slot, action0: a0, action1: a1 });
	}

	if (p == '/api/getVoNrState' && ctx.method == 'GET') {
		let l = lock_get_json(slot, false);
		if (l && exists(l, 'vonr')) {
			let v = (type(l.vonr) == 'object') ? l.vonr.enabled : l.vonr;
			return ctx.json({ slot, enabled: v === true || v == 1 || v == '1' });
		}
		let r = plat.send_at('AT+SP5GCMDS="get nr synch_param",42', slot, 6);
		let st_val = parse_single_int_after_colon(r.raw, 2);
		return ctx.json({ slot, enabled: st_val == 1 });
	}

	if (p == '/api/setVoNrState' && ctx.method == 'POST') {
		let on = ctx.param_str('vonr', '1') == '1';
		let r = lock_apply(slot, 'vonr', on ? 'on' : 'off');
		return ctx.json({ success: r.ok, slot, raw: r.out, error: r.error, cmd_result: '' });
	}

	if (p == '/api/getVoLteState' && ctx.method == 'GET') {
		let l = lock_get_json(slot, false);
		if (l && exists(l, 'volte')) {
			let v = (type(l.volte) == 'object') ? l.volte.enabled : l.volte;
			return ctx.json({ slot, enabled: v === true || v == 1 || v == '1' });
		}
		let r = plat.send_at('AT+CAVIMS?', slot, 6);
		let st_val = parse_single_int_after_colon(r.raw, 0);
		return ctx.json({ slot, enabled: st_val == 1 });
	}

	if (p == '/api/setVoLteState' && ctx.method == 'POST') {
		let on = ctx.param_str('volte', '1') == '1';
		let r = lock_apply(slot, 'volte', on ? 'on' : 'off');
		return ctx.json({ success: r.ok, slot, raw: r.out, error: r.error, cmd_result: '' });
	}

	if (p == '/api/getEndcState' && ctx.method == 'GET') {
		let l = lock_get_json(slot, false);
		if (l && exists(l, 'endc')) {
			let s = trim('' + (l.endc ?? ''));
			return ctx.json({ slot, enabled: s == '' ? null : (s == '1' || lc(s) == 'on' || l.endc === true) });
		}
		let r = plat.send_at('AT+SPENDC?', slot, 5);
		let v = parse_single_int_after_colon(r.raw, 0);
		return ctx.json({ slot, enabled: v == null ? null : (v == 1) });
	}

	if (p == '/api/setEndcState' && ctx.method == 'POST') {
		let on = ctx.param_str('enabled', '1') == '1';
		let r = lock_apply(slot, 'endc', on ? 'on' : 'off');
		if (!r.ok) return ctx.error('设置 EN-DC 失败：' + r.error, 500);
		return ctx.json({ success: true, slot });
	}

	if (p == '/api/lockAutoApply' && ctx.method == 'GET') {
		let l = lock_get_json(slot, false);
		let en = l ? (l.auto_apply === true || l.auto_apply == 1 || l.auto_apply == '1' || l.auto_apply == 'on') : true;
		return ctx.json({ slot, enabled: en });
	}

	if (p == '/api/lockAutoApply' && ctx.method == 'POST') {
		let on = ctx.param_str('enabled', '1') == '1' || ctx.param_str('enabled', '') == 'true';
		let r = lock_apply(slot, 'auto_apply', on ? 'on' : 'off');
		if (!r.ok) return ctx.error('设置开机自动应用失败：' + r.error, 500);
		return ctx.json({ success: true, slot, enabled: on });
	}

	if (p == '/api/lockReset' && ctx.method == 'POST') {
		let r = lock_apply(slot, 'reset', 'auto');
		if (!r.ok) return ctx.error('清除蜂窝锁定失败：' + r.error, 500);
		return ctx.json({ success: true, slot });
	}

	if (p == '/api/lockBand' && ctx.method == 'POST') {
		let action = lc(ctx.param_str('action', 'lock'));
		let rat = normalize_rat(ctx.param_str('rat', ''));
		if (!rat) return ctx.error('rat 参数无效，只支持 LTE 或 NR', 400);
		let kind = (rat == 'LTE') ? 'lte' : 'nr';
		let val = '';
		if (action == 'unlock') {
			val = '';
		} else if (action == 'lock') {
			let bands = get_bands_param(ctx);
			if (length(bands) == 0) {
				// Empty band list aligns with OpenWrt lock: restore automatic bands
				val = '';
			} else {
				let canon = parse_band_csv(join(',', bands), false);
				val = join(',', canon);
			}
		} else {
			return ctx.error('action 参数无效，只支持 lock 或 unlock', 400);
		}
		let r = lock_apply(slot, kind, val);
		return ctx.json({
			success: r.ok,
			slot,
			rat,
			action,
			command: `unisoc-modem/lock apply ${kind} "${val}"`,
			raw: r.out,
			error: r.error
		});
	}

	if (p == '/api/lockBandInfo' && ctx.method == 'GET') {
		let rat = normalize_rat(ctx.param_str('rat', ''));
		if (!rat) return ctx.error('rat 参数无效，只支持 LTE 或 NR', 400);
		let fresh = ctx.param_str('fresh', '0') == '1' || ctx.param_str('fresh', '') == 'true';
		let l = lock_get_json(slot, fresh);
		if (l) {
			let sec = (rat == 'LTE') ? l.lte : l.nr;
			let locked_arr = parse_band_csv(sec?.locked || '', false);
			let supported = get_supported_bands(l, rat);
			let is_auto = bands_is_auto(locked_arr, supported);
			let eff_arr = is_auto ? [] : locked_arr;
			return ctx.json({
				slot,
				rat,
				bands: join(',', eff_arr),
				locked_raw: join(',', locked_arr),
				supported,
				is_auto,
				display: is_auto ? '自动（未锁频段）' : join(', ', eff_arr),
				raw: sec?.raw || ''
			});
		}
		let cmd = (rat == 'LTE') ? 'AT+SPLBAND=0' : 'AT+SPLBAND=3';
		let r = plat.send_at(cmd, slot, 6);
		let bands = (rat == 'LTE') ? parse_lte_bands(r.raw) : parse_nr_bands(r.raw);
		let supported = get_supported_bands(null, rat);
		let is_auto = bands_is_auto(bands, supported);
		let eff = is_auto ? [] : bands;
		return ctx.json({
			slot,
			rat,
			bands: join(',', eff),
			locked_raw: join(',', bands),
			supported,
			is_auto,
			display: is_auto ? '自动（未锁频段）' : join(', ', eff),
			raw: r.raw
		});
	}

	if (p == '/api/unlockAllBand' && ctx.method == 'POST') {
		let r1 = lock_apply(slot, 'lte', '');
		let r2 = lock_apply(slot, 'nr', '');
		let errs = [];
		if (!r1.ok) push(errs, 'LTE: ' + (r1.error || '解锁失败'));
		if (!r2.ok) push(errs, 'NR: ' + (r2.error || '解锁失败'));
		return ctx.json({
			success: r1.ok && r2.ok,
			slot,
			lte_ok: r1.ok,
			nr_ok: r2.ok,
			error: join('; ', errs),
			results: []
		});
	}

	if (p == '/api/getSupportNrBandList' && ctx.method == 'GET') {
		let l = lock_get_json(slot, false);
		let list = [];
		let lte_list = get_supported_bands(l, 'LTE');
		if (l && ((l.write_caps && l.write_caps.nr) || (l.caps && l.caps.nr))) {
			list = get_supported_bands(l, 'NR');
		}
		if (length(list) == 0) {
			let r = plat.send_at('AT+SP5GCMDS="get nr support_band"', slot, 6);
			for (let ln in split(r.raw || '', '\n')) {
				let t = trim(ln);
				if (substr(t, 0, 10) != '+SP5GCMDS:') continue;
				let parts = split(substr(t, 10), ',');
				let raw_list = [];
				for (let i = 1; i < length(parts); i++) {
					let tok = trim(replace(parts[i], /"/g, ''));
					if (match(tok, /^[0-9]+$/)) push(raw_list, tok);
				}
				list = parse_band_csv(join(',', raw_list), true);
				break;
			}
		}
		if (length(list) == 0) list = [1, 5, 8, 28, 41, 78];
		return ctx.json({ slot, band_list: list, lte_band_list: lte_list });
	}

	if (p == '/api/lockCell' && ctx.method == 'POST') {
		let action = lc(ctx.param_str('action', 'lock'));
		let rat = normalize_rat(ctx.param_str('rat', ''));
		if (!rat) return ctx.error('rat 参数无效，只支持 LTE 或 NR', 400);
		let val;
		if (action == 'unlock') {
			val = 'off';
		} else if (action == 'lock') {
			let freq = ctx.param_int('freq', null);
			let pci = ctx.param_int('pci', null);
			if (freq == null || pci == null) return ctx.error('缺少 freq 或 pci 参数', 400);
			val = `${lc(rat)}:${freq},${pci}`;
		} else {
			return ctx.error('action 参数无效', 400);
		}
		let r = lock_apply(slot, 'cell', val);
		return ctx.json({
			success: r.ok,
			slot,
			rat,
			action,
			command: `unisoc-modem/lock apply cell "${val}"`,
			raw: r.out,
			error: r.error
		});
	}

	if (p == '/api/lockCellInfo' && ctx.method == 'GET') {
		let rat = normalize_rat(ctx.param_str('rat', ''));
		if (!rat) return ctx.error('rat 参数无效，只支持 LTE 或 NR', 400);
		let fresh = ctx.param_str('fresh', '0') == '1' || ctx.param_str('fresh', '') == 'true';
		let l = lock_get_json(slot, fresh);
		if (l) {
			let cells = parse_lock_cells_for_rat(l, rat);
			let disp = length(cells) > 0
				? join(' | ', map(cells, c => `${rat} freq=${c.freq}, pci=${c.pci}`))
				: '未锁小区';
			return ctx.json({ slot, rat, cells, display: disp, raw: l.cell || '' });
		}
		let pref = (rat == 'LTE') ? 12 : 16;
		let r = plat.send_at(`AT+SPFORCEFRQ=${pref},3`, slot, 6);
		let cells = parse_locked_cells(r.raw);
		let disp = length(cells) > 0
			? join(' | ', map(cells, c => `${rat} freq=${c.freq}, pci=${c.pci}`))
			: (r.raw != '' ? r.raw : '未锁小区');
		return ctx.json({ slot, rat, cells, display: disp, raw: r.raw });
	}

	if (p == '/api/unlockAllCell' && ctx.method == 'POST') {
		let r = lock_apply(slot, 'cell', 'off');
		return ctx.json({ success: r.ok, slot, error: r.error, results: [] });
	}

	if (p == '/api/neighborCellInfo' && ctx.method == 'GET') {
		let rat = normalize_rat(ctx.param_str('rat', ''));
		if (!rat) return ctx.error('rat 参数无效，只支持 LTE 或 NR', 400);
		let cmd = (rat == 'LTE') ? 'AT+SPENGMD=0,6,6' : 'AT+SPENGMD=0,14,2';
		let r = plat.send_at(cmd, slot, 6);
		let cells = (rat == 'LTE') ? parse_lte_neighbor(r.raw) : parse_nr_neighbor(r.raw);
		return ctx.json({ slot, cells });
	}

	if (p == '/api/currentCellInfo' && ctx.method == 'GET') {
		let lte060 = plat.send_at('AT+SPENGMD=0,6,0', slot, 5).raw;
		let lte006 = plat.send_at('AT+SPENGMD=0,0,6', slot, 5).raw;
		let nr0141 = plat.send_at('AT+SPENGMD=0,14,1', slot, 5).raw;
		let imsi_r = plat.send_at('AT+CIMI', slot, 4).raw;
		let ccid_r = plat.send_at('AT+CCID', slot, 4).raw;

		let imsi_cut = imsi_r || '';
		let imsi_ok = index(imsi_cut, 'OK');
		if (imsi_ok >= 0) imsi_cut = substr(imsi_cut, 0, imsi_ok);
		let imsi = trim(replace(imsi_cut, /[\r\n]/g, ' '));

		let ccid_cut = ccid_r || '';
		let ccid_ok = index(ccid_cut, 'OK');
		if (ccid_ok >= 0) ccid_cut = substr(ccid_cut, 0, ccid_ok);
		let ccid_col = index(ccid_cut, ':');
		if (ccid_col >= 0) ccid_cut = substr(ccid_cut, ccid_col + 1);
		let iccid = trim(replace(ccid_cut, /["\r\n]/g, ''));

		let lte = parse_serving_lte(lte060, lte006);
		let nr = parse_serving_nr(nr0141);
		let rat = null, net_mode = 'UNKNOWN';
		if (lte && !nr) { rat = 'LTE'; net_mode = 'LTE'; }
		else if (lte && nr) { rat = 'NR'; net_mode = 'NSA'; }
		else if (!lte && nr) { rat = 'NR'; net_mode = 'SA'; }

		let net_type = (net_mode == 'SA' || net_mode == 'NSA') ? '5G' : (net_mode == 'LTE' ? '4G' : 'UNKNOWN');
		return ctx.json({
			imsi,
			iccid,
			slot,
			rat,
			netType: net_type,
			netMode: net_mode,
			info: { lte, nr }
		});
	}

	if (p == '/api/sim_info' && ctx.method == 'GET') {
		return ctx.json(plat.get_sim_switch_info());
	}

	if (p == '/api/switch_sim' && ctx.method == 'POST') {
		let tgt = ctx.param_str('target', '');
		if (tgt == '') tgt = ctx.param_str('slot', '');
		if (tgt == '') return ctx.error('缺少 target 参数', 400);
		let r = plat.start_sim_switch(tgt);
		if (!r.ok) return ctx.json({ success: false, ok: false, error: r.error || '切卡失败' }, 400);
		return ctx.json({
			success: true,
			ok: true,
			id: r.id || '',
			state: r.state || 'running',
			unchanged: !!r.unchanged,
			target: r.target || tgt
		});
	}

	if (p == '/api/switch_sim_status' && ctx.method == 'GET') {
		let id = ctx.param_str('id', '');
		if (id == '') return ctx.error('缺少 id 参数', 400);
		let r = plat.get_sim_switch_status(id);
		return ctx.json({
			success: r.ok,
			ok: r.ok,
			id: r.id || id,
			state: r.state,
			error: r.error || ''
		});
	}

	if (p == '/api/reRunBootupAtActions' && ctx.method == 'POST') {
		let r = plat.run_lock_tool(['replay'], slot);
		return ctx.json({ result: r.ok ? 'success' : 'failed', success: r.ok });
	}

	return false;
};
