import { DEFAULT_LANG, t } from './i18n.js';
import {
  isWebCryptoSupported,
  validateMasterPassword,
  inspectEnvelopeHeader,
  encryptVault,
  encryptVaultWithBaseKey,
  decryptVaultEnvelope,
  verifyCurrentPassword,
  generateRandomKeyFileBytes,
  generateStrongPassword,
  estimatePasswordStrength,
  computeKeyFileDigest,
  importBaseKey
} from './crypto.js';
import {
  createEmptyVault,
  normalizeVault,
  buildSearchIndex,
  searchVaultEntries,
  addVaultEntry,
  updateVaultEntry,
  removeVaultEntry,
  serializeVaultPlaintext
} from './vault.js';
import {
  pickVaultFile,
  pickBinaryKeyFile,
  readDroppedVaultFile,
  saveVaultToDisk,
  downloadBinaryFile
} from './fileio.js';
import {
  IdleLockManager,
  PrivacyShieldManager,
  ClipboardManager
} from './security.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function detectPreferredTheme() {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

function el(tag, props, children) {
  const node = document.createElement(tag);
  if (props) {
    for (const [key, val] of Object.entries(props)) {
      if (val === undefined || val === null || val === false) continue;
      if (key === 'className') {
        node.className = val;
      } else if (key === 'textContent') {
        node.textContent = val;
      } else if (key === 'style' && typeof val === 'object') {
        Object.assign(node.style, val);
      } else if (key.startsWith('on') && typeof val === 'function') {
        node.addEventListener(key.slice(2).toLowerCase(), val);
      } else if (key === 'checked' || key === 'disabled' || key === 'readOnly' || key === 'selected') {
        node[key] = Boolean(val);
      } else if (key === 'value') {
        node.value = val;
      } else {
        node.setAttribute(key, String(val));
      }
    }
  }
  if (children !== undefined && children !== null) {
    const list = Array.isArray(children) ? children : [children];
    for (let i = 0; i < list.length; i += 1) {
      const child = list[i];
      if (child === undefined || child === null || child === false) continue;
      if (typeof child === 'string' || typeof child === 'number') {
        node.appendChild(document.createTextNode(String(child)));
      } else {
        node.appendChild(child);
      }
    }
  }
  return node;
}

function svgIcon(name, extraClass = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', extraClass ? `icon ${extraClass}` : 'icon');

  const paths = {
    lock: ['M7 11V7a5 5 0 0 1 10 0v4', 'M5 11h14v10H5z'],
    unlock: ['M7 11V7a5 5 0 0 1 9.9-1', 'M5 11h14v10H5z'],
    shield: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'],
    key: ['M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4'],
    search: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M21 21l-4.35-4.35'],
    plus: ['M12 5v14', 'M5 12h14'],
    save: ['M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z', 'M17 21v-8H7v8', 'M7 3v5h8'],
    download: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3'],
    upload: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M17 8l-5-5-5 5', 'M12 3v12'],
    eye: ['M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
    eyeOff: ['M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94', 'M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19', 'M1 1l22 22'],
    copy: ['M9 9h13v13H9z', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1'],
    edit: ['M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7', 'M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z'],
    trash: ['M3 6h18', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2'],
    sun: ['M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z', 'M12 1v2', 'M12 21v2', 'M4.22 4.22l1.42 1.42', 'M18.36 18.36l1.42 1.42', 'M1 12h2', 'M21 12h2', 'M4.22 19.78l1.42-1.42', 'M18.36 5.64l1.42-1.42'],
    moon: ['M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z'],
    settings: ['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z'],
    refresh: ['M23 4v6h-6', 'M1 20v-6h6', 'M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15'],
    arrowLeft: ['M19 12H5', 'M12 19l-7-7 7-7'],
    alert: ['M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z', 'M12 9v4', 'M12 17h.01']
  };

  const list = paths[name] || paths.lock;
  for (let i = 0; i < list.length; i += 1) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', list[i]);
    svg.appendChild(p);
  }
  return svg;
}

function createStrengthBar(password, lang) {
  const info = estimatePasswordStrength(password);
  return el('div', { className: 'strength-wrap' }, [
    el('div', { className: 'strength-track' }, [
      el('div', { className: `strength-fill strength-${info.score}` })
    ]),
    el('span', {
      className: 'strength-text',
      textContent: `${t(lang, info.labelKey)} (${t(lang, 'strengthBits', { bits: info.bits })})`
    })
  ]);
}

function formatDateTime(iso, lang) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return d.toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-US', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  } catch {
    return d.toISOString();
  }
}

function clearBytes(u8) {
  if (u8 && typeof u8.fill === 'function') {
    u8.fill(0);
  }
}

export function resolveUnlockSource({ pendingLockedEnvelope, loadedRawText, lockedEnvelope }) {
  return pendingLockedEnvelope || loadedRawText || lockedEnvelope || null;
}

export function resolveLockedEnvelopeState({ isDirty, pendingEnvelope, lastEnvelope }) {
  if (isDirty && pendingEnvelope) {
    return {
      pendingLockedEnvelope: pendingEnvelope,
      lockedEnvelope: null
    };
  }
  return {
    pendingLockedEnvelope: null,
    lockedEnvelope: lastEnvelope || null
  };
}

