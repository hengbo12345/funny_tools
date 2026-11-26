const tbEncoder = new TextEncoder();
const tbDecoderFatal = new TextDecoder('utf-8', { fatal: true });

/* ---------- URL ---------- */
export function tbUrlEncode(str, mode = 'component') {
  return mode === 'uri' ? encodeURI(str) : encodeURIComponent(str);
}

export function tbUrlDecode(str, mode = 'component') {
  return mode === 'uri' ? decodeURI(str) : decodeURIComponent(str);
}

/* ---------- Base64 (UTF-8 safe, chunked) ---------- */
export function tbBytesToBase64(bytes, urlSafe = false) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const chunk = 0x2000;
  let bin = '';
  for (let i = 0; i < u8.length; i += chunk) {
    const slice = u8.subarray(i, Math.min(i + chunk, u8.length));
    bin += String.fromCharCode.apply(null, slice);
  }
  const b64 = btoa(bin);
  if (!urlSafe) return b64;
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function tbBase64ToBytes(b64, urlSafe = false) {
  let clean = (b64 || '').replace(/\s+/g, '');
  if (urlSafe || clean.indexOf('-') !== -1 || clean.indexOf('_') !== -1) {
    clean = clean.replace(/-/g, '+').replace(/_/g, '/');
    while (clean.length % 4 !== 0) {
      clean += '=';
    }
  }
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export function tbBase64Encode(str, urlSafe = false) {
  return tbBytesToBase64(tbEncoder.encode(str), urlSafe);
}

export function tbBase64Decode(b64, urlSafe = false) {
  const bytes = tbBase64ToBytes(b64, urlSafe);
  return tbDecoderFatal.decode(bytes);
}

/* ---------- Base52 (exact webtools.html compatibility) ---------- */
export const TB_B52_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const TB_B52_MAX_BYTES = 65536;

export function tbBase52Encode(str) {
  const bytes = tbEncoder.encode(str);
  if (bytes.length === 0) return '';
  if (bytes.length > TB_B52_MAX_BYTES) {
    throw new Error('输入超过 Base52 安全上限（64 KB），请改用 Base64');
  }
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros += 1;
  let n = 0n;
  for (let i = 0; i < bytes.length; i += 1) {
    n = n * 256n + BigInt(bytes[i]);
  }
  let out = '';
  while (n > 0n) {
    out = TB_B52_ALPHABET[Number(n % 52n)] + out;
    n = n / 52n;
  }
  return TB_B52_ALPHABET[0].repeat(zeros) + out;
}

export function tbBase52Decode(s) {
  const clean = (s || '').replace(/\s+/g, '');
  if (clean === '') return '';
  if (clean.length > TB_B52_MAX_BYTES * 2) {
    throw new Error('输入超过 Base52 安全上限');
  }
  for (let j = 0; j < clean.length; j += 1) {
    if (TB_B52_ALPHABET.indexOf(clean[j]) === -1) {
      throw new Error(`包含字符表以外的字符：${clean[j]}`);
    }
  }
  let zeros = 0;
  while (zeros < clean.length && clean[zeros] === TB_B52_ALPHABET[0]) zeros += 1;
  let n = 0n;
  for (let k = 0; k < clean.length; k += 1) {
    n = n * 52n + BigInt(TB_B52_ALPHABET.indexOf(clean[k]));
  }
  const body = [];
  while (n > 0n) {
    body.unshift(Number(n % 256n));
    n = n / 256n;
  }
  const bytes = new Uint8Array(zeros + body.length);
  bytes.set(body, zeros);
  return tbDecoderFatal.decode(bytes);
}

/* ---------- JSON ---------- */
export function tbJsonProcess(raw, mode = 'pretty', indent = 2) {
  if (!raw || raw.trim() === '') {
    return { ok: false, output: '', summary: '', error: '输入为空。', line: null, col: null };
  }
  try {
    const obj = JSON.parse(raw);
    const kind = Array.isArray(obj)
      ? `数组（${obj.length} 项）`
      : (typeof obj === 'object' && obj !== null ? `对象（${Object.keys(obj).length} 个键）` : typeof obj);
    if (mode === 'validate') {
      return {
        ok: true,
        output: '',
        summary: `合法 JSON · 顶层类型：${kind} · ${raw.length} 字符`,
        error: null,
        line: null,
        col: null
      };
    }
    const output = mode === 'min' ? JSON.stringify(obj) : JSON.stringify(obj, null, indent);
    return {
      ok: true,
      output,
      summary: `合法 JSON，已${mode === 'min' ? '压缩' : '格式化'} · 输入 ${raw.length} → 输出 ${output.length} 字符`,
      error: null,
      line: null,
      col: null
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const m = /position\s+(\d+)/i.exec(msg);
    let line = null;
    let col = null;
    if (m) {
      const pos = parseInt(m[1], 10);
      const upto = raw.slice(0, pos);
      line = upto.split('\n').length;
      col = pos - upto.lastIndexOf('\n');
    }
    return {
      ok: false,
      output: '',
      summary: '',
      error: msg,
      line,
      col
    };
  }
}

/* ---------- JWT Offline Decoder ---------- */
export function tbDecodeJwt(token, nowMs = Date.now()) {
  const clean = (token || '').trim().replace(/^Bearer\s+/i, '');
  if (!clean) {
    return { ok: false, error: '请输入 JWT Token' };
  }
  const parts = clean.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1]) {
    return { ok: false, error: 'JWT 格式不正确（应由 header.payload.signature 三段以点分隔）' };
  }
  let header;
  let payload;
  try {
    header = JSON.parse(tbBase64Decode(parts[0], true));
  } catch {
    return { ok: false, error: 'JWT Header 不是合法的 Base64URL + UTF-8 JSON' };
  }
  try {
    payload = JSON.parse(tbBase64Decode(parts[1], true));
  } catch {
    return { ok: false, error: 'JWT Payload 不是合法的 Base64URL + UTF-8 JSON' };
  }

  const nowSec = Math.floor(nowMs / 1000);
  let timeStatus = 'noExp';
  if (typeof payload.exp === 'number') {
    if (payload.exp <= nowSec) {
      timeStatus = 'expired';
    } else if (typeof payload.nbf === 'number' && payload.nbf > nowSec) {
      timeStatus = 'notYetValid';
    } else {
      timeStatus = 'valid';
    }
  } else if (typeof payload.nbf === 'number' && payload.nbf > nowSec) {
    timeStatus = 'notYetValid';
  }

  const timeClaims = [];
  for (const key of ['iat', 'nbf', 'exp', 'auth_time']) {
    if (typeof payload[key] === 'number' && Number.isFinite(payload[key])) {
      const d = new Date(payload[key] * 1000);
      timeClaims.push({
        claim: key,
        unix: payload[key],
        iso: Number.isNaN(d.getTime()) ? String(payload[key]) : d.toISOString(),
        local: Number.isNaN(d.getTime()) ? String(payload[key]) : d.toLocaleString('zh-CN', { hour12: false })
      });
    }
  }

  return {
    ok: true,
    header,
    payload,
    headerPretty: JSON.stringify(header, null, 2),
    payloadPretty: JSON.stringify(payload, null, 2),
    signature: parts[2],
    timeStatus,
    timeClaims,
    verified: false
  };
}

