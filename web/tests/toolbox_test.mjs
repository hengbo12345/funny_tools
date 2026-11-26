import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  tbUrlEncode,
  tbUrlDecode,
  tbBase64Encode,
  tbBase64Decode,
  tbBase52Encode,
  tbBase52Decode,
  tbJsonProcess,
  tbDecodeJwt,
  tbAsciiTable,
  tbAsciiLookup,
  StreamingMD5,
  tbMd5Text,
  tbDigestWebCrypto,
  tbDiffLines,
  tbDiffInline,
  tbGenerateUuidV4,
  tbGenerateUuidV7,
  tbGenerateNanoId,
  tbGenerateRandomHex,
  tbGenerateRandomBase64,
  tbParseTimestamp,
  tbConvertRadix,
  tbParseColor,
  tbExecRegexSync
} from '../toolbox/lib/algorithms.js';
import { createQrMatrix, detectQrMode } from '../toolbox/vendor/qrcode.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

let tmpDir = '';

before(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pv-toolbox-'));
});

after(async () => {
  if (tmpDir) {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('URL, Base64 (UTF-8 & >100KB chunked), Base52 round-trip', () => {
  const sample = '你好 World! a=1&b=测试/路径?x=100%';
  assert.equal(tbUrlDecode(tbUrlEncode(sample, 'component'), 'component'), sample);
  const uriSample = 'https://example.com/路径?q=你好 世界';
  assert.equal(tbUrlDecode(tbUrlEncode(uriSample, 'uri'), 'uri'), uriSample);

  assert.equal(tbBase64Decode(tbBase64Encode(sample, false), false), sample);
  const b64u = tbBase64Encode(sample, true);
  assert.doesNotMatch(b64u, /[+/=]/);
  assert.equal(tbBase64Decode(b64u, true), sample);

  // Large string > 100KB to verify chunked Base64 avoids call-stack overflow
  const huge = '密码安全测试-'.repeat(12000);
  assert.equal(tbBase64Decode(tbBase64Encode(huge)), huge);

  // Base52 exact round-trip including leading zero byte
  const b52Sample = '\x00\x00Hello 世界!';
  const b52 = tbBase52Encode(b52Sample);
  assert.match(b52, /^[a-zA-Z]+$/);
  assert.equal(b52.startsWith('aa'), true);
  assert.equal(tbBase52Decode(b52), b52Sample);
  assert.throws(() => tbBase52Decode('abc123'));
});

test('JSON formatter & validator with line/col error', () => {
  const pretty = tbJsonProcess('{"b":1,"a":[true,"中文"]}', 'pretty', 2);
  assert.equal(pretty.ok, true);
  assert.match(pretty.output, /\n  "a": \[/);

  const min = tbJsonProcess(pretty.output, 'min', 0);
  assert.equal(min.ok, true);
  assert.equal(min.output, '{"b":1,"a":[true,"中文"]}');

  const invalid = tbJsonProcess('{\n  "a": 1,\n  "b": bad\n}', 'pretty', 2);
  assert.equal(invalid.ok, false);
  assert.ok(invalid.error.length > 0);
});

test('JWT offline decoder: valid, expired, UTF-8 claims, malformed rejection', () => {
  const now = 1700000000000;
  const header = tbBase64Encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }), true);
  const payloadValid = tbBase64Encode(JSON.stringify({ sub: '42', name: '张三', exp: 1700003600 }), true);
  const resValid = tbDecodeJwt(`Bearer ${header}.${payloadValid}.sig123`, now);
  assert.equal(resValid.ok, true);
  assert.equal(resValid.timeStatus, 'valid');
  assert.equal(resValid.payload.name, '张三');
  assert.equal(resValid.verified, false);

  const payloadExpired = tbBase64Encode(JSON.stringify({ sub: '42', exp: 1699999000 }), true);
  const resExpired = tbDecodeJwt(`${header}.${payloadExpired}.sig123`, now);
  assert.equal(resExpired.ok, true);
  assert.equal(resExpired.timeStatus, 'expired');

  assert.equal(tbDecodeJwt('not.a.valid.jwt').ok, false);
  assert.equal(tbDecodeJwt('badbase64.bad.sig').ok, false);
});

test('StreamingMD5 matches RFC 1321 vectors across arbitrary chunk boundaries + WebCrypto SHA', async () => {
  assert.equal(tbMd5Text(''), 'd41d8cd98f00b204e9800998ecf8427e');
  assert.equal(tbMd5Text('abc'), '900150983cd24fb0d6963f7d28e17f72');
  assert.equal(
    tbMd5Text('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'),
    'd174ab98d277d9f5a5611c2c9f419d9f'
  );

  // Chunked streaming across odd sizes (1, 7, 63, 64, 65 bytes)
  const payload = new TextEncoder().encode('The quick brown fox jumps over the lazy dog 0123456789!@#'.repeat(15));
  const full = new StreamingMD5().update(payload).digestHex();
  const stream = new StreamingMD5();
  const sizes = [1, 7, 63, 64, 65, 13, 100];
  let off = 0;
  let si = 0;
  while (off < payload.length) {
    const step = sizes[si % sizes.length];
    si += 1;
    const end = Math.min(off + step, payload.length);
    stream.update(payload.subarray(off, end));
    off = end;
  }
  assert.equal(stream.digestHex(), full);

  const sha256 = await tbDigestWebCrypto('SHA-256', new TextEncoder().encode('abc'));
  assert.equal(sha256.ok, true);
  assert.equal(sha256.hex, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('Diff line & inline, ASCII lookup & filter', () => {
  const diff = tbDiffLines('line1\nport: 8080\nline3', 'line1\nport: 9090\nline3\nline4');
  assert.equal(diff.stats.unchanged, 2);
  assert.equal(diff.stats.removed, 1);
  assert.equal(diff.stats.added, 2);

  const inline = tbDiffInline('port: 8080', 'port: 9090');
  assert.ok(inline.oldSegs.some((s) => s.type === 'del' && s.text === '8080'));
  assert.ok(inline.newSegs.some((s) => s.type === 'add' && s.text === '9090'));

  const asciiA = tbAsciiLookup('0x41');
  assert.equal(asciiA.ok, true);
  assert.equal(asciiA.code, 65);
  assert.equal(tbAsciiTable('digit', '').length, 10);
  assert.equal(tbAsciiTable('letter', '').length, 52);
});

test('UUID v4/v7, NanoID, Random Hex/Base64, Timestamp, Radix, Color, Regex, QR', () => {
  const u4 = tbGenerateUuidV4();
  assert.match(u4, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

  const u7a = tbGenerateUuidV7(1700000000000);
  const u7b = tbGenerateUuidV7(1700000005000);
  assert.match(u7a, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.ok(u7b > u7a);

  assert.equal(tbGenerateNanoId(21).length, 21);
  assert.equal(tbGenerateRandomHex(16).length, 32);
  assert.ok(tbGenerateRandomBase64(24, true).length >= 32);

  const ts = tbParseTimestamp('1700000000');
  assert.equal(ts.ok, true);
  assert.equal(ts.ms, 1700000000000);
  assert.equal(ts.iso, '2023-11-14T22:13:20.000Z');

  const rad = tbConvertRadix('0xFF', 10);
  assert.equal(rad.ok, true);
  assert.equal(rad.dec, '255');
  assert.equal(rad.bin, '11111111');
  assert.equal(rad.oct, '377');

  const col = tbParseColor('#0e7a5f');
  assert.equal(col.ok, true);
  assert.equal(col.rgb, 'rgb(14, 122, 95)');
  assert.ok(col.contrastWhite > 4.5);

  const reRes = tbExecRegexSync('(\\w+)=(\\d+)', 'g', 'a=1 b=22', '$1:$2');
  assert.equal(reRes.ok, true);
  assert.equal(reRes.matches.length, 2);
  assert.equal(reRes.replaced, 'a:1 b:22');

  assert.equal(detectQrMode('123456'), 'Numeric');
  assert.equal(detectQrMode('HELLO WORLD'), 'Alphanumeric');
  assert.equal(detectQrMode('你好'), 'Byte');
  const qr = createQrMatrix('https://example.com/?q=测试', 'Byte', 'M');
  assert.ok(qr.moduleCount >= 21);
});

test('Bundled single-file dist/toolbox.html syntax & static security audit', async () => {
  const outPath = path.join(tmpDir, 'toolbox-test.html');
  execFileSync('go', ['run', './cmd/buildweb', '-target', 'toolbox', '-out', outPath], {
    cwd: REPO_ROOT,
    stdio: 'pipe'
  });

  const html = await fs.readFile(outPath, 'utf8');
  assert.match(html, /http-equiv="Content-Security-Policy"/);
  assert.match(html, /default-src 'none'/);
  assert.match(html, /\.\/passportvault\.html/);

  const scriptMatches = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scriptMatches.length, 2);
  for (const m of scriptMatches) {
    new vm.Script(m[1]);
  }
});