export function bootstrapApp() {
  const root = document.getElementById('app');
  if (!root) return;

  const state = {
    lang: DEFAULT_LANG,
    theme: detectPreferredTheme(),
    screen: isWebCryptoSupported() ? 'locked' : 'unsupported',
    portalTab: 'open', // 'open' | 'create'
    busy: false,
    portalError: '',

    // Open vault portal state
    loadedFileName: '',
    loadedRawText: '',
    loadedHeader: null,
    fileHandle: null,
    openShowOptionalKeyFile: false,
    openKeyFileName: '',
    openKeyFileBytes: null,

    // Create vault portal state
    createUseKeyFile: false,
    createKeyFileName: '',
    createKeyFileBytes: null,

    // Pending encrypted unsaved edits when locked while dirty, or retained encrypted envelope when clean
    pendingLockedEnvelope: null,
    lockedEnvelope: null,

    // Unlocked vault state (strictly in memory)
    vault: null,
    searchIndex: [],
    filteredEntries: [],
    searchQuery: '',
    selectedId: null,
    revealedIds: new Set(),
    baseKey: null,
    keyFileDigest: null,
    usesKeyFile: false,
    lastEnvelope: null,
    isDirty: false,
    saveMode: 'download', // 'inplace' | 'download'

    // Editor state
    editorMode: null, // null | 'add' | 'edit'
    editingId: null,
    editorError: '',
    generatorOpen: false,
    genOpts: {
      length: 20,
      upper: true,
      lower: true,
      digits: true,
      symbols: true,
      excludeAmbiguous: true
    },
    genPreview: '',

    // Security settings
    autoLockMs: 5 * 60 * 1000,
    clipboardAutoClearSec: 30,
    privacyBlurEnabled: true,
    privacyShieldVisible: false,

    // Modal state
    modal: null, // null | { type: 'changePwd' | 'delete' | 'security', ... }
    modalError: '',

    // Mobile master/detail navigation
    mobileDetailOpen: false,

    // Notifications
    toasts: [],
    clipboardNotice: null // null | { kind: 'countdown' | 'cleared' | 'needsFocus' | 'pendingFocus', sec: number }
  };

  let toastSeq = 1;
  let searchRafId = null;
  let listScrollEl = null;

  const applyTheme = () => {
    document.documentElement.setAttribute('data-theme', state.theme);
  };
  applyTheme();

  const addToast = (message, kind = 'info', durationMs = 3800) => {
    const id = toastSeq++;
    state.toasts.push({ id, message, kind });
    renderToastsOnly();
    if (durationMs > 0) {
      setTimeout(() => {
        state.toasts = state.toasts.filter((item) => item.id !== id);
        renderToastsOnly();
      }, durationMs);
    }
  };

  const tr = (key, params) => t(state.lang, key, params);

  const idleManager = new IdleLockManager(() => {
    if (state.screen === 'unlocked') {
      void lockVault(true);
    }
  });

  const privacyManager = new PrivacyShieldManager({
    onBlurTriggered: () => {
      if (state.screen !== 'unlocked') return;
      let changed = false;
      if (state.revealedIds.size > 0) {
        state.revealedIds.clear();
        changed = true;
      }
      if (state.privacyBlurEnabled && !state.privacyShieldVisible) {
        state.privacyShieldVisible = true;
        changed = true;
      }
      if (changed) {
        render();
      }
    },
    onFocusRestored: () => {}
  });

  const clipboardManager = new ClipboardManager({
    onCountdownTick: (sec) => {
      state.clipboardNotice = { kind: 'countdown', sec };
      renderToastsOnly();
    },
    onCopiedPlain: () => {
      addToast(tr('clipboardCopied'), 'success', 2200);
    },
    onCleared: () => {
      state.clipboardNotice = { kind: 'cleared', sec: 0 };
      renderToastsOnly();
      setTimeout(() => {
        if (state.clipboardNotice && state.clipboardNotice.kind === 'cleared') {
          state.clipboardNotice = null;
          renderToastsOnly();
        }
      }, 2400);
    },
    onPendingFocusClear: () => {
      state.clipboardNotice = { kind: 'pendingFocus', sec: 0 };
      renderToastsOnly();
    },
    onNeedsManualClear: () => {
      state.clipboardNotice = { kind: 'needsFocus', sec: 0 };
      renderToastsOnly();
    },
    onCopyFailed: () => {
      addToast(tr('errClipboardFailed'), 'danger', 3500);
    }
  });

  window.addEventListener('beforeunload', (e) => {
    if (state.isDirty || state.pendingLockedEnvelope) {
      e.preventDefault();
      e.returnValue = tr('errLeaveConfirm');
    }
  });

  function rebuildIndexAndFilter() {
    if (!state.vault) {
      state.searchIndex = [];
      state.filteredEntries = [];
      return;
    }
    state.searchIndex = buildSearchIndex(state.vault.entries);
    state.filteredEntries = searchVaultEntries(state.searchIndex, state.searchQuery);
  }

  function wipeUnlockedMemory() {
    idleManager.stop();
    privacyManager.stop();
    clipboardManager.cancel();
    state.clipboardNotice = null;
    if (state.vault && Array.isArray(state.vault.entries)) {
      for (let i = 0; i < state.vault.entries.length; i += 1) {
        state.vault.entries[i].password = '';
        state.vault.entries[i].notes = '';
      }
      state.vault.entries = [];
    }
    state.vault = null;
    state.searchIndex = [];
    state.filteredEntries = [];
    state.searchQuery = '';
    state.selectedId = null;
    state.revealedIds.clear();
    state.baseKey = null;
    clearBytes(state.keyFileDigest);
    state.keyFileDigest = null;
    state.lastEnvelope = null;
    state.editorMode = null;
    state.editingId = null;
    state.editorError = '';
    state.genPreview = '';
    state.modal = null;
    state.modalError = '';
    state.privacyShieldVisible = false;
    state.mobileDetailOpen = false;
  }

  function clearLoadedPortalFile() {
    state.pendingLockedEnvelope = null;
    state.lockedEnvelope = null;
    state.isDirty = false;
    state.loadedHeader = null;
    state.loadedFileName = '';
    state.loadedRawText = '';
    state.fileHandle = null;
    state.openShowOptionalKeyFile = false;
    clearBytes(state.openKeyFileBytes);
    state.openKeyFileBytes = null;
    state.openKeyFileName = '';
    state.portalError = '';
  }

  async function lockVault(isIdle = false) {
    if (state.screen !== 'unlocked') return;
    const currentEnvelope = state.lastEnvelope;
    const hadDirty = state.isDirty;
    let pendingEnvelope = null;
    if (hadDirty && state.vault && state.baseKey) {
      try {
        const plainObj = serializeVaultPlaintext(state.vault);
        const { envelope } = await encryptVaultWithBaseKey(plainObj, state.baseKey, state.usesKeyFile);
        pendingEnvelope = envelope;
      } catch {
        // Best-effort encrypt-before-lock
        pendingEnvelope = null;
      }
    }

    const lockedState = resolveLockedEnvelopeState({
      isDirty: hadDirty,
      pendingEnvelope,
      lastEnvelope: currentEnvelope
    });
    state.pendingLockedEnvelope = lockedState.pendingLockedEnvelope;
    state.lockedEnvelope = lockedState.lockedEnvelope;
    state.loadedRawText = '';
    const activeEnvelope = state.pendingLockedEnvelope || state.lockedEnvelope;
    const header = activeEnvelope ? inspectEnvelopeHeader(activeEnvelope) : null;
    state.loadedHeader = header && header.ok ? header : null;
    state.openShowOptionalKeyFile = false;
    clearBytes(state.openKeyFileBytes);
    state.openKeyFileBytes = null;
    state.openKeyFileName = '';

    wipeUnlockedMemory();
    state.screen = 'locked';
    state.portalTab = 'open';
    state.portalError = '';
    if (!state.pendingLockedEnvelope) {
      state.isDirty = false;
    }
    render();
    const pwdInput = root.querySelector('input[type="password"]');
    if (pwdInput) {
      pwdInput.focus();
    }
    addToast(
      hadDirty && state.pendingLockedEnvelope ? tr('toastLockedDirty') : tr('toastLocked'),
      isIdle && hadDirty ? 'warning' : 'info'
    );
  }

  function enterUnlockedSession({ vaultObj, baseKey, keyFileDigest, usesKeyFile, envelope, fileName, fileHandle, isDirty }) {
    clearBytes(state.openKeyFileBytes);
    state.openKeyFileBytes = null;
    clearBytes(state.createKeyFileBytes);
    state.createKeyFileBytes = null;
    state.loadedRawText = '';
    state.pendingLockedEnvelope = null;
    state.lockedEnvelope = null;
    const envHeader = envelope ? inspectEnvelopeHeader(envelope) : null;
    if (envHeader && envHeader.ok) {
      state.loadedHeader = envHeader;
    }

    state.vault = normalizeVault(vaultObj);
    state.baseKey = baseKey;
    state.keyFileDigest = keyFileDigest;
    state.usesKeyFile = usesKeyFile;
    state.lastEnvelope = envelope;
    state.loadedFileName = fileName || 'passport-vault-go.dat';
    state.fileHandle = fileHandle || null;
    state.saveMode = state.fileHandle ? 'inplace' : 'download';
    state.isDirty = Boolean(isDirty);
    state.searchQuery = '';
    state.editorMode = null;
    state.editingId = null;
    state.revealedIds.clear();
    state.privacyShieldVisible = false;
    state.mobileDetailOpen = false;

    rebuildIndexAndFilter();
    state.selectedId = state.filteredEntries.length > 0 ? state.filteredEntries[0].id : null;
    state.screen = 'unlocked';

    idleManager.start(state.autoLockMs);
    privacyManager.setEnabled(state.privacyBlurEnabled);
    privacyManager.start();
    render();
  }

  async function handleVaultFileLoaded(fileInfo) {
    if (state.pendingLockedEnvelope) {
      if (!window.confirm(tr('errDiscardConfirm'))) {
        return;
      }
      state.pendingLockedEnvelope = null;
      state.isDirty = false;
    }
    const header = inspectEnvelopeHeader(fileInfo.text);
    if (!header.ok) {
      state.portalError = tr(header.errorCode);
      state.loadedFileName = fileInfo.name;
      state.loadedRawText = '';
      state.loadedHeader = null;
      state.lockedEnvelope = null;
      state.fileHandle = null;
      render();
      return;
    }

    state.loadedFileName = fileInfo.name;
    state.loadedRawText = fileInfo.text;
    state.loadedHeader = header;
    state.lockedEnvelope = null;
    state.fileHandle = fileInfo.handle || null;
    state.portalError = '';
    if (!header.usesKeyFile) {
      clearBytes(state.openKeyFileBytes);
      state.openKeyFileBytes = null;
      state.openKeyFileName = '';
      state.openShowOptionalKeyFile = false;
    }
    render();
  }

  async function handleUnlockSubmit(password) {
    if (state.busy) return;
    state.portalError = '';

    const source = resolveUnlockSource(state);
    if (!source) {
      state.portalError = tr('errNoFile');
      render();
      return;
    }

    if (!password) {
      state.portalError = tr('errEmptyPassword');
      render();
      return;
    }
    const pwCheck = validateMasterPassword(password);
    if (!pwCheck.ok) {
      state.portalError = tr(pwCheck.errorCode);
      render();
      return;
    }

    state.busy = true;
    render();
    try {
      const result = await decryptVaultEnvelope(source, password, state.openKeyFileBytes);
      const wasDirty = Boolean(state.pendingLockedEnvelope);
      enterUnlockedSession({
        vaultObj: result.vault,
        baseKey: result.baseKey,
        keyFileDigest: result.keyFileDigest,
        usesKeyFile: result.usesKeyFile,
        envelope: result.envelope,
        fileName: state.loadedFileName || 'passport-vault-go.dat',
        fileHandle: state.fileHandle,
        isDirty: wasDirty
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : 'errUnlockFailed';
      state.portalError = tr(code);
    } finally {
      state.busy = false;
      render();
    }
  }

  async function handleCreateSubmit(password, confirmPassword) {
    if (state.busy) return;
    state.portalError = '';

    if (!password) {
      state.portalError = tr('errEmptyPassword');
      render();
      return;
    }
    const pwCheck = validateMasterPassword(password);
    if (!pwCheck.ok) {
      state.portalError = tr(pwCheck.errorCode);
      render();
      return;
    }
    if (password !== confirmPassword) {
      state.portalError = tr('errPasswordMismatch');
      render();
      return;
    }
    if (state.createUseKeyFile && (!state.createKeyFileBytes || state.createKeyFileBytes.byteLength === 0)) {
      state.portalError = tr('errKeyFileRequired');
      render();
      return;
    }

    state.busy = true;
    render();
    try {
      const emptyVault = createEmptyVault();
      const keyBytes = state.createUseKeyFile ? state.createKeyFileBytes : null;
      const encrypted = await encryptVault(emptyVault, password, keyBytes);
      const saveResult = await saveVaultToDisk(
        encrypted.serialized,
        'passport-vault-go.dat',
        null,
        { preferSavePicker: true }
      );
      if (saveResult.mode === 'canceled') {
        state.busy = false;
        render();
        return;
      }

      enterUnlockedSession({
        vaultObj: emptyVault,
        baseKey: encrypted.baseKey,
        keyFileDigest: encrypted.keyFileDigest,
        usesKeyFile: encrypted.usesKeyFile,
        envelope: encrypted.envelope,
        fileName: saveResult.filename,
        fileHandle: saveResult.handle,
        isDirty: false
      });

      if (saveResult.mode === 'inplace') {
        addToast(tr('toastSavedInPlace', { name: saveResult.filename }), 'success');
      } else {
        addToast(tr('toastSavedDownload', { name: saveResult.filename }), 'success');
      }
    } catch (err) {
      const code = err instanceof Error ? err.message : 'errUnlockFailed';
      state.portalError = tr(code);
    } finally {
      state.busy = false;
      render();
    }
  }

  async function handleSaveVault(forceDownload = false) {
    if (!state.vault || !state.baseKey || state.busy) return;
    state.busy = true;
    render();
    try {
      const plainObj = serializeVaultPlaintext(state.vault);
      const { envelope, serialized } = await encryptVaultWithBaseKey(
        plainObj,
        state.baseKey,
        state.usesKeyFile
      );
      const res = await saveVaultToDisk(
        serialized,
        state.loadedFileName || 'passport-vault-go.dat',
        state.fileHandle,
        { forceDownload, preferSavePicker: forceDownload }
      );
      if (res.mode === 'canceled') {
        return;
      }
      state.lastEnvelope = envelope;
      state.loadedFileName = res.filename || state.loadedFileName;
      if (res.handle) {
        state.fileHandle = res.handle;
        state.saveMode = 'inplace';
      }
      state.isDirty = false;
      if (res.mode === 'inplace') {
        addToast(tr('toastSavedInPlace', { name: state.loadedFileName }), 'success');
      } else if (res.mode === 'fallback-download') {
        addToast(tr('toastSaveFallbackDownload', { name: state.loadedFileName }), 'warning', 4800);
      } else {
        addToast(tr('toastSavedDownload', { name: state.loadedFileName }), 'success');
      }
    } finally {
      state.busy = false;
      render();
    }
  }

  async function handleChangeMasterPassword(currentPwd, nextPwd, confirmNextPwd) {
    if (state.busy) return;
    state.modalError = '';

    if (!currentPwd || !nextPwd) {
      state.modalError = tr('errEmptyPassword');
      render();
      return;
    }
    const nextValid = validateMasterPassword(nextPwd);
    if (!nextValid.ok) {
      state.modalError = tr(nextValid.errorCode);
      render();
      return;
    }
    if (nextPwd !== confirmNextPwd) {
      state.modalError = tr('errPasswordMismatch');
      render();
      return;
    }

    state.busy = true;
    render();
    try {
      const verified = await verifyCurrentPassword(state.lastEnvelope, currentPwd, state.keyFileDigest);
      if (!verified) {
        state.modalError = tr('errCurrentPwdWrong');
        return;
      }
      const nextBaseKey = await importBaseKey(nextPwd, state.keyFileDigest);
      const plainObj = serializeVaultPlaintext(state.vault);
      const { envelope } = await encryptVaultWithBaseKey(plainObj, nextBaseKey, state.usesKeyFile);
      state.baseKey = nextBaseKey;
      state.lastEnvelope = envelope;
      state.isDirty = true;
      state.modal = null;
      state.modalError = '';
      addToast(tr('toastPwdChanged'), 'warning', 4500);
    } finally {
      state.busy = false;
      render();
    }
  }

  function scheduleSearchUpdate(nextQuery) {
    state.searchQuery = nextQuery;
    if (searchRafId !== null) {
      cancelAnimationFrame(searchRafId);
    }
    searchRafId = requestAnimationFrame(() => {
      searchRafId = null;
      state.filteredEntries = searchVaultEntries(state.searchIndex, state.searchQuery);
      if (state.filteredEntries.length > 0 && !state.filteredEntries.some((e) => e.id === state.selectedId)) {
        state.selectedId = state.filteredEntries[0].id;
      } else if (state.filteredEntries.length === 0) {
        state.selectedId = null;
      }
      renderSidebarListOnly();
      renderDetailOnly();
    });
  }

  function renderUnsupported() {
    return el('div', { className: 'portal-shell' }, [
      el('div', { className: 'portal-topbar' }, [
        el('div', { className: 'brand-mark' }, [
          el('span', { className: 'brand-icon' }, svgIcon('shield')),
          el('span', { textContent: tr('appName') })
        ]),
        renderTopUtilityControls()
      ]),
      el('div', { className: 'portal-main' }, [
        el('div', { className: 'portal-card' }, [
          el('div', { className: 'banner banner-danger' }, [
            svgIcon('alert'),
            el('div', { className: 'banner-body' }, [
              el('div', { className: 'banner-title', textContent: tr('unsupportedTitle') }),
              el('div', { textContent: tr('unsupportedDesc') })
            ])
          ]),
          el('p', { style: { fontWeight: '600', marginBottom: '6px' }, textContent: tr('unsupportedHintTitle') }),
          el('ul', { style: { margin: '0', paddingLeft: '20px', color: 'var(--text-secondary)' } }, [
            el('li', { textContent: tr('unsupportedHint1') }),
            el('li', { textContent: tr('unsupportedHint2') })
          ])
        ])
      ])
    ]);
  }

  function renderTopUtilityControls() {
    return el('div', { className: 'topbar-actions' }, [
      el('button', {
        type: 'button',
        className: 'btn btn-sm',
        title: tr('langSwitchTitle'),
        textContent: tr('langSwitchLabel'),
        onClick: () => {
          state.lang = state.lang === 'zh' ? 'en' : 'zh';
          render();
        }
      }),
      el('button', {
        type: 'button',
        className: 'btn btn-sm',
        onClick: () => {
          state.theme = state.theme === 'dark' ? 'light' : 'dark';
          applyTheme();
          render();
        }
      }, [
        svgIcon(state.theme === 'dark' ? 'sun' : 'moon'),
        el('span', { textContent: state.theme === 'dark' ? tr('themeLight') : tr('themeDark') })
      ])
    ]);
  }

  function renderPortal() {
    const isPending = Boolean(state.pendingLockedEnvelope);
    const isLockedVault = Boolean(!isPending && state.lockedEnvelope);
    let openPwdInput;
    let createPwdInput;
    let createConfirmInput;
    let createStrengthHost;

    const handleDropFiles = async (fileList) => {
      if (!fileList || fileList.length === 0) return;
      const file = fileList[0];
      const info = await readDroppedVaultFile(file);
      state.portalTab = 'open';
      await handleVaultFileLoaded(info);
    };

    const dropZone = el('div', {
      className: 'drop-zone',
      onDragover: (e) => {
        e.preventDefault();
        dropZone.classList.add('drag-over');
      },
      onDragleave: () => dropZone.classList.remove('drag-over'),
      onDrop: (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropZone.classList.remove('drag-over');
        if (e.dataTransfer && e.dataTransfer.files) {
          void handleDropFiles(e.dataTransfer.files);
        }
      }
    }, [
      svgIcon('upload', 'icon-lg'),
      el('div', { className: 'drop-zone-title', textContent: tr('dropZoneTitle') }),
      el('p', { className: 'drop-zone-sub', textContent: tr('dropZoneSub') }),
      el('button', {
        type: 'button',
        className: 'btn',
        onClick: async () => {
          const picked = await pickVaultFile();
          if (picked) {
            await handleVaultFileLoaded(picked);
          }
        }
      }, [
        svgIcon('upload'),
        el('span', { textContent: tr('btnChooseVault') })
      ])
    ]);

    const openTabContent = () => {
      const children = [];

      if (isPending) {
        children.push(el('div', { className: 'banner banner-warning' }, [
          svgIcon('lock'),
          el('div', { className: 'banner-body' }, [
            el('div', { className: 'banner-title', textContent: tr('pendingLockBannerTitle') }),
            el('div', { textContent: tr('pendingLockBannerDesc') }),
            el('div', { style: { marginTop: '8px' } }, [
              el('button', {
                type: 'button',
                className: 'btn btn-sm',
                textContent: tr('discardPendingBtn'),
                onClick: () => {
                  if (window.confirm(tr('errDiscardConfirm'))) {
                    clearLoadedPortalFile();
                    render();
                  }
                }
              })
            ])
          ])
        ]));
      } else if (isLockedVault) {
        children.push(el('div', { className: 'banner banner-accent' }, [
          svgIcon('lock'),
          el('div', { className: 'banner-body' }, [
            el('div', { className: 'banner-title', textContent: tr('lockedBannerTitle') }),
            el('div', { textContent: tr('lockedBannerDesc') }),
            el('div', { style: { marginTop: '8px' } }, [
              el('button', {
                type: 'button',
                className: 'btn btn-sm',
                textContent: tr('switchVaultFileBtn'),
                onClick: () => {
                  clearLoadedPortalFile();
                  render();
                }
              })
            ])
          ])
        ]));
      } else {
        children.push(dropZone);
      }

      if (state.loadedHeader) {
        children.push(el('div', { className: 'file-meta-card' }, [
          el('div', { className: 'file-meta-row' }, [
            el('span', { className: 'file-meta-name', textContent: state.loadedFileName || 'passport-vault-go.dat' }),
            el('span', { className: 'badge badge-accent', textContent: tr('fileSelectedBadge') })
          ]),
          el('div', {
            className: 'field-hint',
            textContent: tr('fileInspectSummary', {
              format: state.loadedHeader.format,
              version: state.loadedHeader.version,
              iterations: state.loadedHeader.iterations.toLocaleString()
            })
          })
        ]));
      }

      const needsKeyFile = Boolean(state.loadedHeader && state.loadedHeader.usesKeyFile);
      if (needsKeyFile || state.openShowOptionalKeyFile) {
        children.push(el('div', { className: needsKeyFile ? 'keyfile-box required' : 'keyfile-box' }, [
          el('div', {
            style: { fontWeight: '600', fontSize: '13px' },
            textContent: needsKeyFile ? tr('keyFileRequiredNotice') : tr('keyFileOptionalToggle')
          }),
          state.openKeyFileBytes
            ? el('div', {
                className: 'field-hint',
                style: { marginTop: '6px', color: 'var(--text)' },
                textContent: tr('keyFileSelected', { name: state.openKeyFileName, bytes: state.openKeyFileBytes.byteLength })
              })
            : null,
          el('div', { className: 'keyfile-actions' }, [
            el('button', {
              type: 'button',
              className: 'btn btn-sm',
              onClick: async () => {
                const kf = await pickBinaryKeyFile();
                if (kf) {
                  clearBytes(state.openKeyFileBytes);
                  state.openKeyFileName = kf.name;
                  state.openKeyFileBytes = kf.bytes;
                  state.portalError = '';
                  render();
                }
              }
            }, [svgIcon('key'), el('span', { textContent: tr('btnChooseKeyFile') })]),
            state.openKeyFileBytes
              ? el('button', {
                  type: 'button',
                  className: 'btn btn-sm btn-ghost',
                  textContent: tr('btnClearKeyFile'),
                  onClick: () => {
                    clearBytes(state.openKeyFileBytes);
                    state.openKeyFileBytes = null;
                    state.openKeyFileName = '';
                    render();
                  }
                })
              : null
          ])
        ]));
      } else if (!isPending && !isLockedVault) {
        children.push(el('div', { style: { marginBottom: '12px' } }, [
          el('button', {
            type: 'button',
            className: 'btn btn-sm btn-ghost',
            textContent: `+ ${tr('keyFileOptionalToggle')}`,
            onClick: () => {
              state.openShowOptionalKeyFile = true;
              render();
            }
          })
        ]));
      }

      const asciiErrEl = el('div', { className: 'field-error', style: { display: 'none' } });
      openPwdInput = el('input', {
        type: 'password',
        className: 'input input-mono',
        placeholder: tr('masterPasswordPlaceholder'),
        autocomplete: 'current-password',
        spellcheck: 'false',
        autocorrect: 'off',
        autocapitalize: 'off',
        onInput: () => {
          const check = validateMasterPassword(openPwdInput.value);
          if (!check.ok) {
            asciiErrEl.textContent = tr(check.errorCode);
            asciiErrEl.style.display = 'block';
          } else {
            asciiErrEl.style.display = 'none';
          }
        }
      });

      const form = el('form', {
        onSubmit: (e) => {
          e.preventDefault();
          void handleUnlockSubmit(openPwdInput.value);
        }
      }, [
        ...children,
        el('div', { className: 'field' }, [
          el('label', { textContent: tr('masterPasswordLabel') }),
          openPwdInput,
          asciiErrEl
        ]),
        state.portalError
          ? el('div', { className: 'banner banner-danger', textContent: state.portalError })
          : null,
        el('button', {
          type: 'submit',
          className: 'btn btn-primary',
          style: { width: '100%', padding: '10px 14px' },
          disabled: state.busy
        }, [
          svgIcon('unlock'),
          el('span', { textContent: state.busy ? tr('btnUnlocking') : tr('btnUnlock') })
        ])
      ]);
      return form;
    };

    const createTabContent = () => {
      const asciiErrEl = el('div', { className: 'field-error', style: { display: 'none' } });
      createStrengthHost = el('div');

      const updateStrength = (val) => {
        while (createStrengthHost.firstChild) {
          createStrengthHost.removeChild(createStrengthHost.firstChild);
        }
        createStrengthHost.appendChild(createStrengthBar(val, state.lang));
      };

      createPwdInput = el('input', {
        type: 'password',
        className: 'input input-mono',
        placeholder: tr('masterPasswordPlaceholder'),
        autocomplete: 'new-password',
        spellcheck: 'false',
        autocorrect: 'off',
        autocapitalize: 'off',
        onInput: () => {
          const check = validateMasterPassword(createPwdInput.value);
          if (!check.ok) {
            asciiErrEl.textContent = tr(check.errorCode);
            asciiErrEl.style.display = 'block';
          } else {
            asciiErrEl.style.display = 'none';
          }
          updateStrength(createPwdInput.value);
        }
      });
      updateStrength('');

      createConfirmInput = el('input', {
        type: 'password',
        className: 'input input-mono',
        placeholder: tr('confirmPasswordPlaceholder'),
        autocomplete: 'new-password',
        spellcheck: 'false',
        autocorrect: 'off',
        autocapitalize: 'off'
      });

      return el('form', {
        onSubmit: (e) => {
          e.preventDefault();
          void handleCreateSubmit(createPwdInput.value, createConfirmInput.value);
        }
      }, [
        el('div', { className: 'field' }, [
          el('label', { textContent: tr('masterPasswordLabel') }),
          createPwdInput,
          createStrengthHost,
          asciiErrEl,
          el('div', { className: 'field-hint', textContent: tr('asciiOnlyHint') })
        ]),
        el('div', { className: 'field' }, [
          el('label', { textContent: tr('confirmPasswordLabel') }),
          createConfirmInput
        ]),
        el('div', { className: 'keyfile-box' }, [
          el('label', { className: 'checkbox-row' }, [
            el('input', {
              type: 'checkbox',
              checked: state.createUseKeyFile,
              onChange: (e) => {
                state.createUseKeyFile = e.target.checked;
                if (!state.createUseKeyFile) {
                  clearBytes(state.createKeyFileBytes);
                  state.createKeyFileBytes = null;
                  state.createKeyFileName = '';
                }
                render();
              }
            }),
            el('span', {}, [
              el('strong', { textContent: tr('createKeyFileCheck') }),
              el('div', { className: 'field-hint', textContent: tr('createKeyFileDesc') })
            ])
          ]),
          state.createUseKeyFile
            ? el('div', {}, [
                state.createKeyFileBytes
                  ? el('div', {
                      className: 'field-hint',
                      style: { marginTop: '8px', color: 'var(--text)' },
                      textContent: tr('keyFileSelected', { name: state.createKeyFileName, bytes: state.createKeyFileBytes.byteLength })
                    })
                  : null,
                el('div', { className: 'keyfile-actions' }, [
                  el('button', {
                    type: 'button',
                    className: 'btn btn-sm btn-primary',
                    onClick: () => {
                      clearBytes(state.createKeyFileBytes);
                      const bytes = generateRandomKeyFileBytes();
                      state.createKeyFileBytes = bytes;
                      state.createKeyFileName = 'vault.key';
                      downloadBinaryFile(bytes, 'vault.key');
                      addToast(tr('toastKeyFileCreated', { name: 'vault.key' }), 'success', 4500);
                      render();
                    }
                  }, [svgIcon('key'), el('span', { textContent: tr('btnGenKeyFile') })]),
                  el('button', {
                    type: 'button',
                    className: 'btn btn-sm',
                    onClick: async () => {
                      const kf = await pickBinaryKeyFile();
                      if (kf) {
                        clearBytes(state.createKeyFileBytes);
                        state.createKeyFileBytes = kf.bytes;
                        state.createKeyFileName = kf.name;
                        render();
                      }
                    }
                  }, [el('span', { textContent: tr('btnChooseKeyFile') })])
                ]),
                el('div', {
                  className: 'field-hint',
                  style: { marginTop: '8px', color: 'var(--warning)' },
                  textContent: tr('keyFileBackupWarn')
                })
              ])
            : null
        ]),
        state.portalError
          ? el('div', { className: 'banner banner-danger', textContent: state.portalError })
          : null,
        el('button', {
          type: 'submit',
          className: 'btn btn-primary',
          style: { width: '100%', padding: '10px 14px' },
          disabled: state.busy
        }, [
          svgIcon('shield'),
          el('span', { textContent: state.busy ? tr('btnCreating') : tr('btnCreateVault') })
        ])
      ]);
    };

    return el('div', { className: 'portal-shell' }, [
      el('div', { className: 'portal-topbar' }, [
        el('div', { className: 'brand-mark' }, [
          el('span', { className: 'brand-icon' }, svgIcon('shield')),
          el('span', { textContent: tr('appName') }),
          el('span', {
            className: 'badge',
            textContent: tr('versionLabel', { version: window.__PASSPORTVAULT_VERSION__ || 'dev' })
          })
        ]),
        renderTopUtilityControls()
      ]),
      el('div', { className: 'portal-main' }, [
        el('div', { className: 'portal-card' }, [
          el('div', { className: 'portal-header' }, [
            el('h1', { className: 'portal-title', textContent: tr('appName') }),
            el('p', { className: 'portal-sub', textContent: tr('appSubtitle') })
          ]),
          isPending
            ? null
            : el('div', { className: 'tabs' }, [
                el('button', {
                  type: 'button',
                  className: state.portalTab === 'open' ? 'tab-btn active' : 'tab-btn',
                  textContent: tr('tabOpenVault'),
                  onClick: () => {
                    state.portalTab = 'open';
                    state.portalError = '';
                    render();
                  }
                }),
                el('button', {
                  type: 'button',
                  className: state.portalTab === 'create' ? 'tab-btn active' : 'tab-btn',
                  textContent: tr('tabCreateVault'),
                  onClick: () => {
                    state.portalTab = 'create';
                    state.portalError = '';
                    render();
                  }
                })
              ]),
          state.portalTab === 'create' && !isPending ? createTabContent() : openTabContent(),
          el('div', { className: 'portal-footer', textContent: tr('secZeroStorageNote') })
        ])
      ])
    ]);
  }

  function renderSidebarItems(container) {
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }

    const entries = state.filteredEntries;
    if (entries.length === 0) {
      container.appendChild(el('div', { className: 'sidebar-empty' }, [
        el('div', {
          style: { fontWeight: '600', color: 'var(--text)', marginBottom: '4px' },
          textContent: state.searchQuery ? tr('noSearchMatches', { query: state.searchQuery }) : tr('noEntriesTitle')
        }),
        state.searchQuery ? null : el('div', { textContent: tr('noEntriesDesc') })
      ]));
      return;
    }

    const useVirtual = entries.length > 200;
    if (!useVirtual) {
      const frag = document.createDocumentFragment();
      for (let i = 0; i < entries.length; i += 1) {
        frag.appendChild(buildEntryListItem(entries[i]));
      }
      container.appendChild(frag);
      return;
    }

    // Windowed rendering for very large vaults (200+ entries)
    const rowHeight = 58;
    const totalHeight = entries.length * rowHeight;
    const spacer = el('div', {
      className: 'entry-virtual-spacer',
      style: { height: `${totalHeight}px` }
    });
    const viewport = el('div', {
      style: { position: 'absolute', left: '0', right: '0', top: '0' }
    });
    spacer.appendChild(viewport);
    container.appendChild(spacer);

    const paintWindow = () => {
      const scrollTop = container.scrollTop || 0;
      const viewHeight = container.clientHeight || 520;
      const overscan = 8;
      const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
      const end = Math.min(entries.length, Math.ceil((scrollTop + viewHeight) / rowHeight) + overscan);
      viewport.style.transform = `translateY(${start * rowHeight}px)`;
      while (viewport.firstChild) {
        viewport.removeChild(viewport.firstChild);
      }
      const frag = document.createDocumentFragment();
      for (let i = start; i < end; i += 1) {
        const item = buildEntryListItem(entries[i]);
        item.style.height = `${rowHeight - 4}px`;
        frag.appendChild(item);
      }
      viewport.appendChild(frag);
    };

    container.addEventListener('scroll', paintWindow, { passive: true });
    paintWindow();
  }

  function buildEntryListItem(entry) {
    const isActive = state.editorMode === null && entry.id === state.selectedId;
    return el('button', {
      type: 'button',
      className: isActive ? 'entry-item active' : 'entry-item',
      onClick: () => {
        state.selectedId = entry.id;
        state.editorMode = null;
        state.editingId = null;
        state.editorError = '';
        state.mobileDetailOpen = true;
        render();
      }
    }, [
      el('div', { className: 'entry-item-name', textContent: entry.name }),
      el('div', { className: 'entry-item-user', textContent: entry.username || '—' })
    ]);
  }

  function renderDetailPaneContent() {
    if (state.editorMode === 'add' || state.editorMode === 'edit') {
      return renderEntryEditor();
    }

    const selected = state.vault && state.vault.entries.find((e) => e.id === state.selectedId);
    if (!selected) {
      return el('div', { className: 'empty-stage' }, [
        svgIcon('key', 'icon-lg'),
        el('h2', { textContent: state.vault && state.vault.entries.length === 0 ? tr('noEntriesTitle') : tr('selectEntryHintTitle') }),
        el('p', { textContent: state.vault && state.vault.entries.length === 0 ? tr('noEntriesDesc') : tr('selectEntryHintDesc') }),
        el('button', {
          type: 'button',
          className: 'btn btn-primary',
          onClick: () => openNewEntryEditor()
        }, [svgIcon('plus'), el('span', { textContent: tr('btnNewEntry') })])
      ]);
    }

    const isRevealed = state.revealedIds.has(selected.id);
    const strength = estimatePasswordStrength(selected.password);

    return el('div', { className: 'detail-container' }, [
      el('div', { className: 'detail-card' }, [
        el('div', { className: 'detail-header' }, [
          el('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', minWidth: '0' } }, [
            el('button', {
              type: 'button',
              className: 'btn btn-sm mobile-back-btn',
              onClick: () => {
                state.mobileDetailOpen = false;
                render();
              }
            }, [svgIcon('arrowLeft')]),
            el('h2', { className: 'detail-title', textContent: selected.name })
          ]),
          el('div', { className: 'detail-actions' }, [
            el('button', {
              type: 'button',
              className: 'btn btn-sm',
              onClick: () => {
                state.editorMode = 'edit';
                state.editingId = selected.id;
                state.editorError = '';
                state.generatorOpen = false;
                state.mobileDetailOpen = true;
                render();
              }
            }, [svgIcon('edit'), el('span', { textContent: tr('btnEdit') })]),
            el('button', {
              type: 'button',
              className: 'btn btn-sm btn-danger',
              onClick: () => {
                state.modal = { type: 'delete', entryId: selected.id, entryName: selected.name };
                state.modalError = '';
                render();
              }
            }, [svgIcon('trash'), el('span', { textContent: tr('btnDelete') })])
          ])
        ]),

        // Username row
        el('div', { className: 'detail-row' }, [
          el('div', { className: 'detail-row-head' }, [
            el('span', { className: 'detail-row-label', textContent: tr('fieldUsername') }),
            selected.username
              ? el('button', {
                  type: 'button',
                  className: 'btn btn-sm',
                  onClick: () => {
                    void clipboardManager.copySecret(selected.username, { isPassword: false });
                  }
                }, [svgIcon('copy'), el('span', { textContent: tr('btnCopy') })])
              : null
          ]),
          el('div', { className: 'detail-value', textContent: selected.username || '—' })
        ]),

        // Password row (plaintext never placed in DOM attributes when hidden)
        el('div', { className: 'detail-row' }, [
          el('div', { className: 'detail-row-head' }, [
            el('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, [
              el('span', { className: 'detail-row-label', textContent: tr('fieldPassword') }),
              selected.password
                ? el('span', {
                    className: `badge ${strength.score >= 3 ? 'badge-success' : (strength.score === 2 ? 'badge-warning' : 'badge-danger')}`,
                    textContent: tr(strength.labelKey)
                  })
                : null
            ]),
            el('div', { className: 'detail-row-actions' }, [
              el('button', {
                type: 'button',
                className: 'btn btn-sm',
                onClick: () => {
                  if (isRevealed) {
                    state.revealedIds.delete(selected.id);
                  } else {
                    state.revealedIds.add(selected.id);
                  }
                  renderDetailOnly();
                }
              }, [
                svgIcon(isRevealed ? 'eyeOff' : 'eye'),
                el('span', { textContent: isRevealed ? tr('btnHide') : tr('btnReveal') })
              ]),
              el('button', {
                type: 'button',
                className: 'btn btn-sm btn-primary',
                disabled: !selected.password,
                onClick: () => {
                  void clipboardManager.copySecret(selected.password, {
                    isPassword: true,
                    autoClearSeconds: state.clipboardAutoClearSec
                  });
                }
              }, [svgIcon('copy'), el('span', { textContent: tr('btnCopy') })])
            ])
          ]),
          el('div', {
            className: 'detail-value-mono',
            textContent: selected.password ? (isRevealed ? selected.password : '••••••••••••') : '—'
          })
        ]),

        // Notes row
        el('div', { className: 'detail-row' }, [
          el('div', { className: 'detail-row-head' }, [
            el('span', { className: 'detail-row-label', textContent: tr('fieldNotes') }),
            selected.notes
              ? el('button', {
                  type: 'button',
                  className: 'btn btn-sm',
                  onClick: () => {
                    void clipboardManager.copySecret(selected.notes, { isPassword: false });
                  }
                }, [svgIcon('copy'), el('span', { textContent: tr('btnCopy') })])
              : null
          ]),
          el('div', {
            className: 'detail-value detail-value-notes',
            textContent: selected.notes || '—'
          })
        ]),

        el('div', { className: 'detail-timestamps' }, [
          el('span', { textContent: `${tr('fieldCreatedAt')}: ${formatDateTime(selected.createdAt, state.lang)}` }),
          el('span', { textContent: `${tr('fieldUpdatedAt')}: ${formatDateTime(selected.updatedAt, state.lang)}` })
        ])
      ]),
      el('div', { className: 'shortcut-bar', textContent: tr('shortcutHint') })
    ]);
  }

  function openNewEntryEditor() {
    state.editorMode = 'add';
    state.editingId = null;
    state.editorError = '';
    state.generatorOpen = false;
    state.mobileDetailOpen = true;
    render();
  }

  function renderEntryEditor() {
    const isEdit = state.editorMode === 'edit';
    const current = isEdit && state.vault
      ? state.vault.entries.find((e) => e.id === state.editingId)
      : null;

    if (isEdit && !current) {
      state.editorMode = null;
      return renderDetailPaneContent();
    }

    let editorPwdVisible = false;
    const nameInput = el('input', {
      type: 'text',
      className: 'input',
      value: current ? current.name : '',
      placeholder: tr('fieldNamePlaceholder'),
      autocomplete: 'off',
      spellcheck: 'false'
    });
    const userInput = el('input', {
      type: 'text',
      className: 'input',
      value: current ? current.username : '',
      placeholder: tr('fieldUsernamePlaceholder'),
      autocomplete: 'off',
      spellcheck: 'false'
    });
    const pwdStrengthHost = el('div');
    const updatePwdStrength = (val) => {
      while (pwdStrengthHost.firstChild) pwdStrengthHost.removeChild(pwdStrengthHost.firstChild);
      const effective = isEdit && val === '' && current ? current.password : val;
      pwdStrengthHost.appendChild(createStrengthBar(effective, state.lang));
    };

    const pwdInput = el('input', {
      type: 'password',
      className: 'input input-mono',
      value: '',
      placeholder: isEdit ? tr('fieldPasswordKeepHint') : tr('fieldPasswordPlaceholder'),
      autocomplete: 'new-password',
      spellcheck: 'false',
      autocorrect: 'off',
      autocapitalize: 'off',
      onInput: () => updatePwdStrength(pwdInput.value)
    });
    updatePwdStrength('');

    const togglePwdBtn = el('button', {
      type: 'button',
      className: 'btn',
      onClick: () => {
        editorPwdVisible = !editorPwdVisible;
        pwdInput.type = editorPwdVisible ? 'text' : 'password';
        while (togglePwdBtn.firstChild) togglePwdBtn.removeChild(togglePwdBtn.firstChild);
        togglePwdBtn.appendChild(svgIcon(editorPwdVisible ? 'eyeOff' : 'eye'));
      }
    }, [svgIcon('eye')]);

    const notesInput = el('textarea', {
      className: 'textarea',
      value: current ? current.notes : '',
      placeholder: tr('fieldNotesPlaceholder')
    });

    const genHost = el('div');
    const refreshGenPreview = () => {
      try {
        state.genPreview = generateStrongPassword(state.genOpts);
      } catch {
        state.genPreview = '';
      }
    };
    if (state.generatorOpen && !state.genPreview) {
      refreshGenPreview();
    }

    const renderGeneratorPanel = () => {
      while (genHost.firstChild) genHost.removeChild(genHost.firstChild);
      if (!state.generatorOpen) return;

      const lengthLabel = el('strong', { textContent: tr('genLength', { len: state.genOpts.length }) });
      const previewEl = el('div', { className: 'gen-preview', textContent: state.genPreview || '—' });

      const makeOptCheck = (optKey, labelKey) => el('label', { className: 'checkbox-row' }, [
        el('input', {
          type: 'checkbox',
          checked: state.genOpts[optKey],
          onChange: (e) => {
            state.genOpts[optKey] = e.target.checked;
            refreshGenPreview();
            renderGeneratorPanel();
          }
        }),
        el('span', { textContent: tr(labelKey) })
      ]);

      genHost.appendChild(el('div', { className: 'generator-panel' }, [
        previewEl,
        el('div', { className: 'gen-slider-row' }, [
          lengthLabel,
          el('input', {
            type: 'range',
            min: '8',
            max: '64',
            value: String(state.genOpts.length),
            onInput: (e) => {
              state.genOpts.length = Number(e.target.value);
              lengthLabel.textContent = tr('genLength', { len: state.genOpts.length });
              refreshGenPreview();
              previewEl.textContent = state.genPreview || tr('errGenNeedCharset');
            }
          })
        ]),
        el('div', { className: 'gen-grid' }, [
          makeOptCheck('upper', 'genUpper'),
          makeOptCheck('lower', 'genLower'),
          makeOptCheck('digits', 'genDigits'),
          makeOptCheck('symbols', 'genSymbols'),
          makeOptCheck('excludeAmbiguous', 'genExcludeAmbiguous')
        ]),
        el('div', { style: { display: 'flex', gap: '8px', justifyContent: 'flex-end' } }, [
          el('button', {
            type: 'button',
            className: 'btn btn-sm',
            onClick: () => {
              refreshGenPreview();
              previewEl.textContent = state.genPreview || tr('errGenNeedCharset');
            }
          }, [svgIcon('refresh'), el('span', { textContent: tr('genRegenerate') })]),
          el('button', {
            type: 'button',
            className: 'btn btn-sm btn-primary',
            disabled: !state.genPreview,
            onClick: () => {
              if (!state.genPreview) return;
              pwdInput.value = state.genPreview;
              updatePwdStrength(pwdInput.value);
            }
          }, [el('span', { textContent: tr('genUse') })])
        ])
      ]));
    };
    renderGeneratorPanel();

    return el('div', { className: 'detail-container' }, [
      el('div', { className: 'detail-card' }, [
        el('div', { className: 'detail-header' }, [
          el('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } }, [
            el('button', {
              type: 'button',
              className: 'btn btn-sm mobile-back-btn',
              onClick: () => {
                state.editorMode = null;
                state.mobileDetailOpen = Boolean(state.selectedId);
                render();
              }
            }, [svgIcon('arrowLeft')]),
            el('h2', { className: 'detail-title', textContent: isEdit ? tr('btnEdit') : tr('btnNewEntry') })
          ])
        ]),
        el('form', {
          onSubmit: (e) => {
            e.preventDefault();
            try {
              if (isEdit) {
                const updated = updateVaultEntry(state.vault, current.id, {
                  name: nameInput.value,
                  username: userInput.value,
                  password: pwdInput.value,
                  keepPasswordIfEmpty: true,
                  notes: notesInput.value
                });
                state.selectedId = updated.id;
                addToast(tr('toastEntryUpdated', { name: updated.name }), 'success');
              } else {
                const added = addVaultEntry(state.vault, {
                  name: nameInput.value,
                  username: userInput.value,
                  password: pwdInput.value,
                  notes: notesInput.value
                });
                state.selectedId = added.id;
                addToast(tr('toastEntryAdded', { name: added.name }), 'success');
              }
              state.isDirty = true;
              state.editorMode = null;
              state.editingId = null;
              state.editorError = '';
              rebuildIndexAndFilter();
              render();
            } catch (err) {
              const code = err instanceof Error ? err.message : 'errEntryNameRequired';
              state.editorError = tr(code);
              render();
            }
          }
        }, [
          el('div', { className: 'field' }, [
            el('label', { textContent: tr('fieldName') }),
            nameInput
          ]),
          el('div', { className: 'field' }, [
            el('label', { textContent: tr('fieldUsername') }),
            userInput
          ]),
          el('div', { className: 'field' }, [
            el('div', { className: 'field-label-row' }, [
              el('label', { textContent: tr('fieldPassword') }),
              el('button', {
                type: 'button',
                className: 'btn btn-sm btn-ghost',
                onClick: () => {
                  state.generatorOpen = !state.generatorOpen;
                  if (state.generatorOpen && !state.genPreview) {
                    refreshGenPreview();
                  }
                  renderGeneratorPanel();
                }
              }, [svgIcon('key'), el('span', { textContent: tr('genToggle') })])
            ]),
            el('div', { className: 'input-group' }, [pwdInput, togglePwdBtn]),
            pwdStrengthHost,
            genHost
          ]),
          el('div', { className: 'field' }, [
            el('label', { textContent: tr('fieldNotes') }),
            notesInput
          ]),
          state.editorError
            ? el('div', { className: 'banner banner-danger', textContent: state.editorError })
            : null,
          el('div', { className: 'form-actions' }, [
            el('button', {
              type: 'button',
              className: 'btn',
              textContent: tr('btnCancel'),
              onClick: () => {
                state.editorMode = null;
                state.editingId = null;
                state.editorError = '';
                render();
              }
            }),
            el('button', {
              type: 'submit',
              className: 'btn btn-primary'
            }, [svgIcon('save'), el('span', { textContent: tr('btnSaveEntry') })])
          ])
        ])
      ])
    ]);
  }

  function renderWorkbench() {
    const totalCount = state.vault ? state.vault.entries.length : 0;
    const shownCount = state.filteredEntries.length;
    const countText = state.searchQuery.trim()
      ? tr('searchFilteredCount', { shown: shownCount, total: totalCount })
      : tr('searchCount', { count: totalCount });

    const searchInput = el('input', {
      id: 'vault-search-input',
      type: 'search',
      className: 'input',
      value: state.searchQuery,
      placeholder: tr('searchPlaceholder'),
      autocomplete: 'off',
      spellcheck: 'false',
      onInput: (e) => scheduleSearchUpdate(e.target.value)
    });

    const scrollList = el('div', { className: 'entry-list-scroll' });
    listScrollEl = scrollList;
    renderSidebarItems(scrollList);

    const detailPane = el('main', { id: 'detail-pane-host', className: 'detail-pane' }, [
      renderDetailPaneContent()
    ]);

    return el('div', {
      className: state.mobileDetailOpen ? 'workbench mobile-detail-open' : 'workbench'
    }, [
      el('header', { className: 'app-header' }, [
        el('div', { className: 'header-left' }, [
          el('span', { className: 'brand-icon' }, svgIcon('shield')),
          el('span', { className: 'vault-filename', textContent: state.loadedFileName }),
          el('span', {
            className: state.isDirty ? 'badge badge-warning' : 'badge badge-success',
            textContent: state.isDirty ? tr('statusUnsaved') : tr('statusSaved')
          }),
          el('span', {
            className: 'badge hide-sm',
            textContent: state.saveMode === 'inplace' ? tr('modeInPlace') : tr('modeDownload')
          })
        ]),
        el('div', { className: 'header-right' }, [
          el('button', {
            type: 'button',
            className: state.isDirty ? 'btn btn-sm btn-primary btn-pulse' : 'btn btn-sm btn-primary',
            disabled: state.busy,
            onClick: () => { void handleSaveVault(false); }
          }, [svgIcon('save'), el('span', { textContent: tr('btnSave') })]),
          el('button', {
            type: 'button',
            className: 'btn btn-sm hide-sm',
            disabled: state.busy,
            onClick: () => { void handleSaveVault(true); }
          }, [svgIcon('download'), el('span', { textContent: tr('btnSaveAs') })]),
          el('button', {
            type: 'button',
            className: 'btn btn-sm hide-sm',
            onClick: () => {
              state.modal = { type: 'changePwd' };
              state.modalError = '';
              render();
            }
          }, [svgIcon('key'), el('span', { textContent: tr('btnChangePwd') })]),
          el('button', {
            type: 'button',
            className: 'btn btn-sm',
            onClick: () => {
              state.modal = { type: 'security' };
              state.modalError = '';
              render();
            }
          }, [svgIcon('settings'), el('span', { className: 'hide-sm', textContent: tr('btnSecurity') })]),
          el('button', {
            type: 'button',
            className: 'btn btn-sm',
            title: tr('langSwitchTitle'),
            textContent: tr('langSwitchLabel'),
            onClick: () => {
              state.lang = state.lang === 'zh' ? 'en' : 'zh';
              render();
            }
          }),
          el('button', {
            type: 'button',
            className: 'btn btn-sm',
            onClick: () => {
              state.theme = state.theme === 'dark' ? 'light' : 'dark';
              applyTheme();
              render();
            }
          }, [svgIcon(state.theme === 'dark' ? 'sun' : 'moon')]),
          el('button', {
            type: 'button',
            className: 'btn btn-sm btn-danger',
            onClick: () => { void lockVault(false); }
          }, [svgIcon('lock'), el('span', { textContent: tr('btnLock') })])
        ])
      ]),
      el('div', { className: 'workspace-grid' }, [
        el('aside', { className: 'sidebar' }, [
          el('div', { className: 'sidebar-top' }, [
            el('div', { className: 'search-box' }, [
              el('span', { className: 'search-icon' }, svgIcon('search')),
              searchInput
            ]),
            el('div', { className: 'sidebar-meta' }, [
              el('span', { id: 'sidebar-count-text', textContent: countText }),
              el('button', {
                type: 'button',
                className: 'btn btn-sm btn-primary',
                onClick: () => openNewEntryEditor()
              }, [svgIcon('plus'), el('span', { textContent: tr('btnNewEntry') })])
            ])
          ]),
          scrollList
        ]),
        detailPane
      ])
    ]);
  }

  function renderModal() {
    if (!state.modal) return null;
    const modal = state.modal;

    const closeModal = () => {
      state.modal = null;
      state.modalError = '';
      render();
    };

    if (modal.type === 'delete') {
      return el('div', {
        className: 'modal-backdrop',
        onClick: (e) => { if (e.target === e.currentTarget) closeModal(); }
      }, [
        el('div', { className: 'modal-card', role: 'dialog', 'aria-modal': 'true' }, [
          el('h3', { className: 'modal-title', textContent: tr('modalDeleteTitle') }),
          el('p', { className: 'modal-desc', textContent: tr('modalDeleteDesc', { name: modal.entryName }) }),
          el('div', { className: 'form-actions' }, [
            el('button', { type: 'button', className: 'btn', textContent: tr('btnCancel'), onClick: closeModal }),
            el('button', {
              type: 'button',
              className: 'btn btn-danger',
              textContent: tr('btnConfirmDelete'),
              onClick: () => {
                removeVaultEntry(state.vault, modal.entryId);
                state.isDirty = true;
                state.modal = null;
                state.revealedIds.delete(modal.entryId);
                rebuildIndexAndFilter();
                state.selectedId = state.filteredEntries.length > 0 ? state.filteredEntries[0].id : null;
                state.mobileDetailOpen = false;
                addToast(tr('toastEntryDeleted', { name: modal.entryName }), 'info');
                render();
              }
            })
          ])
        ])
      ]);
    }

    if (modal.type === 'changePwd') {
      const curInput = el('input', {
        type: 'password',
        className: 'input input-mono',
        autocomplete: 'current-password',
        spellcheck: 'false'
      });
      const strengthHost = el('div');
      const asciiErr = el('div', { className: 'field-error', style: { display: 'none' } });
      const nextInput = el('input', {
        type: 'password',
        className: 'input input-mono',
        autocomplete: 'new-password',
        spellcheck: 'false',
        onInput: () => {
          const chk = validateMasterPassword(nextInput.value);
          asciiErr.style.display = chk.ok ? 'none' : 'block';
          if (!chk.ok) asciiErr.textContent = tr(chk.errorCode);
          while (strengthHost.firstChild) strengthHost.removeChild(strengthHost.firstChild);
          strengthHost.appendChild(createStrengthBar(nextInput.value, state.lang));
        }
      });
      strengthHost.appendChild(createStrengthBar('', state.lang));
      const confirmInput = el('input', {
        type: 'password',
        className: 'input input-mono',
        autocomplete: 'new-password',
        spellcheck: 'false'
      });

      return el('div', {
        className: 'modal-backdrop',
        onClick: (e) => { if (e.target === e.currentTarget) closeModal(); }
      }, [
        el('div', { className: 'modal-card', role: 'dialog', 'aria-modal': 'true' }, [
          el('h3', { className: 'modal-title', textContent: tr('modalChangePwdTitle') }),
          el('p', { className: 'modal-desc', textContent: tr('modalChangePwdDesc') }),
          el('form', {
            onSubmit: (e) => {
              e.preventDefault();
              void handleChangeMasterPassword(curInput.value, nextInput.value, confirmInput.value);
            }
          }, [
            el('div', { className: 'field' }, [
              el('label', { textContent: tr('currentPwdLabel') }),
              curInput
            ]),
            el('div', { className: 'field' }, [
              el('label', { textContent: tr('newPwdLabel') }),
              nextInput,
              strengthHost,
              asciiErr
            ]),
            el('div', { className: 'field' }, [
              el('label', { textContent: tr('confirmNewPwdLabel') }),
              confirmInput
            ]),
            state.modalError
              ? el('div', { className: 'banner banner-danger', textContent: state.modalError })
              : null,
            el('div', { className: 'form-actions' }, [
              el('button', { type: 'button', className: 'btn', textContent: tr('btnCancel'), onClick: closeModal }),
              el('button', {
                type: 'submit',
                className: 'btn btn-primary',
                disabled: state.busy,
                textContent: tr('btnConfirmChangePwd')
              })
            ])
          ])
        ])
      ]);
    }

    if (modal.type === 'security') {
      const timeoutChoices = [
        { ms: 60 * 1000, label: tr('secAutoLock1') },
        { ms: 3 * 60 * 1000, label: tr('secAutoLock3') },
        { ms: 5 * 60 * 1000, label: tr('secAutoLock5') },
        { ms: 15 * 60 * 1000, label: tr('secAutoLock15') },
        { ms: 0, label: tr('secAutoLockOff') }
      ];

      const selectEl = el('select', {
        className: 'select',
        onChange: (e) => {
          state.autoLockMs = Number(e.target.value);
          idleManager.setTimeoutMs(state.autoLockMs);
        }
      }, timeoutChoices.map((opt) => el('option', {
        value: String(opt.ms),
        selected: state.autoLockMs === opt.ms,
        textContent: opt.label
      })));

      return el('div', {
        className: 'modal-backdrop',
        onClick: (e) => { if (e.target === e.currentTarget) closeModal(); }
      }, [
        el('div', { className: 'modal-card', role: 'dialog', 'aria-modal': 'true' }, [
          el('h3', { className: 'modal-title', textContent: tr('modalSecurityTitle') }),
          el('div', { className: 'field', style: { marginTop: '12px' } }, [
            el('label', { textContent: tr('secAutoLockLabel') }),
            selectEl
          ]),
          el('div', { className: 'field' }, [
            el('label', { className: 'checkbox-row' }, [
              el('input', {
                type: 'checkbox',
                checked: state.clipboardAutoClearSec > 0,
                onChange: (e) => {
                  state.clipboardAutoClearSec = e.target.checked ? 30 : 0;
                  render();
                }
              }),
              el('span', { textContent: tr('secClipboardLabel') })
            ])
          ]),
          el('div', { className: 'field' }, [
            el('label', { className: 'checkbox-row' }, [
              el('input', {
                type: 'checkbox',
                checked: state.privacyBlurEnabled,
                onChange: (e) => {
                  state.privacyBlurEnabled = e.target.checked;
                  privacyManager.setEnabled(state.privacyBlurEnabled);
                  render();
                }
              }),
              el('span', { textContent: tr('secPrivacyBlurLabel') })
            ])
          ]),
          el('div', { className: 'banner banner-accent' }, [
            svgIcon('shield'),
            el('div', { className: 'banner-body', textContent: tr('secZeroStorageNote') })
          ]),
          el('div', { className: 'form-actions' }, [
            el('button', {
              type: 'button',
              className: 'btn btn-primary',
              textContent: tr('btnClose'),
              onClick: closeModal
            })
          ])
        ])
      ]);
    }

    return null;
  }

  function renderPrivacyShield() {
    if (!state.privacyShieldVisible || state.screen !== 'unlocked') return null;
    return el('div', {
      className: 'privacy-shield',
      onClick: () => {
        state.privacyShieldVisible = false;
        render();
      }
    }, [
      el('div', { className: 'privacy-shield-card' }, [
        svgIcon('shield', 'icon-lg'),
        el('h2', { textContent: tr('privacyShieldTitle') }),
        el('p', { textContent: tr('privacyShieldDesc') })
      ])
    ]);
  }

  function buildToastStack() {
    const stack = el('div', { id: 'toast-stack-host', className: 'toast-stack' });
    if (state.clipboardNotice) {
      const cn = state.clipboardNotice;
      if (cn.kind === 'countdown') {
        stack.appendChild(el('div', { className: 'toast toast-warning' }, [
          el('span', { textContent: tr('clipboardCountdown', { sec: cn.sec }) }),
          el('button', {
            type: 'button',
            className: 'btn btn-sm',
            textContent: tr('clipboardClearNow'),
            onClick: () => { void clipboardManager.clearNow(); }
          })
        ]));
      } else if (cn.kind === 'cleared') {
        stack.appendChild(el('div', { className: 'toast toast-success' }, [
          el('span', { textContent: tr('clipboardCleared') })
        ]));
      } else if (cn.kind === 'pendingFocus') {
        stack.appendChild(el('div', { className: 'toast toast-warning' }, [
          el('span', { textContent: tr('clipboardPendingFocusClear') })
        ]));
      } else if (cn.kind === 'needsFocus') {
        stack.appendChild(el('div', { className: 'toast toast-warning' }, [
          el('span', { textContent: tr('clipboardNeedsFocus') }),
          el('button', {
            type: 'button',
            className: 'btn btn-sm',
            textContent: tr('clipboardClearNow'),
            onClick: () => { void clipboardManager.clearNow(); }
          })
        ]));
      }
    }
    for (let i = 0; i < state.toasts.length; i += 1) {
      const item = state.toasts[i];
      const cls = item.kind === 'danger'
        ? 'toast toast-danger'
        : (item.kind === 'success' ? 'toast toast-success' : (item.kind === 'warning' ? 'toast toast-warning' : 'toast'));
      stack.appendChild(el('div', { className: cls, textContent: item.message }));
    }
    return stack;
  }

  function renderToastsOnly() {
    const existing = document.getElementById('toast-stack-host');
    const next = buildToastStack();
    if (existing && existing.parentNode) {
      existing.parentNode.replaceChild(next, existing);
    } else {
      root.appendChild(next);
    }
  }

  function renderSidebarListOnly() {
    if (!listScrollEl) return;
    renderSidebarItems(listScrollEl);
    const countEl = document.getElementById('sidebar-count-text');
    if (countEl && state.vault) {
      const total = state.vault.entries.length;
      const shown = state.filteredEntries.length;
      countEl.textContent = state.searchQuery.trim()
        ? tr('searchFilteredCount', { shown, total })
        : tr('searchCount', { count: total });
    }
  }

  function renderDetailOnly() {
    const host = document.getElementById('detail-pane-host');
    if (!host) return;
    while (host.firstChild) {
      host.removeChild(host.firstChild);
    }
    host.appendChild(renderDetailPaneContent());
  }

  function render() {
    const activeId = document.activeElement ? document.activeElement.id : '';
    const scrollTop = listScrollEl ? listScrollEl.scrollTop : 0;

    while (root.firstChild) {
      root.removeChild(root.firstChild);
    }

    if (state.screen === 'unsupported') {
      root.appendChild(renderUnsupported());
    } else if (state.screen === 'locked') {
      root.appendChild(renderPortal());
    } else {
      root.appendChild(renderWorkbench());
      const modalNode = renderModal();
      if (modalNode) root.appendChild(modalNode);
      const shieldNode = renderPrivacyShield();
      if (shieldNode) root.appendChild(shieldNode);
    }

    root.appendChild(buildToastStack());

    if (listScrollEl && scrollTop > 0) {
      listScrollEl.scrollTop = scrollTop;
    }
    if (activeId === 'vault-search-input') {
      const elFocus = document.getElementById('vault-search-input');
      if (elFocus) {
        elFocus.focus();
        elFocus.setSelectionRange(elFocus.value.length, elFocus.value.length);
      }
    }
  }

  // Global keyboard shortcuts when unlocked
  window.addEventListener('keydown', (e) => {
    if (state.screen !== 'unlocked') return;

    const isMod = e.ctrlKey || e.metaKey;
    if (isMod && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      const s = document.getElementById('vault-search-input');
      if (s) s.focus();
      return;
    }
    if (isMod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void handleSaveVault(false);
      return;
    }
    if (isMod && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      void lockVault(false);
      return;
    }

    if (e.key === 'Escape') {
      if (state.privacyShieldVisible) {
        state.privacyShieldVisible = false;
        render();
      } else if (state.modal) {
        state.modal = null;
        state.modalError = '';
        render();
      } else if (state.editorMode) {
        state.editorMode = null;
        state.editingId = null;
        state.editorError = '';
        render();
      }
      return;
    }

    const tag = document.activeElement ? document.activeElement.tagName : '';
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if (!isTyping && e.key === '/') {
      e.preventDefault();
      const s = document.getElementById('vault-search-input');
      if (s) s.focus();
      return;
    }

    if (!state.modal && !state.editorMode && tag !== 'TEXTAREA' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      if (state.filteredEntries.length === 0) return;
      e.preventDefault();
      const idx = state.filteredEntries.findIndex((item) => item.id === state.selectedId);
      let nextIdx = 0;
      if (e.key === 'ArrowDown') {
        nextIdx = idx < state.filteredEntries.length - 1 ? idx + 1 : 0;
      } else {
        nextIdx = idx > 0 ? idx - 1 : state.filteredEntries.length - 1;
      }
      state.selectedId = state.filteredEntries[nextIdx].id;
      renderSidebarListOnly();
      renderDetailOnly();
    }
  });

  // Global drag & drop support on locked portal
  window.addEventListener('dragover', (e) => {
    if (state.screen === 'locked') e.preventDefault();
  });
  window.addEventListener('drop', (e) => {
    if (state.screen !== 'locked') return;
    e.preventDefault();
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void (async () => {
        const info = await readDroppedVaultFile(e.dataTransfer.files[0]);
        state.portalTab = 'open';
        await handleVaultFileLoaded(info);
      })();
    }
  });

  render();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => bootstrapApp(), { once: true });
  } else {
    bootstrapApp();
  }
}