/* ---------- ASCII ---------- */
const TB_ASCII_CTRL = [
  'NUL 空字符', 'SOH 标题开始', 'STX 正文开始', 'ETX 正文结束',
  'EOT 传输结束', 'ENQ 请求', 'ACK 确认', 'BEL 响铃',
  'BS 退格', 'HT 水平制表 Tab', 'LF 换行', 'VT 垂直制表',
  'FF 换页', 'CR 回车', 'SO 移出', 'SI 移入',
  'DLE 数据链路转义', 'DC1 设备控制 1', 'DC2 设备控制 2', 'DC3 设备控制 3',
  'DC4 设备控制 4', 'NAK 否认', 'SYN 同步空闲', 'ETB 传输块结束',
  'CAN 取消', 'EM 介质结束', 'SUB 替换', 'ESC 转义',
  'FS 文件分隔符', 'GS 组分隔符', 'RS 记录分隔符', 'US 单元分隔符'
];

export function tbAsciiName(code) {
  if (code < 32) return TB_ASCII_CTRL[code];
  if (code === 32) return 'Space 空格';
  if (code === 127) return 'DEL 删除';
  const ch = String.fromCharCode(code);
  if (code >= 48 && code <= 57) return `数字 ${ch}`;
  if (code >= 65 && code <= 90) return `大写字母 ${ch}`;
  if (code >= 97 && code <= 122) return `小写字母 ${ch}`;
  return `符号 ${ch}`;
}

