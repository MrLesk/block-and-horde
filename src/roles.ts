import type { Layout } from "./regions/layout.ts";
import { surface } from "./scenery.ts";

export type Role = "" | "host" | "area" | "both";
// Assignments are immutable for the life of a layout. In a crowd this
// avoids scanning the full worker list for each visible player each frame.
const owners = new WeakMap<Layout, Set<number>>();
export function roleOf(id: number, host: number, layout?: Layout): Role {
  if (layout && !owners.has(layout))
    owners.set(layout, new Set(layout.workers.slice(0, layout.regions.length)));
  const area = layout && owners.get(layout)?.has(id);
  return id === host ? (area ? "both" : "host") : area ? "area" : "";
}

const gold = "#ffcf50",
  mint = "#72f5cd",
  ink = "#100e20";
const crown = "M1 2h2v2h2V2h1V0h2v2h1v2h2V2h2v4h-1v4H2V6H1z";
const gem = "M6 4h2v1h1v2H8v1H6V7H5V5h1z";
const titles = { host: "Host", area: "Area coordinator", both: "Host and area coordinator" };
export function roleIcon(role: Role) {
  if (!role) return "";
  const title = titles[role];
  return (
    '<svg class="crown" data-role="' +
    role +
    '" role="img" aria-label="' +
    title +
    '" viewBox="0 -1 14 12" shape-rendering="crispEdges"><path d="' +
    crown +
    '" fill="' +
    (role === "area" ? mint : gold) +
    '" stroke="' +
    ink +
    '" stroke-width="2" paint-order="stroke"/><path d="M2 9h10v1H2z" fill="' +
    (role === "area" ? "#269b9b" : "#dd8024") +
    '"/>' +
    (role === "both"
      ? '<path d="' +
        gem +
        '" fill="' +
        mint +
        '" stroke="' +
        ink +
        '" stroke-width="2" paint-order="stroke"/>'
      : "") +
    "</svg>"
  );
}

const icons = new Map<Role, HTMLCanvasElement>();
export function roleSprite(role: Exclude<Role, "">) {
  const saved = icons.get(role);
  if (saved) return saved;
  const c = surface(14, 12);
  c.translate(0, 1);
  c.lineWidth = 2;
  c.strokeStyle = ink;
  const body = new Path2D(crown);
  c.stroke(body);
  c.fillStyle = role === "area" ? mint : gold;
  c.fill(body);
  c.fillStyle = role === "area" ? "#269b9b" : "#dd8024";
  c.fillRect(2, 9, 10, 1);
  if (role === "both") {
    const center = new Path2D(gem);
    c.stroke(center);
    c.fillStyle = mint;
    c.fill(center);
  }
  // Scale once at the origin. Scaling on a moving camera can pick different
  // source rows for the same crown on consecutive frames.
  const sprite = surface(12, 10);
  sprite.drawImage(c.canvas, 0, 0, 12, 10);
  icons.set(role, sprite.canvas);
  return sprite.canvas;
}
