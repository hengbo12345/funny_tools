export const FORMAT_NAME = 'PassportVaultGo';
export const FORMAT_VERSION = 1;
export const SCHEMA_VERSION = 1;
export const DEFAULT_ITERATIONS = 600000;
export const MAX_ITERATIONS = 10000000;
export const KDF_NAME = 'PBKDF2-HMAC-SHA256';
export const CIPHER_NAME = 'AES-256-GCM';
export const KDF_PREFIX = 'PassportVaultGo-KDF-v1';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });

export function isWebCryptoSupported() {
  return Boolean(
    globalThis.crypto &&
    globalThis.crypto.subtle &&
    typeof globalThis.crypto.subtle.importKey === 'function' &&
    typeof globalThis.crypto.subtle.deriveKey === 'function' &&
    typeof globalThis.crypto.subtle.encrypt === 'function' &&
    typeof globalThis.crypto.subtle.decrypt === 'function' &&
    typeof globalThis.crypto.subtle.digest === 'function' &&
    typeof globalThis.crypto.getRandomValues === 'function'
  );
}

export function isAllowedPasswordCharCode(code) {
  return code >= 32 && code <= 126;
}

export function validateMasterPassword(password) {
  if (typeof password !== 'string') {
    return { ok: false, errorCode: 'errAsciiPassword' };
  }
  for (let i = 0; i < password.length; i += 1) {
    const code = password.charCodeAt(i);
    if (!isAllowedPasswordCharCode(code)) {
      return { ok: false, errorCode: 'errAsciiPassword' };
    }
  }
  return { ok: true, errorCode: null };
}

export function bytesToBase64(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const chunkSize = 0x2000;
  let binary = '';
  for (let i = 0; i < u8.length; i += chunkSize) {
    const slice = u8.subarray(i, Math.min(i + chunkSize, u8.length));
    binary += String.fromCharCode.apply(null, slice);
  }
  return btoa(binary);
}