export function tbAsciiDisplay(code) {
  if (code < 32) return TB_ASCII_CTRL[code].split(' ')[0];
  if (code === 32) return '(空格)';
  if (code === 127) return 'DEL';
  return String.fromCharCode(code);
}

export function tbAsciiTable(filter = 'all', search = '') {
  const q = (search || '').trim().toLowerCase();
  const rows = [];
  for (let code = 0; code <= 127; code += 1) {
    if (filter === 'printable' && !(code >= 32 && code <= 126)) continue;
    if (filter === 'control' && !(code < 32 || code === 127)) continue;
    if (filter === 'digit' && !(code >= 48 && code <= 57)) continue;
    if (filter === 'letter' && !((code >= 65 && code <= 90) || (code >= 97 && code <= 122))) continue;
    const name = tbAsciiName(code);
    const display = tbAsciiDisplay(code);
    if (q && !name.toLowerCase().includes(q) && !display.toLowerCase().includes(q) && !String(code).includes(q)) {
      continue;
    }
    rows.push({
      dec: code,
      hex: '0x' + code.toString(16).toUpperCase().padStart(2, '0'),
      oct: '0' + code.toString(8).padStart(3, '0'),
      display,
      name
    });
  }
  return rows;
}

export function tbAsciiLookup(raw) {
  const q = (raw || '').trim();
  if (q === '') return { ok: false, empty: true };
  let code = null;
  let notice = '';
  const chars = [...q];
  if (/^0x[0-9a-fA-F]+$/i.test(q)) {
    code = parseInt(q, 16);
  } else if (/^0[0-7]+$/.test(q) && q.length > 1) {
    code = parseInt(q, 8);
  } else if (/^\d+$/.test(q)) {
    code = parseInt(q, 10);
  } else if (chars.length === 1) {
    code = q.codePointAt(0);
  } else if (chars.length > 1 && q.length <= 4) {
    notice = `一次查一个字符；多字符时已取第一个字符「${chars[0]}」。`;
    code = q.codePointAt(0);
  }
  if (code === null || Number.isNaN(code) || code < 0 || code > 0x10FFFF) {
    return { ok: false, empty: false, error: '无法识别输入，请输入单个字符、十进制、0x 十六进制或八进制。' };
  }
  if (code > 127 && !notice) {
    notice = `该字符编码为 ${code}，已超出 ASCII 范围（0–127），以下按 Unicode 码点展示。`;
  }
  const ch = String.fromCodePoint(code);
  return {
    ok: true,
    notice,
    code,
    cells: [
      ['字符', code <= 127 ? tbAsciiDisplay(code) : ch],
      ['十进制 Dec', String(code)],
      ['十六进制 Hex', '0x' + code.toString(16).toUpperCase().padStart(2, '0')],
      ['八进制 Oct', '0' + code.toString(8)],
      ['二进制 Bin', code.toString(2).padStart(8, '0')],
      ['名称 / 说明', code <= 127 ? tbAsciiName(code) : '非 ASCII 字符'],
      ['HTML 实体', `&#${code};`],
      ['URL 编码', encodeURIComponent(ch)]
    ]
  };
}

/* ---------- Streaming RFC 1321 MD5 + WebCrypto SHA ---------- */
const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
];
const MD5_K = new Uint32Array(64);
for (let ki = 0; ki < 64; ki += 1) {
  MD5_K[ki] = Math.floor(Math.abs(Math.sin(ki + 1)) * 4294967296) >>> 0;
}

function md5Rol(x, c) {
  return ((x << c) | (x >>> (32 - c))) >>> 0;
}

export class StreamingMD5 {
  constructor() {
    this.a0 = 0x67452301;
    this.b0 = 0xefcdab89;
    this.c0 = 0x98badcfe;
    this.d0 = 0x10325476;
    this.buf = new Uint8Array(64);
    this.bufLen = 0;
    this.totalBytes = 0;
    this.m = new Uint32Array(16);
  }

