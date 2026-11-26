export function supportsFileSystemAccess() {
  return typeof window !== 'undefined' && typeof window.showOpenFilePicker === 'function';
}

function pickFileViaInput(accept) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    if (accept) {
      input.accept = accept;
    }
    input.style.display = 'none';
    let settled = false;

    const cleanup = () => {
      window.removeEventListener('focus', onWindowFocus);
      if (input.parentNode) {
        input.parentNode.removeChild(input);
      }
    };

    const finish = (file) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(file || null);
    };

    const onWindowFocus = () => {
      setTimeout(() => {
        if (!settled && (!input.files || input.files.length === 0)) {
          finish(null);
        }
      }, 400);
    };

    input.addEventListener('change', () => {
      finish(input.files && input.files[0] ? input.files[0] : null);
    });
    input.addEventListener('cancel', () => finish(null));
    window.addEventListener('focus', onWindowFocus, { once: true });

    document.body.appendChild(input);
    input.click();
  });
}

export async function pickVaultFile() {
  if (supportsFileSystemAccess()) {
    try {
      const [handle] = await window.showOpenFilePicker({
        multiple: false,
        types: [
          {
            description: 'Passport Vault (.dat)',
            accept: {
              'application/octet-stream': ['.dat', '.json'],
              'application/json': ['.dat', '.json']
            }
          }
        ]
      });
      if (!handle) return null;
      const file = await handle.getFile();
      const text = await file.text();
      return { name: file.name, text, handle };
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return null;
      }
      // SecurityError or file:// restriction falls back to <input type="file">
    }
  }

  const file = await pickFileViaInput('.dat,.json,*/*');
  if (!file) return null;
  const text = await file.text();
  return { name: file.name, text, handle: null };
}

export async function pickBinaryKeyFile() {
  const file = await pickFileViaInput('.key,.bin,*/*');
  if (!file) return null;
  const buffer = await file.arrayBuffer();
  return {
    name: file.name,
    bytes: new Uint8Array(buffer)
  };
}

export async function readDroppedVaultFile(file) {
  const text = await file.text();
  return {
    name: file.name || 'passport-vault-go.dat',
    text,
    handle: null
  };
}

export async function readDroppedBinaryFile(file) {
  const buffer = await file.arrayBuffer();
  return {
    name: file.name || 'vault.key',
    bytes: new Uint8Array(buffer)
  };
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    if (anchor.parentNode) {
      anchor.parentNode.removeChild(anchor);
    }
  }, 1000);
}

export async function saveVaultToDisk(serializedText, filename, fileHandle = null, options = {}) {
  const safeName = filename || 'passport-vault-go.dat';
  const forceDownload = Boolean(options.forceDownload);
  const preferSavePicker = Boolean(options.preferSavePicker);

  if (!forceDownload && fileHandle && typeof fileHandle.createWritable === 'function') {
    try {
      const writable = await fileHandle.createWritable();
      await writable.write(serializedText);
      await writable.close();
      return {
        mode: 'inplace',
        filename: fileHandle.name || safeName,
        handle: fileHandle
      };
    } catch {
      triggerBlobDownload(new Blob([serializedText], { type: 'application/json;charset=utf-8' }), safeName);
      return {
        mode: 'fallback-download',
        filename: safeName,
        handle: fileHandle
      };
    }
  }

  if (!forceDownload && preferSavePicker && typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
    try {
      const newHandle = await window.showSaveFilePicker({
        suggestedName: safeName,
        types: [
          {
            description: 'Passport Vault (.dat)',
            accept: {
              'application/octet-stream': ['.dat']
            }
          }
        ]
      });
      const writable = await newHandle.createWritable();
      await writable.write(serializedText);
      await writable.close();
      return {
        mode: 'inplace',
        filename: newHandle.name || safeName,
        handle: newHandle
      };
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return { mode: 'canceled', filename: safeName, handle: fileHandle };
      }
      // Fall through to Blob download when restricted (e.g., file://)
    }
  }

  triggerBlobDownload(new Blob([serializedText], { type: 'application/json;charset=utf-8' }), safeName);
  return {
    mode: 'download',
    filename: safeName,
    handle: fileHandle
  };
}

export function downloadBinaryFile(bytes, filename) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  triggerBlobDownload(new Blob([u8], { type: 'application/octet-stream' }), filename || 'vault.key');
}
