import { requireSubject } from './subjects.js';

export function storageKey(key, subjectId = 'hematology') {
  return requireSubject(subjectId).storagePrefix + key;
}

export function subjectStorage(subjectId = 'hematology') {
  const prefix = requireSubject(subjectId).storagePrefix;
  return {
    prefix,
    key(key) { return prefix + key; },
    get(key, fallback = null) { try { const value = localStorage.getItem(prefix + key); return value === null ? fallback : JSON.parse(value); } catch { return fallback; } },
    set(key, value) { try { localStorage.setItem(prefix + key, JSON.stringify(value)); return true; } catch { return false; } }
  };
}

export const storage = subjectStorage('hematology');
