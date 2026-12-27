import { cleanPreset, type Preset } from "./survivors.ts";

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

// Keep both optional choices outside the simulation. The same compact
// roster travels with room snapshots, late joins and area handoffs.
export type PlayerProfile = [id: number, name: string, preset?: Preset];

export class PlayerNames {
  private profiles = new Map<number, { name: string; preset?: Preset }>();
  private counts = new Map<string, number>();

  set(id: number, value: unknown, choice?: unknown) {
    const previous = this.get(id);
    const name = cleanName(value);
    const preset = cleanPreset(choice);
    if (previous === name && this.preset(id) === preset) return false;
    if (previous && previous !== name) {
      const key = previous.toLowerCase();
      const count = this.counts.get(key)! - 1;
      if (count) this.counts.set(key, count);
      else this.counts.delete(key);
    }
    if (name && previous !== name) {
      const key = name.toLowerCase();
      this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
    }
    if (name || preset) this.profiles.set(id, { name, preset });
    else this.profiles.delete(id);
    return true;
  }

  get(id: number) {
    return this.profiles.get(id)?.name ?? "";
  }

  preset(id: number) {
    return this.profiles.get(id)?.preset;
  }

  label(id: number) {
    const name = this.get(id);
    if (!name) return "";
    const duplicate = this.counts.get(name.toLowerCase())! > 1 || /^(you|p\d+)$/i.test(name);
    return duplicate ? name + " #" + id : name;
  }

  snapshot() {
    return Array.from(this.profiles, ([id, { name, preset }]): PlayerProfile =>
      preset ? [id, name, preset] : [id, name],
    );
  }

  restore(entries: unknown, roster: number[]) {
    this.profiles.clear();
    this.counts.clear();
    if (!Array.isArray(entries)) return;
    const members = new Set(roster);
    for (const entry of entries)
      if (Array.isArray(entry) && members.has(entry[0])) this.set(entry[0], entry[1], entry[2]);
  }
}
