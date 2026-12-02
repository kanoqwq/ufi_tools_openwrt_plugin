#!/usr/bin/ucode
// Unit tests for UFI-TOOLS OpenWrt ucode modules (auth, cellular, proxy, sms, config, platform).
'use strict';

import * as fs from 'fs';
import * as auth from 'ufi_tools.auth';
import * as hash from 'ufi_tools.hash';
import * as cell from 'ufi_tools.cellular';
import * as proxy from 'ufi_tools.proxy';
import * as sms from 'ufi_tools.sms';
import * as cfg from 'ufi_tools.config';
import * as plat from 'ufi_tools.platform';
import * as http from 'ufi_tools.http';

let passed = 0, failed = 0;

function assert_eq(name, actual, expected) {
	if (actual === expected) {
		passed++;
	} else {
		failed++;
		warn(`FAIL [${name}]: expected=${sprintf('%J', expected)} actual=${sprintf('%J', actual)}\n`);
	}
}

function assert_true(name, cond) {
	assert_eq(name, !!cond, true);
}

// 1. Auth: HMAC-MD5 + split SHA-256 signature verification
{
	let raw = 'minikanoGET/api/baseDeviceInfo1757200000000';
	let sig = auth.compute_kano_sign(auth.REQUEST_SECRET_KEY, raw);
	assert_eq('kano_sign length', length(sig), 64);
	// Cross-checked deterministic vector against Kotlin KanoUtils.HmacSignature:
	assert_eq('kano_sign matches Kotlin reference', sig, 'fea08c099884a6b138837838d971d6a3781caa94fc6a3a7fa267a3e2e7c2a36c');
	// Verify pure-ucode MD5 and SHA-256 fallback match standard RFC/FIPS vectors bit-for-bit:
	assert_eq('md5_pure empty', hash.md5_pure(''), 'd41d8cd98f00b204e9800998ecf8427e');
	assert_eq('md5_pure abc', hash.md5_pure('abc'), '900150983cd24fb0d6963f7d28e17f72');
	assert_eq('md5_pure matches native', hash.md5_pure(raw), hash.md5(raw));
	assert_eq('sha256_pure empty', hash.sha256_pure(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
	assert_eq('sha256_pure admin', hash.sha256_pure('admin'), '8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918');
	assert_eq('sha256_pure matches native', hash.sha256_pure(raw), hash.sha256(raw));
	assert_true('whitelist exact /api/version_info', auth.is_whitelisted('/api/version_info'));
	assert_true('whitelist prefix /api/uploads/a.png', auth.is_whitelisted('/api/uploads/a.png'));
	assert_eq('non-whitelist /api/root_shell', auth.is_whitelisted('/api/root_shell'), false);
	assert_true('constant_time_eq match', auth.constant_time_eq('abc', 'ABC'));
	assert_eq('constant_time_eq diff', auth.constant_time_eq('abc', 'abd'), false);
}

// 2. HTTP path normalization & query parsing
{
	assert_eq('normalize_path traversal', http.normalize_path('/api/uploads/../../etc/passwd'), '/etc/passwd');
	assert_eq('normalize_leading_slashes', http.normalize_leading_slashes('///api/proxy/--https://example.com'), '/api/proxy/--https://example.com');
	let q = http.parse_query('command=AT%2BCSQ&slot=1');
	assert_eq('parse_query command', q.command, 'AT+CSQ');
	assert_eq('parse_query slot', q.slot, '1');
}

// 3. Cellular: LTE & NR band bitmask codecs + cell lock + SPENGMD parsers
{
	assert_eq('LTE lock bands 1,3,5,8,41', cell.build_lte_band_cmd([1, 3, 5, 8, 41]), 'AT+SPLBAND=1,0,256,0,149,0');
	assert_eq('LTE parse roundtrip', join(',', cell.parse_lte_bands('+SPLBAND: 0,256,0,149,0\r\nOK')), '1,3,5,8,41');
	assert_eq('NR lock bands 1,28,41,78', cell.build_nr_band_cmd([1, 28, 41, 78]), 'AT+SPLBAND=2,513,0,272,0');
	assert_eq('NR parse roundtrip', join(',', cell.parse_nr_bands('+SPLBAND: 513,0,272,0\r\nOK')), '1,28,41,78');
	let lcells = cell.parse_locked_cells('+SPFORCEFRQ: 16,3,627264,393\r\nOK');
	assert_eq('parse_locked_cells count', length(lcells), 1);
	assert_eq('parse_locked_cells freq', lcells[0].freq, 627264);
	assert_eq('parse_locked_cells pci', lcells[0].pci, 393);
	assert_eq('clean_at_result', cell.clean_at_result('+CSQ: 24,99\r\nOK\r\n'), '+CSQ: 24,99 OK');

	// Verify AT+SPENGMD=0,1,0 hard guard
	let blocked = plat.send_at('AT+SPENGMD=0,1,0', 0, 2);
	assert_eq('AT+SPENGMD=0,1,0 blocked', blocked.ok, false);
}

// 4. Proxy: SSRF private IP & forbidden host protection
{
	assert_true('private 127.0.0.1', proxy.is_private_ip('127.0.0.1'));
	assert_true('private 10.0.0.1', proxy.is_private_ip('10.0.0.1'));
	assert_true('private 192.168.1.1', proxy.is_private_ip('192.168.1.1'));
	assert_true('private 172.16.5.1', proxy.is_private_ip('172.16.5.1'));
	assert_true('private ::1', proxy.is_private_ip('::1'));
	assert_eq('public 8.8.8.8', proxy.is_private_ip('8.8.8.8'), false);
	assert_true('forbidden ufi.ztedevice.com', proxy.is_forbidden_url('http://ufi.ztedevice.com/goform/test'));
	assert_true('forbidden 192.168.0.1', proxy.is_forbidden_url('http://192.168.0.1/index.html'));
}

// 5. SMS blacklist & token strength
{
	let st = { sms_blacklist_phone: "10086\n1069", sms_blacklist_keywords: "广告\n退订" };
	assert_true('blacklist phone hit', sms.is_blacklisted('10086', 'hello', st));
	assert_true('blacklist kw hit', sms.is_blacklisted('13800138000', '限时广告优惠', st));
	assert_eq('blacklist clean', sms.is_blacklisted('13800138000', '验证码 123456', st), false);
	assert_true('weak token admin', cfg.is_weak_token('admin'));
	assert_true('weak token digits only', cfg.is_weak_token('12345678'));
	assert_eq('strong token', cfg.is_weak_token('UfiOpenWrt2026'), false);
}

// 6. Billing cycle computation (including Feb clamp for settlement_day=31)
{
	let ts = timelocal({ year: 2026, mon: 2, mday: 15, hour: 12, min: 0, sec: 0 });
	let cyc = plat.compute_billing_cycle(31, ts);
	assert_eq('billing cycle start Jan 31', cyc.start, '2026-01-31');
	assert_eq('billing cycle end Feb 27', cyc.end, '2026-02-27');
}

// 7. Thermal sensor filtering (exclude wcn/usb/chg/case-estimators/battery/disabled/out-of-range)
{
	let troot = `/tmp/ufi-thm-test-${time()}`;
	let base = `${troot}/sys/class/thermal`;
	system(`mkdir -p ${base}`);
	let fixtures = [
		['thermal_zone0', 'soc-thmzone', '42500', 'enabled'],
		['thermal_zone1', 'core0-thmzone', '44000', 'enabled'],
		['thermal_zone2', 'board-thmzone', '36000', 'enabled'],
		['thermal_zone3', 'pa-thmzone', '55000', 'enabled'],
		['thermal_zone4', 'wcn-thmzone', '60000', 'enabled'],
		['thermal_zone5', 'usb-thmzone', '60000', 'enabled'],
		['thermal_zone6', 'chg-thmzone', '51000', 'enabled'],
		['thermal_zone7', 'bkchg-thmzone', '52000', 'enabled'],
		['thermal_zone8', 'front-thmzone', '48000', 'enabled'],
		['thermal_zone9', 'back-thmzone', '49000', 'enabled'],
		['thermal_zone10', 'frame-thmzone', '50000', 'enabled'],
		['thermal_zone11', 'skin-thmzone', '47000', 'enabled'],
		['thermal_zone12', 'u30pro-battery', '31000', 'enabled'],
		['thermal_zone13', 'nr-thmzone', '0', 'enabled'],
		['thermal_zone14', 'mm-thmzone', '125000', 'enabled'],
		['thermal_zone15', 'gpu-thmzone', '70000', 'disabled']
	];
	for (let f in fixtures) {
		fs.mkdir(`${base}/${f[0]}`, 0o755);
		fs.writefile(`${base}/${f[0]}/type`, f[1] + '\n');
		fs.writefile(`${base}/${f[0]}/temp`, f[2] + '\n');
		fs.writefile(`${base}/${f[0]}/mode`, f[3] + '\n');
	}
	let r = plat.read_thermal_zones(troot);
	system(`rm -rf ${troot}`);
	// Headline cpu_temp must be max of CPU/SoC sensors (44000), NOT pa-thmzone (55000) or wcn/usb (60000)
	assert_eq('thermal cpu_temp prefers CPU/SoC max', r.max, 44000);
	assert_eq('thermal filtered zone count', length(r.zones), 4);
	let kept = map(r.zones, z => z.type);
	assert_true('thermal keeps soc-thmzone', 'soc-thmzone' in kept);
	assert_true('thermal keeps core0-thmzone', 'core0-thmzone' in kept);
	assert_true('thermal keeps board-thmzone', 'board-thmzone' in kept);
	assert_true('thermal keeps pa-thmzone', 'pa-thmzone' in kept);
	assert_eq('thermal drops wcn-thmzone', 'wcn-thmzone' in kept, false);
	assert_eq('thermal drops usb-thmzone', 'usb-thmzone' in kept, false);
	assert_eq('thermal drops frame-thmzone', 'frame-thmzone' in kept, false);
	assert_eq('thermal drops u30pro-battery', 'u30pro-battery' in kept, false);
	assert_eq('thermal drops 0mC dead zone', 'nr-thmzone' in kept, false);
	assert_eq('thermal drops >=120C zone', 'mm-thmzone' in kept, false);
	assert_eq('thermal drops disabled zone', 'gpu-thmzone' in kept, false);
}

print(`ucode tests: ${passed} passed, ${failed} failed\n`);
exit(failed > 0 ? 1 : 0);