  _processBlock(block, offset) {
    const m = this.m;
    for (let j = 0; j < 16; j += 1) {
      const p = offset + j * 4;
      m[j] = (block[p] | (block[p + 1] << 8) | (block[p + 2] << 16) | (block[p + 3] << 24)) >>> 0;
    }
    let A = this.a0;
    let B = this.b0;
    let C = this.c0;
    let D = this.d0;

    for (let i = 0; i < 64; i += 1) {
      let F;
      let g;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      F = (F + A + MD5_K[i] + m[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + md5Rol(F, MD5_S[i])) >>> 0;
    }

    this.a0 = (this.a0 + A) >>> 0;
    this.b0 = (this.b0 + B) >>> 0;
    this.c0 = (this.c0 + C) >>> 0;
    this.d0 = (this.d0 + D) >>> 0;
  }

  update(chunk) {
    const data = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
    const len = data.length;
    if (len === 0) return this;
    this.totalBytes += len;
    let offset = 0;

    if (this.bufLen > 0) {
      const needed = 64 - this.bufLen;
      if (len < needed) {
        this.buf.set(data, this.bufLen);
        this.bufLen += len;
        return this;
      }
      this.buf.set(data.subarray(0, needed), this.bufLen);
      this._processBlock(this.buf, 0);
      this.bufLen = 0;
      offset = needed;
    }

    while (offset + 64 <= len) {
      this._processBlock(data, offset);
      offset += 64;
    }

    if (offset < len) {
      const rem = len - offset;
      this.buf.set(data.subarray(offset), 0);
      this.bufLen = rem;
    }
    return this;
  }

  digestHex() {
    const tailLen = this.bufLen;
    const total = this.totalBytes;
    const padBlocks = tailLen >= 56 ? 2 : 1;
    const pad = new Uint8Array(padBlocks * 64);
    pad.set(this.buf.subarray(0, tailLen), 0);
    pad[tailLen] = 0x80;

    const bitLo = (total * 8) >>> 0;
    const bitHi = Math.floor(total / 536870912) >>> 0;
    const dv = new DataView(pad.buffer);
    dv.setUint32(pad.length - 8, bitLo, true);
    dv.setUint32(pad.length - 4, bitHi, true);

    for (let off = 0; off < pad.length; off += 64) {
      this._processBlock(pad, off);
    }

    const hexLE = (x) => {
      let s = '';
      for (let b = 0; b < 4; b += 1) {
        s += ((x >>> (b * 8)) & 0xff).toString(16).padStart(2, '0');
      }
      return s;
    };
    return hexLE(this.a0) + hexLE(this.b0) + hexLE(this.c0) + hexLE(this.d0);
  }
}

export function tbMd5Bytes(input) {
  const ctx = new StreamingMD5();
  ctx.update(input);
  return ctx.digestHex();
}

export function tbMd5Text(str) {
  return tbMd5Bytes(tbEncoder.encode(str));
}

export async function tbDigestWebCrypto(alg, buffer) {
  if (!(globalThis.crypto && globalThis.crypto.subtle)) {
    return { ok: false, error: '当前环境不支持 WebCrypto（需安全上下文）' };
  }
  try {
    const hashBuf = await globalThis.crypto.subtle.digest(alg, buffer);
    const bytes = new Uint8Array(hashBuf);
    let hex = '';
    for (let i = 0; i < bytes.length; i += 1) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return { ok: true, hex };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/* ---------- Text Diff (Line + Inline) ---------- */
export function tbDiffLines(oldText, newText) {
  const a = (oldText || '').split(/\r?\n/);
  const b = (newText || '').split(/\r?\n/);
  if (oldText === newText) {
    return {
      rows: a.map((text, idx) => ({ type: 'equal', oldLine: idx + 1, newLine: idx + 1, text })),
      stats: { added: 0, removed: 0, unchanged: a.length }
    };
  }

  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const rows = [];
  for (let i = 0; i < prefix; i += 1) {
    rows.push({ type: 'equal', oldLine: i + 1, newLine: i + 1, text: a[i] });
  }

  const midA = a.slice(prefix, a.length - suffix);
  const midB = b.slice(prefix, b.length - suffix);

  if (midA.length * midB.length > 250000) {
    // Safe fallback for very large inputs to avoid quadratic memory/time spikes
    for (let i = 0; i < midA.length; i += 1) {
      rows.push({ type: 'del', oldLine: prefix + i + 1, newLine: null, text: midA[i] });
    }
    for (let j = 0; j < midB.length; j += 1) {
      rows.push({ type: 'add', oldLine: null, newLine: prefix + j + 1, text: midB[j] });
    }
  } else {
    const m = midA.length;
    const n = midB.length;
    const dp = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
    for (let i = m - 1; i >= 0; i -= 1) {
      for (let j = n - 1; j >= 0; j -= 1) {
        if (midA[i] === midB[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
        }
      }
    }
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midA[i] === midB[j]) {
        rows.push({ type: 'equal', oldLine: prefix + i + 1, newLine: prefix + j + 1, text: midA[i] });
        i += 1;
        j += 1;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        rows.push({ type: 'del', oldLine: prefix + i + 1, newLine: null, text: midA[i] });
        i += 1;
      } else {
        rows.push({ type: 'add', oldLine: null, newLine: prefix + j + 1, text: midB[j] });
        j += 1;
      }
    }
    while (i < m) {
      rows.push({ type: 'del', oldLine: prefix + i + 1, newLine: null, text: midA[i] });
      i += 1;
    }
    while (j < n) {
      rows.push({ type: 'add', oldLine: null, newLine: prefix + j + 1, text: midB[j] });
      j += 1;
    }
  }

  for (let k = 0; k < suffix; k += 1) {
    const oldIdx = a.length - suffix + k;
    const newIdx = b.length - suffix + k;
    rows.push({ type: 'equal', oldLine: oldIdx + 1, newLine: newIdx + 1, text: a[oldIdx] });
  }

  let added = 0;
  let removed = 0;
  let unchanged = 0;
  for (let r = 0; r < rows.length; r += 1) {
    if (rows[r].type === 'add') added += 1;
    else if (rows[r].type === 'del') removed += 1;
    else unchanged += 1;
  }
  return { rows, stats: { added, removed, unchanged } };
}

export function tbDiffInline(oldLine, newLine) {
  const a = (oldLine || '').match(/(\s+|\w+|[^\s\w])/g) || [];
  const b = (newLine || '').match(/(\s+|\w+|[^\s\w])/g) || [];
  if (a.length * b.length > 40000) {
    return {
      oldSegs: [{ type: 'del', text: oldLine || '' }],
      newSegs: [{ type: 'add', text: newLine || '' }]
    };
  }
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j]
        ? dp[i + 1][j + 1] + 1
        : (dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1]);
    }
  }
  const oldSegs = [];
  const newSegs = [];
  const pushSeg = (arr, type, text) => {
    if (arr.length > 0 && arr[arr.length - 1].type === type) {
      arr[arr.length - 1].text += text;
    } else {
      arr.push({ type, text });
    }
  };

  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      pushSeg(oldSegs, 'equal', a[i]);
      pushSeg(newSegs, 'equal', b[j]);
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      pushSeg(oldSegs, 'del', a[i]);
      i += 1;
    } else {
      pushSeg(newSegs, 'add', b[j]);
      j += 1;
    }
  }
  while (i < m) {
    pushSeg(oldSegs, 'del', a[i]);
    i += 1;
  }
  while (j < n) {
    pushSeg(newSegs, 'add', b[j]);
    j += 1;
  }
  return { oldSegs, newSegs };
}

