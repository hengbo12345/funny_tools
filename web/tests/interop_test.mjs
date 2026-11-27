import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_ITERATIONS,
  validateMasterPassword,
  encryptVault,
  encryptVaultWithBaseKey,
  decryptVaultEnvelope,
  verifyCurrentPassword,
  inspectEnvelopeHeader,
  generateStrongPassword,
  generateRandomKeyFileBytes,
  estimatePasswordStrength
} from '../src/crypto.js';
import {
  createEmptyVault,
  normalizeVault,
  buildSearchIndex,
  searchVaultEntries,
  addVaultEntry,
  updateVaultEntry,
  removeVaultEntry,
  serializeVaultPlaintext
} from '../src/vault.js';
import { MESSAGES, t } from '../src/i18n.js';
import { resolveUnlockSource, resolveLockedEnvelopeState } from '../src/app.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

let tmpDir = '';
let cliBin = '';

function runCli(args, { password, stdin = '' } = {}) {
  const env = { ...process.env };
  if (password !== undefined) {
    env.PASSPORTVAULT_PASSWORD = password;
  } else {
    delete env.PASSPORTVAULT_PASSWORD;
  }
  return execFileSync(cliBin, args, {
    cwd: tmpDir,
    env,
    input: stdin,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe']
  });
}

before(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pv-interop-'));
  cliBin = path.join(tmpDir, process.platform === 'win32' ? 'passportvault.exe' : 'passportvault');
  execFileSync('go', ['build', '-o', cliBin, './cmd/passportvault'], {
    cwd: REPO_ROOT,
    stdio: 'pipe'
  });
});

