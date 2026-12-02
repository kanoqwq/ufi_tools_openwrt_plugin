// MD5 and SHA-256 helper: uses native ucode-mod-digest when installed,
// falling back seamlessly to pure ucode (RFC 1321 / FIPS 180-4) on firmwares without digest.so.
'use strict';

let native_digest = null;
try {
	native_digest = require('digest');
} catch (e) {
	native_digest = null;
}

function u32(x) {
	return x & 0xffffffff;
}

function rotr(x, n) {
	return u32(((x & 0xffffffff) >> n) | ((x & 0xffffffff) << (32 - n)));
}

function rotl(x, n) {
	return u32(((x & 0xffffffff) << n) | ((x & 0xffffffff) >> (32 - n)));
}

const SHA256_K = [
	0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
	0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
	0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
	0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
	0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
	0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
	0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
	0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];

export function sha256_pure(data) {
	let s = '' + data;
	let len = length(s);
	let bit_len = len * 8;
	let bytes = [];
	for (let i = 0; i < len; i++) push(bytes, ord(s, i));
	push(bytes, 0x80);
	while ((length(bytes) % 64) != 56) push(bytes, 0);
	// 64-bit big-endian bit length
	for (let i = 7; i >= 0; i--) push(bytes, (bit_len >> (i * 8)) & 0xff);

	let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
	let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
	let w = [];

	for (let off = 0; off < length(bytes); off += 64) {
		for (let i = 0; i < 16; i++) {
			let j = off + i * 4;
			w[i] = u32((bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3]);
		}
		for (let i = 16; i < 64; i++) {
			let s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >> 3);
			let s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >> 10);
			w[i] = u32(w[i - 16] + s0 + w[i - 7] + s1);
		}
		let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
		for (let i = 0; i < 64; i++) {
			let S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
			let ch = (e & f) ^ ((~e & 0xffffffff) & g);
			let t1 = u32(h + S1 + ch + SHA256_K[i] + w[i]);
			let S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
			let maj = (a & b) ^ (a & c) ^ (b & c);
			let t2 = u32(S0 + maj);
			h = g; g = f; f = e; e = u32(d + t1);
			d = c; c = b; b = a; a = u32(t1 + t2);
		}
		h0 = u32(h0 + a); h1 = u32(h1 + b); h2 = u32(h2 + c); h3 = u32(h3 + d);
		h4 = u32(h4 + e); h5 = u32(h5 + f); h6 = u32(h6 + g); h7 = u32(h7 + h);
	}
	return sprintf('%08x%08x%08x%08x%08x%08x%08x%08x', h0, h1, h2, h3, h4, h5, h6, h7);
};

const MD5_S = [
	7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
	5,  9, 14, 20, 5,  9, 14, 20, 5,  9, 14, 20, 5,  9, 14, 20,
	4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
	6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
];

const MD5_K = [
	0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
	0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
	0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
	0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
	0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
	0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
	0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
	0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391
];

function le32_hex(v) {
	return sprintf('%02x%02x%02x%02x', v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >> 24) & 0xff);
}

export function md5_pure(data) {
	let s = '' + data;
	let len = length(s);
	let bit_len = len * 8;
	let bytes = [];
	for (let i = 0; i < len; i++) push(bytes, ord(s, i));
	push(bytes, 0x80);
	while ((length(bytes) % 64) != 56) push(bytes, 0);
	for (let i = 0; i < 8; i++) push(bytes, (bit_len >> (i * 8)) & 0xff);

	let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
	let m = [];
	for (let off = 0; off < length(bytes); off += 64) {
		for (let i = 0; i < 16; i++) {
			let j = off + i * 4;
			m[i] = u32(bytes[j] | (bytes[j + 1] << 8) | (bytes[j + 2] << 16) | (bytes[j + 3] << 24));
		}
		let A = a0, B = b0, C = c0, D = d0;
		for (let i = 0; i < 64; i++) {
			let F, g;
			if (i < 16) { F = (B & C) | ((~B & 0xffffffff) & D); g = i; }
			else if (i < 32) { F = (D & B) | ((~D & 0xffffffff) & C); g = (5 * i + 1) % 16; }
			else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
			else { F = C ^ (B | (~D & 0xffffffff)); g = (7 * i) % 16; }
			F = u32(F + A + MD5_K[i] + m[g]);
			A = D; D = C; C = B;
			B = u32(B + rotl(F, MD5_S[i]));
		}
		a0 = u32(a0 + A); b0 = u32(b0 + B); c0 = u32(c0 + C); d0 = u32(d0 + D);
	}
	return le32_hex(a0) + le32_hex(b0) + le32_hex(c0) + le32_hex(d0);
};

export function md5(data) {
	return native_digest ? native_digest.md5(data) : md5_pure(data);
};

export function sha256(data) {
	return native_digest ? native_digest.sha256(data) : sha256_pure(data);
};