/* ---------- UUID / NanoID / Random IDs ---------- */
function tbUnbiasedIndex(max) {
  if (max <= 1) return 0;
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  while (true) {
    globalThis.crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % max;
  }
}

export function tbGenerateUuidV4() {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  let hex = '';
  for (let i = 0; i < 16; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function tbGenerateUuidV7(nowMs = Date.now()) {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  const ts = Math.max(0, Math.floor(nowMs));
  const hi = Math.floor(ts / 0x100000000);
  const lo = ts >>> 0;
  bytes[0] = (hi >>> 8) & 0xff;
  bytes[1] = hi & 0xff;
  bytes[2] = (lo >>> 24) & 0xff;
  bytes[3] = (lo >>> 16) & 0xff;
  bytes[4] = (lo >>> 8) & 0xff;
  bytes[5] = lo & 0xff;
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  let hex = '';
  for (let i = 0; i < 16; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function tbGenerateNanoId(length = 21, alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz-') {
  const len = Math.max(4, Math.min(128, Number(length) || 21));
  if (!alphabet || alphabet.length < 2) {
    throw new Error('NanoID 字符表至少需要 2 个字符');
  }
  let out = '';
  for (let i = 0; i < len; i += 1) {
    out += alphabet[tbUnbiasedIndex(alphabet.length)];
  }
  return out;
}

export function tbGenerateRandomHex(byteLen = 16) {
  const n = Math.max(4, Math.min(64, Number(byteLen) || 16));
  const bytes = new Uint8Array(n);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < n; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function tbGenerateRandomBase64(byteLen = 24, urlSafe = true) {
  const n = Math.max(4, Math.min(64, Number(byteLen) || 24));
  const bytes = new Uint8Array(n);
  globalThis.crypto.getRandomValues(bytes);
  return tbBytesToBase64(bytes, urlSafe);
}

/* ---------- Timestamp & Timezone ---------- */
const TB_ZONES = [
  { id: 'Asia/Shanghai', label: '北京 / 上海 (UTC+8)' },
  { id: 'UTC', label: 'UTC (协调世界时)' },
  { id: 'America/New_York', label: '纽约 (America/New_York)' },
  { id: 'Europe/London', label: '伦敦 (Europe/London)' },
  { id: 'Asia/Tokyo', label: '东京 (Asia/Tokyo)' }
];

function tbFormatInZone(date, timeZone) {
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

export function tbFormatRelativeTime(targetMs, nowMs = Date.now()) {
  const diffSec = Math.round((targetMs - nowMs) / 1000);
  const abs = Math.abs(diffSec);
  if (abs < 5) return '刚刚';
  const suffix = diffSec >= 0 ? '后' : '前';
  if (abs < 60) return `${abs} 秒${suffix}`;
  if (abs < 3600) return `${Math.floor(abs / 60)} 分钟${suffix}`;
  if (abs < 86400) return `${Math.floor(abs / 3600)} 小时${suffix}`;
  return `${Math.floor(abs / 86400)} 天${suffix}`;
}

export function tbParseTimestamp(raw, nowMs = Date.now()) {
  const q = (raw || '').trim();
  if (!q) return { ok: false, error: '请输入时间戳或日期时间字符串' };
  let ms = null;
  let detected = '';

  if (/^-?\d+(\.\d+)?$/.test(q)) {
    const num = Number(q);
    if (!Number.isFinite(num)) {
      return { ok: false, error: '数字超出有效范围' };
    }
    const digits = q.replace(/^-/, '').split('.')[0].length;
    if (digits >= 16) {
      ms = Math.round(num / 1000);
      detected = '微秒 (µs)';
    } else if (digits >= 12) {
      ms = Math.round(num);
      detected = '毫秒 (ms)';
    } else {
      ms = Math.round(num * 1000);
      detected = '秒 (s)';
    }
  } else {
    const normalized = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(q) ? q.replace(' ', 'T') : q;
    const parsed = Date.parse(normalized);
    if (Number.isNaN(parsed)) {
      return { ok: false, error: '无法解析日期格式（支持 Unix 秒/毫秒、ISO-8601、YYYY-MM-DD HH:mm:ss）' };
    }
    ms = parsed;
    detected = '日期字符串';
  }

  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) {
    return { ok: false, error: '无效的时间值' };
  }

  return {
    ok: true,
    detected,
    ms,
    sec: Math.floor(ms / 1000),
    iso: date.toISOString(),
    utc: date.toUTCString(),
    local: date.toLocaleString('zh-CN', { hour12: false }),
    relative: tbFormatRelativeTime(ms, nowMs),
    zones: TB_ZONES.map((z) => ({
      id: z.id,
      label: z.label,
      value: tbFormatInZone(date, z.id)
    }))
  };
}

/* ---------- Radix & Color ---------- */
export function tbConvertRadix(raw, fromBase = 10) {
  let clean = (raw || '').trim();
  if (!clean) return { ok: false, empty: true };

  let sign = 1n;
  if (clean.startsWith('-')) {
    sign = -1n;
    clean = clean.slice(1).trim();
  } else if (clean.startsWith('+')) {
    clean = clean.slice(1).trim();
  }

  let base = fromBase;
  if (/^0x/i.test(clean)) {
    base = 16;
    clean = clean.slice(2);
  } else if (/^0b/i.test(clean)) {
    base = 2;
    clean = clean.slice(2);
  } else if (/^0o/i.test(clean)) {
    base = 8;
    clean = clean.slice(2);
  }
  clean = clean.replace(/_/g, '');

  const validators = {
    2: /^[01]+$/,
    8: /^[0-7]+$/,
    10: /^[0-9]+$/,
    16: /^[0-9a-fA-F]+$/
  };
  if (!validators[base] || !validators[base].test(clean)) {
    return { ok: false, empty: false, error: `输入不符合 ${base} 进制格式` };
  }

  const prefix = base === 16 ? '0x' : (base === 8 ? '0o' : (base === 2 ? '0b' : ''));
  const val = sign * BigInt(prefix + clean);
  const absSign = val < 0n ? '-' : '';
  const absVal = val < 0n ? -val : val;

  return {
    ok: true,
    bin: absSign + absVal.toString(2),
    oct: absSign + absVal.toString(8),
    dec: absSign + absVal.toString(10),
    hex: absSign + absVal.toString(16).toUpperCase()
  };
}

function tbRgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h /= 6;
  }
  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100)
  };
}

function tbHslToRgb(h, s, l) {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;
  if (sn === 0) {
    const v = Math.round(ln * 255);
    return { r: v, g: v, b: v };
  }
  const hue2rgb = (p, q, t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return {
    r: Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, hn) * 255),
    b: Math.round(hue2rgb(p, q, hn - 1 / 3) * 255)
  };
}

