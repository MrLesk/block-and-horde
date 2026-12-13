import { COLS, ROWS } from "./game.ts";
import type { PlacementObserver, Snapshot } from "./placement-observer.ts";
import type { Recommendation } from "./placement.ts";

// Explicit developer preview. No player names, invite codes or addresses
// appear here or in the local report. Normal matches have no extra HUD.
const palette = ["#89e9cd", "#a0caff", "#f7a4cd", "#f6d582", "#c5a5ff", "#aceb8f"];
const label = (id: number) => "P" + id;
const color = (id: number | null) => (id ? palette[(id - 1) % palette.length] : "#a49caf");
const size = (n: number, noun: string) => n + " " + noun + (n === 1 ? "" : "s");
function locationOf(g: Recommendation) {
  const x = Math.min(2, Math.floor((3 * g.x) / COLS));
  const y = Math.min(2, Math.floor((3 * g.y) / ROWS));
  return ["Northwest", "North", "Northeast", "West", "Center", "East", "Southwest", "South", "Southeast"][
    x + 3 * y
  ];
}

let last: Snapshot | undefined;
export function showPreview(s?: Snapshot) {
  if (s === last) return;
  last = s;
  let strip = document.getElementById("area-preview");
  if (!s) return strip?.remove();
  if (!strip) {
    strip = document.createElement("aside");
    strip.id = "area-preview";
    strip.className = "plate";
    document.getElementById("hud")!.append(strip);
  }
  strip.innerHTML =
    "<header>Preview · " +
    size(s.fights.length, "group") +
    "</header>" +
    s.fights
      .slice(0, 3)
      .map(
        (g) =>
          "<div>" +
          locationOf(g) +
          " · " +
          g.members.length +
          "<span>" +
          (g.suggested ? label(g.suggested.id) : "…") +
          "</span></div>",
      )
      .join("");
}

function describe(g: Recommendation) {
  const pick = g.suggested;
  const title = "<header>" + locationOf(g) + " · " + size(g.members.length, "player") + "</header>";
  if (!pick) return title + "<div>Waiting for a ready browser</div>";
  const backup = g.backups.length ? "Backups " + g.backups.map(label).join(" / ") : "No backups yet";
  const details = [pick.measured + " measured", pick.indirect + " estimated"];
  if (pick.unknown) details.push(pick.unknown + " unknown");
  const routes =
    pick.measured + pick.indirect + pick.unknown
      ? "<small>" +
        (pick.meanMs === null ? "" : "Average round trip " + pick.meanMs + " ms<br>") +
        details.join(" · ") +
        "</small>"
      : "";
  return (
    title +
    '<div><span style="color:' +
    color(pick.id) +
    '">Suggest ' +
    label(pick.id) +
    "</span> · " +
    backup +
    "</div>" +
    routes
  );
}

export function mapView(s: Snapshot, observer: PlacementObserver) {
  const tiles = s.areas.map(({ area, owner, fight }) => {
    const id = owner ? label(owner) : "—";
    return (
      '<span class="' +
      (fight ? "occupied" : "") +
      '" style="color:' +
      color(owner) +
      '" title="Area ' +
      area +
      '" aria-label="Area ' +
      area +
      ", " +
      id +
      (fight ? ", active" : "") +
      '">' +
      id +
      "</span>"
    );
  });
  const stats = observer.routes.totals;
  return (
    '<div class="sub">Preview only · ' +
    label(s.leader) +
    " runs the match</div>" +
    '<div id="area-map"><div><div class="tiles">' +
    tiles.join("") +
    "</div>" +
    "<small>Gold borders show active areas</small></div>" +
    '<div class="fights">' +
    s.fights.map((g) => "<section>" + describe(g) + "</section>").join("") +
    "</div></div>" +
    '<div class="area-stats">' +
    s.eligible +
    " of " +
    s.peers.length +
    " browsers ready · " +
    stats.verifiedInputs.toLocaleString("en-US") +
    " inputs checked<br>" +
    size(stats.missed, "missing check") +
    " · " +
    stats.mismatches +
    " mismatched</div>"
  );
}

export function saveReport(observer: PlacementObserver) {
  const blob = new Blob([JSON.stringify(observer.report(), null, 2)], { type: "application/json" });
  const save = document.createElement("a");
  save.download = "block-and-horde-areas.json";
  save.href = URL.createObjectURL(blob);
  save.click();
  setTimeout(() => URL.revokeObjectURL(save.href), 5000);
}