export function base64ToBytes(b64) {
  if (typeof b64 !== 'string' || b64.length === 0 || b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) {
    throw new Error('errUnlockFailed');
  }
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function randomBytes(length) {
  const out = new Uint8Array(length);
  globalThis.crypto.getRandomValues(out);
  return out;
}

export function randomEntryId() {
  const bytes = randomBytes(16);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function generateRandomKeyFileBytes() {
  return randomBytes(32);
}

export async function computeKeyFileDigest(keyFileBytes) {
  if (keyFileBytes === null || keyFileBytes === undefined) {
    const emptyDigest = await globalThis.crypto.subtle.digest('SHA-256', new Uint8Array(0));
    return { digest: new Uint8Array(emptyDigest), usesKeyFile: false };
  }
  const bytes = keyFileBytes instanceof Uint8Array ? keyFileBytes : new Uint8Array(keyFileBytes);
  if (bytes.byteLength === 0) {
    throw new Error('errKeyFileEmpty');
  }
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return { digest: new Uint8Array(digest), usesKeyFile: true };
}

export function buildKdfFrame(password, keyFileDigest) {
  const prefixBytes = textEncoder.encode(KDF_PREFIX);
  const passwordBytes = textEncoder.encode(password);
  const frame = new Uint8Array(prefixBytes.length + 4 + passwordBytes.length + keyFileDigest.length);
  frame.set(prefixBytes, 0);
  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  view.setUint32(prefixBytes.length, passwordBytes.length, false);
  frame.set(passwordBytes, prefixBytes.length + 4);
  frame.set(keyFileDigest, prefixBytes.length + 4 + passwordBytes.length);
  passwordBytes.fill(0);
  return frame;
}

export async function importBaseKey(password, keyFileDigest) {
  const frame = buildKdfFrame(password, keyFileDigest);
  try {
    return await globalThis.crypto.subtle.importKey(
      'raw',
      frame,
      'PBKDF2',
      false,
      ['deriveKey']
    );
  } finally {
    frame.fill(0);
  }
}

async function deriveAesGcmKey(baseKey, salt, iterations, usages) {
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt,
      iterations
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usages
  );
}

export function protectedHeaderBytes(env) {
  const header = {
    format: env.format,
    version: env.version,
    kdf: {
      name: env.kdf.name,
      iterations: env.kdf.iterations,
      salt: env.kdf.salt
    },
    cipher: {
      name: env.cipher.name,
      nonce: env.cipher.nonce
    },
    factors: {
      keyFile: Boolean(env.factors && env.factors.keyFile)
    }
  };
  return textEncoder.encode(JSON.stringify(header));
}

export function inspectEnvelopeHeader(rawTextOrObj) {
  let env;
  if (typeof rawTextOrObj === 'string') {
    try {
      env = JSON.parse(rawTextOrObj);
    } catch {
      return { ok: false, errorCode: 'errInvalidFile' };
    }
  } else {
    env = rawTextOrObj;
  }

  if (!env || typeof env !== 'object' || Array.isArray(env)) {
    return { ok: false, errorCode: 'errInvalidFile' };
  }
  if (env.format !== FORMAT_NAME || env.version !== FORMAT_VERSION) {
    return { ok: false, errorCode: 'errUnsupportedVersion' };
  }
  if (!env.kdf || env.kdf.name !== KDF_NAME || !env.cipher || env.cipher.name !== CIPHER_NAME) {
    return { ok: false, errorCode: 'errUnsupportedVersion' };
  }
  if (!Number.isInteger(env.kdf.iterations) || env.kdf.iterations < 1 || env.kdf.iterations > MAX_ITERATIONS) {
    return { ok: false, errorCode: 'errBadIterations' };
  }
  if (typeof env.kdf.salt !== 'string' || typeof env.cipher.nonce !== 'string' || typeof env.ciphertext !== 'string') {
    return { ok: false, errorCode: 'errInvalidFile' };
  }
  if (!env.factors || typeof env.factors.keyFile !== 'boolean') {
    return { ok: false, errorCode: 'errInvalidFile' };
  }

  return {
    ok: true,
    format: env.format,
    version: env.version,
    iterations: env.kdf.iterations,
    usesKeyFile: env.factors.keyFile,
    errorCode: null
  };
}

export async function encryptVaultWithBaseKey(vaultObj, baseKey, usesKeyFile, options = {}) {
  const iterations = Number.isInteger(options.iterations) && options.iterations >= 1 && options.iterations <= MAX_ITERATIONS
    ? options.iterations
    : DEFAULT_ITERATIONS;
  const salt = randomBytes(32);
  const nonce = randomBytes(12);
  const aesKey = await deriveAesGcmKey(baseKey, salt, iterations, ['encrypt']);

  const envelope = {
    format: FORMAT_NAME,
    version: FORMAT_VERSION,
    kdf: {
      name: KDF_NAME,
      iterations,
      salt: bytesToBase64(salt)
    },
    cipher: {
      name: CIPHER_NAME,
      nonce: bytesToBase64(nonce)
    },
    factors: {
      keyFile: Boolean(usesKeyFile)
    },
    ciphertext: ''
  };

  if (options.metadata && typeof options.metadata === 'object' && Object.keys(options.metadata).length > 0) {
    envelope.metadata = options.metadata;
  }

  const aad = protectedHeaderBytes(envelope);
  const plainBytes = textEncoder.encode(JSON.stringify(vaultObj));
  try {
    const encrypted = await globalThis.crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: nonce,
        additionalData: aad,
        tagLength: 128
      },
      aesKey,
      plainBytes
    );
    envelope.ciphertext = bytesToBase64(new Uint8Array(encrypted));
  } finally {
    plainBytes.fill(0);
  }

  const serialized = JSON.stringify(envelope, null, 2) + '\n';
  return { envelope, serialized };
}

export async function encryptVault(vaultObj, password, keyFileBytes = null, options = {}) {
  const validation = validateMasterPassword(password);
  if (!validation.ok) {
    throw new Error(validation.errorCode);
  }
  const { digest, usesKeyFile } = await computeKeyFileDigest(keyFileBytes);
  const baseKey = await importBaseKey(password, digest);
  const { envelope, serialized } = await encryptVaultWithBaseKey(vaultObj, baseKey, usesKeyFile, options);
  return {
    envelope,
    serialized,
    baseKey,
    keyFileDigest: digest,
    usesKeyFile
  };
}

async function decryptEnvelopeWithBaseKey(env, baseKey) {
  const salt = base64ToBytes(env.kdf.salt);
  const nonce = base64ToBytes(env.cipher.nonce);
  const ciphertext = base64ToBytes(env.ciphertext);
  if (salt.length !== 32 || nonce.length !== 12 || ciphertext.length < 16) {
    throw new Error('errUnlockFailed');
  }

  const aesKey = await deriveAesGcmKey(baseKey, salt, env.kdf.iterations, ['decrypt']);
  const aad = protectedHeaderBytes(env);
  let plainBuf;
  try {
    plainBuf = await globalThis.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: nonce,
        additionalData: aad,
        tagLength: 128
      },
      aesKey,
      ciphertext
    );
  } catch {
    throw new Error('errUnlockFailed');
  }

  const plainBytes = new Uint8Array(plainBuf);
  try {
    const jsonText = textDecoder.decode(plainBytes);
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object' || parsed.schemaVersion !== SCHEMA_VERSION) {
      throw new Error('errUnsupportedVersion');
    }
    return parsed;
  } catch (err) {
    if (err instanceof Error && err.message === 'errUnsupportedVersion') {
      throw err;
    }
    throw new Error('errUnlockFailed');
  } finally {
    plainBytes.fill(0);
  }
}