function tbRelativeLuminance(r, g, b) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function tbParseColor(raw) {
  const s = (raw || '').trim();
  if (!s) return { ok: false, error: '请输入颜色值（如 #0e7a5f、rgb(14,122,95)、hsl(165,79%,27%)）' };
  let r;
  let g;
  let b;
  let a = 1;

  const hexMatch = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.exec(s);
  const rgbMatch = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*([0-9.]+))?\s*\)$/i.exec(s);
  const hslMatch = /^hsla?\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(\d{1,3})%\s*,\s*(\d{1,3})%(?:\s*,\s*([0-9.]+))?\s*\)$/i.exec(s);

  if (hexMatch) {
    let h = hexMatch[1];
    if (h.length === 3) {
      h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    }
    r = parseInt(h.slice(0, 2), 16);
    g = parseInt(h.slice(2, 4), 16);
    b = parseInt(h.slice(4, 6), 16);
    if (h.length === 8) {
      a = Number((parseInt(h.slice(6, 8), 16) / 255).toFixed(2));
    }
  } else if (rgbMatch) {
    r = Math.min(255, parseInt(rgbMatch[1], 10));
    g = Math.min(255, parseInt(rgbMatch[2], 10));
    b = Math.min(255, parseInt(rgbMatch[3], 10));
    if (rgbMatch[4] !== undefined) {
      a = Math.max(0, Math.min(1, parseFloat(rgbMatch[4])));
    }
  } else if (hslMatch) {
    const converted = tbHslToRgb(parseFloat(hslMatch[1]), parseInt(hslMatch[2], 10), parseInt(hslMatch[3], 10));
    r = converted.r;
    g = converted.g;
    b = converted.b;
    if (hslMatch[4] !== undefined) {
      a = Math.max(0, Math.min(1, parseFloat(hslMatch[4])));
    }
  } else {
    return { ok: false, error: '无法识别的颜色格式' };
  }

  const hex2 = (n) => n.toString(16).padStart(2, '0').toUpperCase();
  const hex = `#${hex2(r)}${hex2(g)}${hex2(b)}`;
  const alphaHex = hex2(Math.round(a * 255));
  const hsl = tbRgbToHsl(r, g, b);
  const lum = tbRelativeLuminance(r, g, b);
  const contrastWhite = Number(((1.05) / (lum + 0.05)).toFixed(2));
  const contrastBlack = Number(((lum + 0.05) / 0.05).toFixed(2));

  return {
    ok: true,
    r,
    g,
    b,
    a,
    hex,
    hex8: `${hex}${alphaHex}`,
    rgb: `rgb(${r}, ${g}, ${b})`,
    rgba: `rgba(${r}, ${g}, ${b}, ${a})`,
    hsl: `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`,
    contrastWhite,
    contrastBlack
  };
}

