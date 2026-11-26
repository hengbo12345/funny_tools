import { SCHEMA_VERSION, randomEntryId } from './crypto.js';

export function createEmptyVault() {
  return {
    schemaVersion: SCHEMA_VERSION,
    entries: []
  };
}

function sortVaultEntries(entries) {
  entries.sort((a, b) => {
    const la = a.name.toLowerCase();
    const lb = b.name.toLowerCase();
    if (la < lb) return -1;
    if (la > lb) return 1;
    return 0;
  });
}

function sanitizeEntry(raw) {
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : randomEntryId(),
    name: typeof raw.name === 'string' ? raw.name : '',
    username: typeof raw.username === 'string' ? raw.username : '',
    password: typeof raw.password === 'string' ? raw.password : '',
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : ''
  };
}

export function normalizeVault(raw) {
  const entries = Array.isArray(raw && raw.entries)
    ? raw.entries.map(sanitizeEntry)
    : [];
  sortVaultEntries(entries);
  return {
    schemaVersion: SCHEMA_VERSION,
    entries
  };
}

export function buildSearchIndex(entries) {
  return entries.map((entry) => ({
    entry,
    haystack: `${entry.name}\n${entry.username}\n${entry.notes}`.toLowerCase()
  }));
}

export function searchVaultEntries(indexedEntries, query) {
  const needle = (query || '').trim().toLowerCase();
  if (!needle) {
    return indexedEntries.map((item) => item.entry);
  }
  const out = [];
  for (let i = 0; i < indexedEntries.length; i += 1) {
    if (indexedEntries[i].haystack.includes(needle)) {
      out.push(indexedEntries[i].entry);
    }
  }
  return out;
}

export function findEntryByName(vault, name) {
  const needle = (name || '').toLowerCase();
  for (let i = 0; i < vault.entries.length; i += 1) {
    if (vault.entries[i].name.toLowerCase() === needle) {
      return vault.entries[i];
    }
  }
  return null;
}

export function addVaultEntry(vault, draft) {
  const name = (draft.name || '').trim();
  if (!name) {
    throw new Error('errEntryNameRequired');
  }
  if (findEntryByName(vault, name)) {
    throw new Error('errEntryExists');
  }
  const now = new Date().toISOString();
  const entry = {
    id: randomEntryId(),
    name,
    username: typeof draft.username === 'string' ? draft.username.trim() : '',
    password: typeof draft.password === 'string' ? draft.password : '',
    notes: typeof draft.notes === 'string' ? draft.notes : '',
    createdAt: now,
    updatedAt: now
  };
  vault.entries.push(entry);
  sortVaultEntries(vault.entries);
  return entry;
}

export function updateVaultEntry(vault, targetId, draft) {
  const idx = vault.entries.findIndex((e) => e.id === targetId);
  if (idx === -1) {
    throw new Error('errInvalidFile');
  }
  const name = (draft.name || '').trim();
  if (!name) {
    throw new Error('errEntryNameRequired');
  }
  const lowerName = name.toLowerCase();
  const duplicate = vault.entries.some((e, i) => i !== idx && e.name.toLowerCase() === lowerName);
  if (duplicate) {
    throw new Error('errEntryExists');
  }

  const current = vault.entries[idx];
  const nextPassword = draft.keepPasswordIfEmpty && draft.password === ''
    ? current.password
    : (typeof draft.password === 'string' ? draft.password : current.password);

  const updated = {
    id: current.id,
    name,
    username: typeof draft.username === 'string' ? draft.username.trim() : '',
    password: nextPassword,
    notes: typeof draft.notes === 'string' ? draft.notes : '',
    createdAt: current.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  vault.entries[idx] = updated;
  sortVaultEntries(vault.entries);
  return updated;
}

export function removeVaultEntry(vault, targetId) {
  const idx = vault.entries.findIndex((e) => e.id === targetId);
  if (idx === -1) {
    return false;
  }
  vault.entries.splice(idx, 1);
  return true;
}

export function serializeVaultPlaintext(vault) {
  return {
    schemaVersion: SCHEMA_VERSION,
    entries: vault.entries.map((entry) => ({
      id: entry.id,
      name: entry.name,
      username: entry.username,
      password: entry.password,
      notes: entry.notes,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt
    }))
  };
}
