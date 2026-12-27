// OpenGame handles can be 20 characters. Peers and the score service
// must preserve the same name when a room spans both sites.
export const NAME_LIMIT = 20;

export function cleanName(value: unknown): string {
  if (typeof value !== "string") return "";
  const text = value
    .slice(0, 64)
    .normalize("NFC")
    .replace(/\s+/gu, " ")
    .replace(/[\p{C}<>]/gu, "")
    .replace(/ +/g, " ")
    .trim();
  const name = Array.from(text).slice(0, NAME_LIMIT).join("").trimEnd();
  return /[\p{L}\p{N}\p{P}\p{S}]/u.test(name) ? name : "";
}

// Keep display names out of the simulation. Player numbers still identify every input.
export class PlayerNames {
  private names = new Map<number, string>();
  private counts = new Map<string, number>();

  set(id: number, value: unknown) {
    const previous = this.names.get(id) ?? "";
    const name = cleanName(value);
    if (previous === name) return false;
    if (previous) {
      const key = previous.toLowerCase();
      const count = this.counts.get(key)! - 1;
      if (count) this.counts.set(key, count);
      else this.counts.delete(key);
    }
    if (name) {
      const key = name.toLowerCase();
      this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
      this.names.set(id, name);
    } else this.names.delete(id);
    return true;
  }

  get(id: number) {
    return this.names.get(id) ?? "";
  }

  label(id: number) {
    const name = this.names.get(id);
    if (!name) return "";
    const duplicate = this.counts.get(name.toLowerCase())! > 1 || /^(you|p\d+)$/i.test(name);
    return duplicate ? name + " #" + id : name;
  }

  snapshot() {
    return [...this.names];
  }

  restore(entries: unknown, roster: number[]) {
    this.names.clear();
    this.counts.clear();
    if (!Array.isArray(entries)) return;
    const members = new Set(roster);
    for (const entry of entries)
      if (Array.isArray(entry) && members.has(entry[0])) this.set(entry[0], entry[1]);
  }
}