/* ---------- Regex Runner (Sync + ReDoS-safe Blob Worker) ---------- */
export function tbExecRegexSync(pattern, flags, text, replaceVal = '', maxMatches = 5000) {
  if (!pattern) {
    return { ok: true, empty: true, matches: [], truncated: false, replaced: null };
  }
  let re;
  try {
    re = new RegExp(pattern, flags);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }

  const matches = [];
  let truncated = false;
  if (flags.indexOf('g') !== -1) {
    let m;
    while ((m = re.exec(text)) !== null) {
      matches.push({
        index: m.index,
        text: m[0],
        groups: m.slice(1)
      });
      if (matches.length >= maxMatches) {
        truncated = true;
        break;
      }
      if (m[0] === '') {
        re.lastIndex += 1;
      }
    }
  } else {
    const one = re.exec(text);
    if (one) {
      matches.push({
        index: one.index,
        text: one[0],
        groups: one.slice(1)
      });
    }
  }

  let replaced = null;
  let replaceError = null;
  if (replaceVal !== '') {
    try {
      const re2 = new RegExp(pattern, flags);
      replaced = text.replace(re2, replaceVal);
    } catch (e) {
      replaceError = e instanceof Error ? e.message : String(e);
    }
  }

  return {
    ok: true,
    empty: false,
    matches,
    truncated,
    replaced,
    replaceError
  };
}

