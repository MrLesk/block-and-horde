import type { Arena } from "./render.ts";
import { grid, inMap } from "./grid.ts";
import { icon } from "./art.ts";
import { toolIcon, type Marker } from "./tools.ts";

type Point = { x: number; y: number };

// Markers are personal, short-lived annotations. Keep them out
// of the simulated world and store arena coordinates so the camera can move.
export class MapMarkers {
  private marks: { node: HTMLElement; point: Point; until: number }[] = [];
  private cursor = document.createElement("div");
  private layer = document.createElement("div");
  constructor(
    private arena: Arena,
    hud: HTMLElement,
  ) {
    this.layer.id = "map-markers";
    this.cursor.id = "tool-cursor";
    this.cursor.hidden = true;
    this.cursor.innerHTML = icon("target");
    this.layer.append(this.cursor);
    hud.prepend(this.layer);
  }
  add(kind: Marker, point: Point) {
    if (!inMap(grid(point.x), grid(point.y))) return false;
    const node = document.createElement("div");
    node.className = "marker";
    node.dataset.tool = kind;
    node.innerHTML = "<span>" + kind + "</span>" + toolIcon(kind);
    if (this.marks.length === 3) this.marks.shift()!.node.remove();
    this.marks.push({ node, point, until: performance.now() + 7200 });
    this.layer.append(node);
    return true;
  }
  reset() {
    this.marks.length = 0;
    this.cursor.hidden = true;
    this.layer.replaceChildren(this.cursor);
  }
  draw(now: number, target?: Point) {
    if (!target && this.cursor.hidden && !this.marks.length) return;
    this.cursor.hidden = !target;
    while (this.marks.length && now >= this.marks[0].until) this.marks.shift()!.node.remove();
    if (!target && !this.marks.length) return;
    const arena = this.arena;
    const position = (node: HTMLElement, point: Point) => {
      const { x, y } = arena.screenPoint(point.x, point.y);
      node.style.left = x + "px";
      node.style.top = y + "px";
    };
    if (target) position(this.cursor, target);
    for (const mark of this.marks) {
      position(mark.node, mark.point);
      mark.node.style.opacity = String(Math.min(1, (mark.until - now) / 400));
    }
  }
}