export async function decryptVaultEnvelope(rawTextOrObj, password, keyFileBytes = null) {
  const validation = validateMasterPassword(password);
  if (!validation.ok) {
    throw new Error(validation.errorCode);
  }

  let env;
  if (typeof rawTextOrObj === 'string') {
    try {
      env = JSON.parse(rawTextOrObj);
    } catch {
      throw new Error('errInvalidFile');
    }
  } else {
    env = rawTextOrObj;
  }

  const headerInfo = inspectEnvelopeHeader(env);
  if (!headerInfo.ok) {
    throw new Error(headerInfo.errorCode);
  }

  const { digest, usesKeyFile } = await computeKeyFileDigest(keyFileBytes);
  if (headerInfo.usesKeyFile !== usesKeyFile) {
    digest.fill(0);
    throw new Error(headerInfo.usesKeyFile ? 'errKeyFileRequired' : 'errKeyFileUnexpected');
  }

  const baseKey = await importBaseKey(password, digest);
  try {
    const vault = await decryptEnvelopeWithBaseKey(env, baseKey);
    return {
      vault,
      baseKey,
      keyFileDigest: digest,
      usesKeyFile,
      envelope: env
    };
  } catch (err) {
    digest.fill(0);
    throw err;
  }
}

export async function verifyCurrentPassword(envelope, currentPassword, keyFileDigest) {
  const validation = validateMasterPassword(currentPassword);
  if (!validation.ok || !envelope || !keyFileDigest) {
    return false;
  }
  const headerInfo = inspectEnvelopeHeader(envelope);
  if (!headerInfo.ok) {
    return false;
  }
  const tempBaseKey = await importBaseKey(currentPassword, keyFileDigest);
  try {
    await decryptEnvelopeWithBaseKey(envelope, tempBaseKey);
    return true;
  } catch {
    return false;
  }
}

function unbiasedRandomIndex(max) {
  if (max <= 1) {
    return 0;
  }
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  while (true) {
    globalThis.crypto.getRandomValues(buf);
    if (buf[0] < limit) {
      return buf[0] % max;
    }
  }
}

export function generateStrongPassword(opts = {}) {
  const length = Math.max(8, Math.min(64, Number(opts.length) || 20));
  const excludeAmbiguous = Boolean(opts.excludeAmbiguous);
  const filterChars = (str) => excludeAmbiguous ? str.replace(/[0O1lI]/g, '') : str;

  const sets = [];
  if (opts.upper !== false) sets.push(filterChars('ABCDEFGHIJKLMNOPQRSTUVWXYZ'));
  if (opts.lower !== false) sets.push(filterChars('abcdefghijklmnopqrstuvwxyz'));
  if (opts.digits !== false) sets.push(filterChars('0123456789'));
  if (opts.symbols) sets.push('!@#$%^&*()-_=+[]{}|;:,.<>?');

  const activeSets = sets.filter((s) => s.length > 0);
  if (activeSets.length === 0) {
    throw new Error('errGenNeedCharset');
  }

  const combinedPool = activeSets.join('');
  const chars = [];

  // Ensure at least one character from each enabled class
  for (let i = 0; i < activeSets.length && chars.length < length; i += 1) {
    const s = activeSets[i];
    chars.push(s[unbiasedRandomIndex(s.length)]);
  }

  while (chars.length < length) {
    chars.push(combinedPool[unbiasedRandomIndex(combinedPool.length)]);
  }

  // Unbiased Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = unbiasedRandomIndex(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

export function estimatePasswordStrength(password) {
  if (!password) {
    return { score: 0, bits: 0, labelKey: 'strength0' };
  }
  let pool = 0;
  if (/[a-z]/.test(password)) pool += 26;
  if (/[A-Z]/.test(password)) pool += 26;
  if (/[0-9]/.test(password)) pool += 10;
  if (/[^A-Za-z0-9]/.test(password)) pool += 33;

  const uniqueRatio = new Set(password).size / password.length;
  const rawBits = password.length * Math.log2(Math.max(pool, 2));
  const adjustedBits = Math.round(rawBits * (0.6 + 0.4 * uniqueRatio));

  let score = 0;
  if (adjustedBits >= 90) score = 4;
  else if (adjustedBits >= 65) score = 3;
  else if (adjustedBits >= 45) score = 2;
  else if (adjustedBits >= 25) score = 1;

  return {
    score,
    bits: adjustedBits,
    labelKey: `strength${score}`
  };
}
