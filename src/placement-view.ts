import { areaSummary, type AreaSummary } from "./area-summary.ts";
import { LEAVES } from "./area-address.ts";
import type { RegionReport } from "./regions/report.ts";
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
    (s.sharding ? "<header>Area plan · " : "<header>Preview · ") +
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

export function liveMap(s: AreaSummary) {
  let total = 0;
  const owners = new Set(s.cells);
  owners.delete(s.leader);
  const colors = new Map(
    [...owners].sort((a, b) => a - b).map((id, i) => [id, "hsl(" + ((i * 137 + 158) % 360) + " 77% 76%)"]),
  );
  const tiles = s.active.map((busy, i) => {
    const cells = s.cells.slice(i * LEAVES, (i + 1) * LEAVES);
    const ids = [...new Set(cells)];
    const description = "Area " + (i + 1) + " · " + ids.map(label).join(" / ");
    const split = ids.length > 1;
    const blocks: string[] = [];
    for (let start = 0; start < LEAVES;) {
      const id = cells[start];
      let n = 1;
      while (
        n < LEAVES &&
        start % (2 * n) === 0 &&
        cells.slice(start + n, start + 2 * n).every((x) => x === id)
      )
        n *= 2;
      total++;
      const x = 1 + ((start & 8) >> 2) + ((start & 2) >> 1);
      const y = 1 + ((start & 4) >> 1) + (start & 1);
      const w = n >= 16 ? 4 : n >= 4 ? 2 : 1,
        h = n >= 8 ? 4 : n >= 2 ? 2 : 1;
      blocks.push(
        '<i title="Area ' +
          (i + 1) +
          " · " +
          label(id) +
          '" style="grid-area:' +
          y +
          " / " +
          x +
          " / span " +
          h +
          " / span " +
          w +
          ";background:" +
          (colors.get(id) ?? "#aca4bc") +
          '">' +
          (ids.length <= 2 ? label(id) : "") +
          "</i>",
      );
      start += n;
    }
    return (
      '<span class="' +
      (busy ? "occupied " : "") +
      (split ? "divided" : "") +
      '" title="' +
      description +
      '" aria-label="' +
      description +
      '">' +
      blocks.join("") +
      "</span>"
    );
  });
  return (
    '<div class="sub">' +
    label(s.leader) +
    " leads the game · " +
    size(owners.size, "area coordinator") +
    "</div>" +
    '<div id="area-map"><div><div class="tiles live">' +
    tiles.join("") +
    "</div>" +
    "<small>" +
    size(total, "area") +
    " · Gold borders show player groups.</small></div>" +
    '<div class="fights"><section><header>Moves applied</header>' +
    s.applied.toLocaleString("en-US") +
    " from other browsers<br>" +
    s.byOwner
      .slice(0, 6)
      .map(([id, n]) => label(id) + " · " + n.toLocaleString("en-US"))
      .join(" / ") +
    (s.byOwner.length > 6 ? " and " + (s.byOwner.length - 6) + " more" : "") +
    "</section>" +
    "<section><header>Area changes</header>" +
    size(s.crossings, "crossing") +
    " · " +
    s.bytes.toLocaleString("en-US") +
    " bytes of membership updates</section></div></div>" +
    '<div class="area-stats">' +
    size(s.eligible, "eligible guest") +
    " · " +
    s.missed +
    " late · " +
    s.ignored +
    " replies ignored</div>"
  );
}
export function mapView(s: Snapshot, observer: PlacementObserver) {
  const summary = areaSummary(observer);
  if (summary) return liveMap(summary);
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
    "</div><small>Gold borders show active areas</small></div>" +
    '<div class="fights">' +
    s.fights.map((g) => "<section>" + describe(g) + "</section>").join("") +
    '</div></div><div class="area-stats">' +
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

const total = (v: number) => v.toLocaleString("en-US");
function areaDetails(s: RegionReport, index = -1) {
  const noBackup =
    "<section><header>No backup yet</header>A friend can keep a copy when they join.</section>";
  const region = s.regions[index];
  if (region) {
    const { id, players, zombies, walls, shots, crossings, backups, copies, stalls, steps } = region;
    return (
      "<section><header>Area run by " +
      label(id) +
      "</header>" +
      size(players, "player") +
      " · " +
      size(walls, "wall") +
      " · " +
      size(zombies, "zombie") +
      "</section>" +
      "<section><header>In this area</header>" +
      total(shots) +
      " shots · " +
      total(crossings) +
      " crossings<br>" +
      total(steps) +
      " game steps</section>" +
      (!backups.length
        ? noBackup
        : "<section><header>Backups · " +
          backups.map(label).join(", ") +
          "</header>" +
          copies +
          " of " +
          backups.length +
          " up to date<br>" +
          size(stalls, "step") +
          " held for backup</section>")
    );
  }
  const sum = (field: "shots" | "crossings" | "copies" | "stalls" | "zombies") =>
    s.regions.reduce((acc, r) => acc + r[field], 0);
  const copies = s.regions.reduce((acc, r) => acc + r.backups.length, 0);
  return (
    "<section><header>Room owner · " +
    label(s.owner) +
    "</header>" +
    size(s.ownerSteps, "game step") +
    " · " +
    s.visiblePlayers +
    " of " +
    s.seats +
    " players in view</section>" +
    "<section><header>Across the map</header>" +
    total(sum("zombies")) +
    " zombies · " +
    total(sum("shots")) +
    " shots<br>" +
    total(sum("crossings")) +
    " player crossings</section>" +
    (!copies
      ? noBackup
      : "<section><header>Backups</header>" +
        sum("copies") +
        " of " +
        copies +
        " up to date<br>" +
        size(sum("stalls"), "step") +
        " held for backup</section>")
  );
}

export function regionMap(s: RegionReport) {
  const cells = s.regions.map(({ id, rect: r, players, zombies, backups }, i) => {
    const detail =
      label(id) +
      " · " +
      size(players, "player") +
      " · " +
      size(zombies, "zombie") +
      (backups.length ? " · Backed up by " + backups.map(label).join(", ") : " · No backup yet");
    const w = r.right - r.left,
      h = r.bottom - r.top;
    const hue = (i * 137 + 158) % 360;
    return (
      '<button aria-pressed="false" data-act="area-' +
      i +
      '" title="' +
      detail +
      '" aria-label="' +
      detail +
      '" style="grid-area:' +
      (r.top + 1) +
      "/" +
      (r.left + 1) +
      "/span " +
      h +
      "/span " +
      w +
      ";background:hsl(" +
      hue +
      ' 74% 74%)"><b>' +
      label(id) +
      "<small>" +
      size(players, "player") +
      "</small></b></button>"
    );
  });
  return (
    '<div class="sub">' +
    size(s.seats, "player") +
    " · " +
    size(cells.length, "active area") +
    "</div>" +
    '<div id="area-map"><div><div class="tiles regions">' +
    cells.join("") +
    "</div>" +
    (cells.length === 1
      ? '<div class="area-nav"><button data-act="area-all">Overview</button></div></div>'
      : '<div class="area-nav"><button data-act="area-prev" aria-label="Previous area">‹</button>' +
        '<button data-act="area-all">All areas</button><button data-act="area-next" aria-label="Next area">›</button></div></div>') +
    '<div id="area-details" aria-live="polite">' +
    areaDetails(s) +
    "</div></div>"
  );
}

export function selectRegion(s: RegionReport, key: string) {
  const details = document.getElementById("area-details");
  const tiles = Array.from(document.querySelectorAll<HTMLButtonElement>("#area-map .regions button"));
  if (!details || !tiles.length) return;
  const before = tiles.findIndex((b) => b.getAttribute("aria-pressed") === "true");
  let next = Number(key);
  if (key === "prev") next = (before < 1 ? tiles.length : before) - 1;
  else if (key === "next") next = (before + 1) % tiles.length;
  else if (next === before || !tiles[next]) next = -1;
  tiles.forEach((b, i) => b.setAttribute("aria-pressed", String(i === next)));
  details.innerHTML = areaDetails(s, next);
}

export function saveReport(observer: PlacementObserver, remote?: AreaSummary | RegionReport) {
  const blob = new Blob([JSON.stringify(remote ?? observer.report(), null, 2)], { type: "application/json" });
  const save = document.createElement("a");
  save.download = "block-and-horde-areas.json";
  save.href = URL.createObjectURL(blob);
  save.click();
  setTimeout(() => URL.revokeObjectURL(save.href), 5000);
}
