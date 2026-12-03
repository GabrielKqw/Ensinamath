const browserStorage = () => window.localStorage;
const workDateKey = "ensinamath:work-date";

export function localObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function decodeLocal(raw: string | null): unknown {
  try {
    const entry = localObject(JSON.parse(raw ?? "null"));
    return entry?.version === 1 ? entry.value : null;
  } catch {
    return null;
  }
}

export function readLocal(key: string, storage = browserStorage): unknown {
  try {
    return decodeLocal(storage().getItem(key));
  } catch {
    return null;
  }
}

export function writeLocal(key: string, value: unknown, storage = browserStorage): boolean {
  try {
    storage().setItem(key, JSON.stringify({ version: 1, value }));
    return true;
  } catch {
    return false;
  }
}

export function localKeys(prefix: string): string[] | null {
  try {
    return Object.keys(browserStorage()).filter((key) => key.startsWith(prefix));
  } catch {
    return null;
  }
}

export function removeLocal(key: string) {
  try {
    browserStorage().removeItem(key);
  } catch {
    // Storage may be disabled even after an earlier successful read.
  }
}

function recordedWorkDate(storage: () => Storage) {
  const date = readLocal(workDateKey, storage);
  return typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "";
}

export function rememberWorkDate(today: string, storage = browserStorage) {
  const latest = recordedWorkDate(storage);
  if (latest >= today) return latest;
  writeLocal(workDateKey, today, storage);
  return today;
}

export function isCurrentWorkDate(date: string, storage = browserStorage) {
  return date >= recordedWorkDate(storage);
}

