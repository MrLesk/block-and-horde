// The sprite exporter, the menu and the small offline fallback share this order.
// Save and send the name, so reordering the sheet never changes a saved choice.
export const outfits = {
  Blaze: {
    hair: "#402236", tuft: "#803c36", skin: "#ffb566", tan: "#b96141",
    band: "#e83320", bandLight: "#ff672f", bandDark: "#9c1931",
    jacket: "#15516a", edge: "#36b4b1", pack: "#687047", accent: "#cebb5f",
  },
  Echo: {
    hair: "#24203c", tuft: "#37365a", skin: "#ed9758", tan: "#975047",
    band: "#09adbd", bandLight: "#65ffed", bandDark: "#17637b",
    jacket: "#29406c", edge: "#589cd1", pack: "#445673", accent: "#8accdc",
  },
  Bolt: {
    hair: "#332033", tuft: "#5c3440", skin: "#bf6840", tan: "#76383a",
    band: "#ffad19", bandLight: "#ffe469", bandDark: "#b7521b",
    jacket: "#c54424", edge: "#ff9141", pack: "#614342", accent: "#ffb323",
  },
  Scout: {
    hair: "#612c2a", tuft: "#bc5429", skin: "#f6ac6c", tan: "#b55b40",
    band: "#38aa63", bandLight: "#99e86f", bandDark: "#18574f",
    jacket: "#1d5948", edge: "#66bc60", pack: "#77513b", accent: "#e5aa54",
  },
  Nova: {
    hair: "#501858", tuft: "#ae2c8e", skin: "#dd8552", tan: "#90443d",
    band: "#f03995", bandLight: "#ff96c3", bandDark: "#8d1a6a",
    jacket: "#562982", edge: "#b26bff", pack: "#512860", accent: "#e889ff",
  },
  Frost: {
    hair: "#3d3150", tuft: "#665679", skin: "#ffd1a0", tan: "#d37d60",
    band: "#d2e8fc", bandLight: "#fff9e0", bandDark: "#688fc5",
    jacket: "#2347a2", edge: "#629cf1", pack: "#314e82", accent: "#91dff4",
  },
} as const;

export type Preset = keyof typeof outfits;
export const presets = Object.keys(outfits) as Preset[];

export function cleanPreset(value: unknown): Preset | undefined {
  return typeof value === "string" && Object.hasOwn(outfits, value) ? (value as Preset) : undefined;
}

// Use a stable seat number, even if somebody leaves or the host changes.
export const autoPreset = (id: number) => presets[(id - 1) % presets.length];
export const survivorKind = (preset: Preset) => -1 - presets.indexOf(preset);