export function tbCreateRegexRunner(timeoutMs = 2000) {
  const canWorker = typeof Worker === 'function' && typeof Blob === 'function' && typeof URL !== 'undefined';
  if (!canWorker) {
    return {
      run: async (pattern, flags, text, replaceVal) => tbExecRegexSync(pattern, flags, text, replaceVal),
      dispose: () => {}
    };
  }

  const workerSrc = [
    'self.onmessage = function (e) {',
    '  var d = e.data;',
    '  if (!d.pattern) { self.postMessage({ id: d.id, res: { ok: true, empty: true, matches: [], truncated: false, replaced: null } }); return; }',
    '  var re;',
    '  try { re = new RegExp(d.pattern, d.flags); }',
    '  catch (err) { self.postMessage({ id: d.id, res: { ok: false, error: err && err.message ? err.message : String(err) } }); return; }',
    '  var matches = []; var truncated = false; var max = d.maxMatches || 5000;',
    '  if (d.flags.indexOf("g") !== -1) {',
    '    var m;',
    '    while ((m = re.exec(d.text)) !== null) {',
    '      matches.push({ index: m.index, text: m[0], groups: Array.prototype.slice.call(m, 1) });',
    '      if (matches.length >= max) { truncated = true; break; }',
    '      if (m[0] === "") { re.lastIndex += 1; }',
    '    }',
    '  } else {',
    '    var one = re.exec(d.text);',
    '    if (one) matches.push({ index: one.index, text: one[0], groups: Array.prototype.slice.call(one, 1) });',
    '  }',
    '  var replaced = null; var replaceError = null;',
    '  if (d.replaceVal !== "") {',
    '    try { replaced = d.text.replace(new RegExp(d.pattern, d.flags), d.replaceVal); }',
    '    catch (err2) { replaceError = err2 && err2.message ? err2.message : String(err2); }',
    '  }',
    '  self.postMessage({ id: d.id, res: { ok: true, empty: false, matches: matches, truncated: truncated, replaced: replaced, replaceError: replaceError } });',
    '};'
  ].join('\n');

  let workerUrl = null;
  let worker = null;
  let seq = 0;
  let pending = null;

  const ensureWorker = () => {
    if (worker) return worker;
    if (!workerUrl) {
      workerUrl = URL.createObjectURL(new Blob([workerSrc], { type: 'application/javascript' }));
    }
    worker = new Worker(workerUrl);
    worker.onmessage = (e) => {
      if (!pending || e.data.id !== pending.id) return;
      const cur = pending;
      pending = null;
      clearTimeout(cur.timer);
      cur.resolve(e.data.res);
    };
    worker.onerror = () => {
      if (!pending) return;
      const cur = pending;
      pending = null;
      clearTimeout(cur.timer);
      cur.resolve({ ok: false, error: '正则执行异常' });
    };
    return worker;
  };

  const resetWorker = () => {
    if (worker) {
      worker.terminate();
      worker = null;
    }
  };

  return {
    run: (pattern, flags, text, replaceVal = '') => {
      if (pending) {
        clearTimeout(pending.timer);
        pending.resolve({ ok: false, canceled: true });
        pending = null;
        resetWorker();
      }
      const id = ++seq;
      const w = ensureWorker();
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          if (pending && pending.id === id) {
            pending = null;
            resetWorker();
            resolve({
              ok: false,
              timedOut: true,
              error: `正则匹配超时（>${timeoutMs}ms），可能存在灾难性回溯（ReDoS），已安全终止`
            });
          }
        }, timeoutMs);
        pending = { id, resolve, timer };
        w.postMessage({ id, pattern, flags, text, replaceVal, maxMatches: 5000 });
      });
    },
    dispose: () => {
      if (pending) {
        clearTimeout(pending.timer);
        pending = null;
      }
      resetWorker();
      if (workerUrl) {
        URL.revokeObjectURL(workerUrl);
        workerUrl = null;
      }
    }
  };
}