after(async () => {
  if (tmpDir) {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Go CLI -> WebCrypto: decrypt vault without key file (unicode entries)', async () => {
  const vaultPath = path.join(tmpDir, 'go-to-web-nokey.dat');
  const master = 'Correct-Horse_2026!';

  runCli(['-vault', vaultPath, 'init'], {
    password: master,
    stdin: `${master}\n`
  });
  runCli(['-vault', vaultPath, 'add'], {
    password: master,
    stdin: 'GitHub\nalice@example.com\nGh#Pass987!\n工作账号 / 2FA recovery\n'
  });
  runCli(['-vault', vaultPath, 'add'], {
    password: master,
    stdin: 'Passport\nE12345678\nP@ssport!22\n护照备注 🔐\n'
  });

  const rawText = await fs.readFile(vaultPath, 'utf8');
  const header = inspectEnvelopeHeader(rawText);
  assert.equal(header.ok, true);
  assert.equal(header.usesKeyFile, false);
  assert.equal(header.iterations, DEFAULT_ITERATIONS);

  const decrypted = await decryptVaultEnvelope(rawText, master, null);
  assert.equal(decrypted.usesKeyFile, false);
  assert.equal(decrypted.vault.schemaVersion, 1);
  assert.equal(decrypted.vault.entries.length, 2);

  const normalized = normalizeVault(decrypted.vault);
  assert.equal(normalized.entries[0].name, 'GitHub');
  assert.equal(normalized.entries[0].username, 'alice@example.com');
  assert.equal(normalized.entries[0].password, 'Gh#Pass987!');
  assert.equal(normalized.entries[0].notes, '工作账号 / 2FA recovery');
  assert.equal(normalized.entries[1].name, 'Passport');
  assert.equal(normalized.entries[1].notes, '护照备注 🔐');
});

test('Go CLI -> WebCrypto: decrypt vault with 32-byte key file', async () => {
  const vaultPath = path.join(tmpDir, 'go-to-web-key.dat');
  const keyPath = path.join(tmpDir, 'go.key');
  const keyBytes = generateRandomKeyFileBytes();
  await fs.writeFile(keyPath, keyBytes);

  const master = 'KeyFileMaster#99';
  runCli(['-vault', vaultPath, '-key-file', keyPath, 'init'], {
    password: master,
    stdin: `${master}\n`
  });
  runCli(['-vault', vaultPath, '-key-file', keyPath, 'add'], {
    password: master,
    stdin: 'Bank\nbob\nBank$ecret1\nMain vault\n'
  });

  const rawText = await fs.readFile(vaultPath, 'utf8');
  const header = inspectEnvelopeHeader(rawText);
  assert.equal(header.ok, true);
  assert.equal(header.usesKeyFile, true);

  await assert.rejects(
    () => decryptVaultEnvelope(rawText, master, null),
    (err) => err.message === 'errKeyFileRequired'
  );

  const decrypted = await decryptVaultEnvelope(rawText, master, keyBytes);
  assert.equal(decrypted.usesKeyFile, true);
  assert.equal(decrypted.vault.entries.length, 1);
  assert.equal(decrypted.vault.entries[0].name, 'Bank');
  assert.equal(decrypted.vault.entries[0].password, 'Bank$ecret1');
});

test('WebCrypto -> Go CLI: encrypt vault without key file and read via Go CLI', async () => {
  const vaultPath = path.join(tmpDir, 'web-to-go-nokey.dat');
  const master = 'WebMaster!2026';

  const v = createEmptyVault();
  addVaultEntry(v, {
    name: 'Cloudflare',
    username: 'ops@company.io',
    password: 'Cf!998877_Password',
    notes: 'DNS + TLS\nLine two 中文'
  });

  const encrypted = await encryptVault(serializeVaultPlaintext(v), master, null);
  await fs.writeFile(vaultPath, encrypted.serialized, 'utf8');

  const out = runCli(['-vault', vaultPath, '-reveal', 'show', 'Cloudflare'], {
    password: master
  });
  assert.match(out, /Name:\s+Cloudflare/);
  assert.match(out, /Username:\s+ops@company\.io/);
  assert.match(out, /Password:\s+Cf!998877_Password/);
  assert.match(out, /Line two 中文/);

  // Re-encrypt via baseKey (simulating in-session save without retaining plaintext password)
  addVaultEntry(v, {
    name: 'AWS',
    username: 'root-admin',
    password: 'Aws!StrongPassword2',
    notes: 'MFA hardware'
  });
  const saved2 = await encryptVaultWithBaseKey(serializeVaultPlaintext(v), encrypted.baseKey, false);
  await fs.writeFile(vaultPath, saved2.serialized, 'utf8');

  const listOut = runCli(['-vault', vaultPath, 'list'], { password: master });
  assert.match(listOut, /AWS\troot-admin/);
  assert.match(listOut, /Cloudflare\tops@company\.io/);
});

test('WebCrypto -> Go CLI: encrypt vault with 32-byte key file and read via Go CLI', async () => {
  const vaultPath = path.join(tmpDir, 'web-to-go-key.dat');
  const keyPath = path.join(tmpDir, 'web.key');
  const keyBytes = generateRandomKeyFileBytes();
  await fs.writeFile(keyPath, keyBytes);

  const master = 'WebKeyMaster@2026';
  const v = createEmptyVault();
  addVaultEntry(v, {
    name: 'SSH Prod',
    username: 'deploy',
    password: 'Ssh#Passphrase!77',
    notes: 'Prod bastion'
  });

  const encrypted = await encryptVault(serializeVaultPlaintext(v), master, keyBytes);
  await fs.writeFile(vaultPath, encrypted.serialized, 'utf8');

  const out = runCli(['-vault', vaultPath, '-key-file', keyPath, '-reveal', 'show', 'SSH Prod'], {
    password: master
  });
  assert.match(out, /Name:\s+SSH Prod/);
  assert.match(out, /Password:\s+Ssh#Passphrase!77/);

  // Go CLI must reject opening without key file
  const outNoKey = runCli(['-vault', vaultPath, 'list'], { password: master, stdin: '2\n' });
  assert.match(outNoKey, /Incorrect master password/);
  assert.doesNotMatch(outNoKey, /SSH Prod/);
});

test('Security & tamper rejection tests', async () => {
  const master = 'ValidAscii#123';
  const keyBytes = generateRandomKeyFileBytes();
  const v = createEmptyVault();
  addVaultEntry(v, { name: 'Alpha', username: 'u', password: 'p', notes: 'n' });
  const encrypted = await encryptVault(serializeVaultPlaintext(v), master, keyBytes);

  // Wrong password
  await assert.rejects(
    () => decryptVaultEnvelope(encrypted.serialized, 'WrongPass#123', keyBytes),
    (err) => err.message === 'errUnlockFailed'
  );

  // Wrong key file
  await assert.rejects(
    () => decryptVaultEnvelope(encrypted.serialized, master, generateRandomKeyFileBytes()),
    (err) => err.message === 'errUnlockFailed'
  );

  // Empty key file
  await assert.rejects(
    () => decryptVaultEnvelope(encrypted.serialized, master, new Uint8Array(0)),
    (err) => err.message === 'errKeyFileEmpty'
  );

  // Unexpected key file on no-key vault
  const noKeyEnc = await encryptVault(serializeVaultPlaintext(v), master, null);
  await assert.rejects(
    () => decryptVaultEnvelope(noKeyEnc.serialized, master, keyBytes),
    (err) => err.message === 'errKeyFileUnexpected'
  );

  // Tampered header (AAD mismatch)
  const tamperedHeader = JSON.parse(noKeyEnc.serialized);
  tamperedHeader.kdf.iterations = DEFAULT_ITERATIONS + 1;
  await assert.rejects(
    () => decryptVaultEnvelope(tamperedHeader, master, null),
    (err) => err.message === 'errUnlockFailed'
  );

  // Tampered ciphertext
  const tamperedCt = JSON.parse(noKeyEnc.serialized);
  const ctChars = tamperedCt.ciphertext.split('');
  ctChars[4] = ctChars[4] === 'A' ? 'B' : 'A';
  tamperedCt.ciphertext = ctChars.join('');
  await assert.rejects(
    () => decryptVaultEnvelope(tamperedCt, master, null),
    (err) => err.message === 'errUnlockFailed'
  );

  // Excessive iterations DoS guard
  const dosHeader = JSON.parse(noKeyEnc.serialized);
  dosHeader.kdf.iterations = 999999999;
  assert.equal(inspectEnvelopeHeader(dosHeader).errorCode, 'errBadIterations');

  // Non-ASCII master password rejection
  assert.equal(validateMasterPassword('中文密码').ok, false);
  assert.equal(validateMasterPassword('abc\n123').ok, false);
  assert.equal(validateMasterPassword('Ascii!@#123').ok, true);

  // verifyCurrentPassword checks
  assert.equal(await verifyCurrentPassword(encrypted.envelope, master, encrypted.keyFileDigest), true);
  assert.equal(await verifyCurrentPassword(encrypted.envelope, 'WrongPass', encrypted.keyFileDigest), false);
});

test('Unit tests: vault CRUD, search index, password generator, i18n parity', () => {
  const v = createEmptyVault();
  const e1 = addVaultEntry(v, { name: 'zeta', username: 'z', password: '123', notes: 'Last' });
  addVaultEntry(v, { name: 'Alpha', username: 'alice@site.com', password: 'abc', notes: 'First' });

  assert.equal(v.entries[0].name, 'Alpha');
  assert.equal(v.entries[1].name, 'zeta');

  assert.throws(
    () => addVaultEntry(v, { name: 'ALPHA', username: 'dup', password: 'x', notes: '' }),
    (err) => err.message === 'errEntryExists'
  );

  updateVaultEntry(v, e1.id, {
    name: 'Beta',
    username: 'beta-user',
    password: '',
    keepPasswordIfEmpty: true,
    notes: 'Updated note'
  });
  assert.equal(v.entries[1].name, 'Beta');
  assert.equal(v.entries[1].password, '123');

  const idx = buildSearchIndex(v.entries);
  assert.equal(searchVaultEntries(idx, 'updated note').length, 1);
  assert.equal(searchVaultEntries(idx, 'ALICE').length, 1);
  assert.equal(searchVaultEntries(idx, '').length, 2);

  // Plaintext serialization must not leak internal search fields
  const plain = serializeVaultPlaintext(v);
  assert.deepEqual(Object.keys(plain), ['schemaVersion', 'entries']);
  assert.deepEqual(Object.keys(plain.entries[0]).sort(), ['createdAt', 'id', 'name', 'notes', 'password', 'updatedAt', 'username']);

  assert.equal(removeVaultEntry(v, e1.id), true);
  assert.equal(v.entries.length, 1);

  // Unbiased password generator
  for (let i = 0; i < 25; i += 1) {
    const pw = generateStrongPassword({
      length: 24,
      upper: true,
      lower: true,
      digits: true,
      symbols: true,
      excludeAmbiguous: true
    });
    assert.equal(pw.length, 24);
    assert.equal(validateMasterPassword(pw).ok, true);
    assert.match(pw, /[A-Z]/);
    assert.match(pw, /[a-z]/);
    assert.match(pw, /[0-9]/);
    assert.match(pw, /[!@#$%^&*()-_=+[\]{}|;:,.<>?]/);
    assert.doesNotMatch(pw, /[0O1lI]/);
  }
  assert.ok(estimatePasswordStrength('aB3!xY9@pQ2#mN7$').score >= 3);

  // i18n key parity
  const zhKeys = Object.keys(MESSAGES.zh).sort();
  const enKeys = Object.keys(MESSAGES.en).sort();
  assert.deepEqual(zhKeys, enKeys);
  assert.equal(t('zh', 'searchCount', { count: 5 }), '共 5 条');
  assert.equal(t('en', 'searchCount', { count: 5 }), '5 entries');
});

test('Lock state retains encrypted envelope without requiring file re-pick', async () => {
  const master = 'LockKeepFile!2026';
  const v = createEmptyVault();
  addVaultEntry(v, {
    name: 'GitLab',
    username: 'dev@example.com',
    password: 'Gl!Password123',
    notes: 'clean lock'
  });

  const cleanEnc = await encryptVault(serializeVaultPlaintext(v), master, null);

  // Clean lock: keeps lastEnvelope in lockedEnvelope even after loadedRawText was cleared
  const cleanLock = resolveLockedEnvelopeState({
    isDirty: false,
    pendingEnvelope: null,
    lastEnvelope: cleanEnc.envelope
  });
  assert.equal(cleanLock.pendingLockedEnvelope, null);
  assert.equal(cleanLock.lockedEnvelope, cleanEnc.envelope);

  const cleanSource = resolveUnlockSource({
    pendingLockedEnvelope: cleanLock.pendingLockedEnvelope,
    loadedRawText: '',
    lockedEnvelope: cleanLock.lockedEnvelope
  });
  assert.equal(cleanSource, cleanEnc.envelope);

  const unlockedClean = await decryptVaultEnvelope(cleanSource, master, null);
  assert.equal(unlockedClean.vault.entries.length, 1);
  assert.equal(unlockedClean.vault.entries[0].name, 'GitLab');

  // Dirty lock: keeps pendingLockedEnvelope and clears lockedEnvelope
  addVaultEntry(v, {
    name: 'PendingEntry',
    username: 'u2',
    password: 'p2',
    notes: 'dirty lock'
  });
  const pendingEnc = await encryptVaultWithBaseKey(serializeVaultPlaintext(v), cleanEnc.baseKey, false);
  const dirtyLock = resolveLockedEnvelopeState({
    isDirty: true,
    pendingEnvelope: pendingEnc.envelope,
    lastEnvelope: cleanEnc.envelope
  });
  assert.equal(dirtyLock.pendingLockedEnvelope, pendingEnc.envelope);
  assert.equal(dirtyLock.lockedEnvelope, null);

  const dirtySource = resolveUnlockSource({
    pendingLockedEnvelope: dirtyLock.pendingLockedEnvelope,
    loadedRawText: '',
    lockedEnvelope: dirtyLock.lockedEnvelope
  });
  assert.equal(dirtySource, pendingEnc.envelope);

  // Freshly loaded raw text takes precedence over stale lockedEnvelope, and empty returns null
  assert.equal(
    resolveUnlockSource({
      pendingLockedEnvelope: null,
      loadedRawText: '{"fresh":true}',
      lockedEnvelope: cleanEnc.envelope
    }),
    '{"fresh":true}'
  );
  assert.equal(
    resolveUnlockSource({
      pendingLockedEnvelope: null,
      loadedRawText: '',
      lockedEnvelope: null
    }),
    null
  );
});

test('Bundled single-file dist/passportvault.html syntax & security audit', async () => {
  const outPath = path.join(tmpDir, 'dist-test.html');
  execFileSync('go', ['run', './cmd/buildweb', '-out', outPath], {
    cwd: REPO_ROOT,
    stdio: 'pipe'
  });

  const html = await fs.readFile(outPath, 'utf8');
  assert.match(html, /http-equiv="Content-Security-Policy"/);
  assert.match(html, /default-src 'none'/);

  // Extract inline scripts and verify JS syntax with vm.Script
  const scriptMatches = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scriptMatches.length, 2);
  for (const m of scriptMatches) {
    new vm.Script(m[1]);
  }
});
