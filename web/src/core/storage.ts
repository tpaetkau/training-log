/** JSON in localStorage, under a prefix. Reads never throw; a failed write returns false. */
export interface KeyValue {
  get<T>(key: string): T | null;
  set(key: string, value: unknown): boolean;
  remove(key: string): void;
  keys(prefix: string): string[];
}

export function browserStorage(prefix: string, area: Storage = localStorage): KeyValue {
  return {
    get<T>(key: string): T | null {
      try {
        const text = area.getItem(prefix + key);
        return text === null ? null : (JSON.parse(text) as T);
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        area.setItem(prefix + key, JSON.stringify(value));
        return true;
      } catch {
        return false; // full, or storage is off
      }
    },
    remove(key) {
      try {
        area.removeItem(prefix + key);
      } catch {
        // nothing to remove
      }
    },
    keys(sub) {
      const out: string[] = [];
      for (let i = 0; i < area.length; i++) {
        const key = area.key(i);
        if (key?.startsWith(prefix + sub)) out.push(key.slice(prefix.length));
      }
      return out;
    },
  };
}
