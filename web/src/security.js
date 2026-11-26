export class IdleLockManager {
  constructor(onLock) {
    this.onLock = onLock;
    this.timeoutMs = 5 * 60 * 1000;
    this.timerId = null;
    this.active = false;
    this.lastTouch = 0;
    this._onActivity = this._handleActivity.bind(this);
  }

  start(timeoutMs) {
    if (typeof timeoutMs === 'number') {
      this.timeoutMs = timeoutMs;
    }
    if (!this.active) {
      this.active = true;
      for (const evt of ['pointerdown', 'keydown', 'wheel', 'touchstart']) {
        window.addEventListener(evt, this._onActivity, { passive: true });
      }
    }
    this.reset();
  }

  stop() {
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    if (this.active) {
      this.active = false;
      for (const evt of ['pointerdown', 'keydown', 'wheel', 'touchstart']) {
        window.removeEventListener(evt, this._onActivity);
      }
    }
  }

  setTimeoutMs(timeoutMs) {
    this.timeoutMs = timeoutMs;
    if (this.active) {
      this.reset();
    }
  }

  reset() {
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    if (!this.active || this.timeoutMs <= 0) {
      return;
    }
    this.lastTouch = Date.now();
    this.timerId = setTimeout(() => {
      this.timerId = null;
      this.onLock();
    }, this.timeoutMs);
  }

  _handleActivity() {
    const now = Date.now();
    if (now - this.lastTouch < 1000) {
      return;
    }
    this.reset();
  }
}

export class PrivacyShieldManager {
  constructor({ onBlurTriggered, onFocusRestored }) {
    this.onBlurTriggered = onBlurTriggered;
    this.onFocusRestored = onFocusRestored;
    this.enabled = true;
    this.active = false;
    this._onVisibility = this._handleVisibility.bind(this);
    this._onBlur = this._handleBlur.bind(this);
  }

  start() {
    if (this.active) return;
    this.active = true;
    document.addEventListener('visibilitychange', this._onVisibility);
    window.addEventListener('blur', this._onBlur);
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    document.removeEventListener('visibilitychange', this._onVisibility);
    window.removeEventListener('blur', this._onBlur);
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
  }

  _handleVisibility() {
    if (this.enabled && document.hidden) {
      this.onBlurTriggered();
    }
  }

  _handleBlur() {
    if (this.enabled) {
      this.onBlurTriggered();
    }
  }
}

async function writeClipboardText(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand copy fallback
    }
  }

  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.top = '-9999px';
  ta.style.left = '-9999px';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  try {
    ta.focus();
    ta.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    ta.value = '';
    if (ta.parentNode) {
      ta.parentNode.removeChild(ta);
    }
  }
}

export class ClipboardManager {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.intervalId = null;
    this.remainingSec = 0;
    this.pendingFocusClear = false;
    this._onFocusClear = this._handleWindowFocus.bind(this);
  }

  async copySecret(value, { isPassword = false, autoClearSeconds = 30 } = {}) {
    this.cancel();
    const ok = await writeClipboardText(value);
    if (!ok) {
      this.callbacks.onCopyFailed();
      return false;
    }

    if (!isPassword || autoClearSeconds <= 0) {
      this.callbacks.onCopiedPlain();
      return true;
    }

    this.remainingSec = autoClearSeconds;
    this.callbacks.onCountdownTick(this.remainingSec);
    this.intervalId = setInterval(() => {
      this.remainingSec -= 1;
      if (this.remainingSec > 0) {
        this.callbacks.onCountdownTick(this.remainingSec);
      } else {
        this._finishCountdown();
      }
    }, 1000);

    return true;
  }

  async _finishCountdown() {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.remainingSec = 0;

    if (document.hasFocus()) {
      const cleared = await writeClipboardText('');
      if (cleared) {
        this.callbacks.onCleared();
      } else {
        this.callbacks.onNeedsManualClear();
      }
      return;
    }

    this.pendingFocusClear = true;
    window.addEventListener('focus', this._onFocusClear, { once: true });
    this.callbacks.onPendingFocusClear();
  }

  async _handleWindowFocus() {
    if (!this.pendingFocusClear) return;
    this.pendingFocusClear = false;
    const cleared = await writeClipboardText('');
    if (cleared) {
      this.callbacks.onCleared();
    } else {
      this.callbacks.onNeedsManualClear();
    }
  }

  async clearNow() {
    this.cancel();
    const cleared = await writeClipboardText('');
    if (cleared) {
      this.callbacks.onCleared();
    } else {
      this.callbacks.onNeedsManualClear();
    }
  }

  cancel() {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.remainingSec = 0;
    if (this.pendingFocusClear) {
      this.pendingFocusClear = false;
      window.removeEventListener('focus', this._onFocusClear);
    }
  }
}
