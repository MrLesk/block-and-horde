import { charge } from "./charge.ts";
import { COLOSSUS, debutOrder } from "./infected.ts";
import { icon } from "./art.ts";
import { equipment, gore, HZ, playerDamage, S, variants } from "./game.ts";
import { colossusPreview, directions, gait } from "./sprite-layout.ts";
import { actors, artReady, drawActor } from "./actor-sheet.ts";
import { pose } from "./render.ts";
import { surface } from "./scenery.ts";
import { leviathanGuide } from "./leviathan.ts";
import { buildingGroups, categoryLabel, type BuildingCategory } from "./tools.ts";

type Entry = {
  name: string;
  when: string;
  art: string | number;
  stats: (string | number)[];
  trait: string;
  tip: string;
};

const pace = (ticks: number) => +(HZ / ticks).toFixed(2);
const traits = {
  Walker: "Slow alone. Crowds hit walls harder.",
  Runner: "The fastest zombie. Watch for gaps.",
  Brute: "Smashes walls and resists knockback.",
  Armored: "High health. Resists knockback.",
  Ravager: "Fast, with a vicious bite and long claws.",
  Lasher: "Reaches three tiles over one row of walls. Two rows stop it.",
  Bloater: `Bursts on death. Deals ${playerDamage(gore.damage)} damage to you and ${gore.damage} to zombies within ${gore.radius / S} tiles.`,
  Colossus: `Charges up to ${charge.strides * 2} tiles in 8 directions. Flings you aside. Two fortified rows daze it for 2× damage.`,
};

function zombies(): Entry[] {
  return debutOrder.map((art) => {
    const z = variants[art];
    return {
      name: z.name,
      when: "Wave " + z.wave,
      art,
      stats: [z.hp, z.bite, pace(z.stepTicks / (art === COLOSSUS ? 2 : 1)), z.drop + "%"],
      trait: z.force + (art === COLOSSUS ? " wall · " + charge.damage + " charge" : " base wall damage"),
      tip: traits[z.name],
    };
  });
}

type Item = (typeof equipment)[number];

function describe(item: Item): [string, string] {
  switch (item.icon) {
    case "pistol":
      return ["Unlimited ammo", "Your fallback when other guns run dry."];
    case "uzi":
      return ["Submachine gun", "Hold to fire continuously. Line up two zombies to hit both."];
    case "grenade":
      return [
        `Blast radius of ${item.radius / S} tiles`,
        `Explodes ${+(item.flight / HZ).toFixed(2)} seconds after the throw.`,
      ];
    case "shotgun":
      return [`${1 + item.spread.length} pellets per shell`, "Close targets can take several hits."];
    case "bazooka":
      return [`Blast radius of ${item.radius / S} tiles`, item.tip + "."];
    case "launcher":
      return [
        `M32 · ${item.capacity}-round drum`,
        `Lob rounds over cover. Each blast hits within ${item.radius / S} tiles of the mark.`,
      ];
    case "minigun":
      return ["Hits two in a line", item.tip + "."];
    case "sniper":
      return [`Hits up to ${item.maxHits} in a line`, "Line up a row of zombies. Each takes full damage."];
    case "flamethrower":
      return [`Narrow cone, ${item.range / S} tiles`, "Hold fire to damage every enemy in the flame."];
    case "barricade":
      return ["Blocks zombies", "Shots go over walls. Blasts can break them with friendly fire on."];
    case "fortified":
      return ["Blocks zombies", "A Colossus breaks through one row. A second row stops and dazes it."];
    case "spikes":
      return [item.damage + " damage per hit", item.tip + "."];
    case "blastwall":
      return [`${item.damage} damage within ${item.radius / S} tiles`, item.tip + "."];
    case "turret":
      return [
        `${item.damage} damage · ${pace(item.interval)} shots/s · ${item.range / S} tiles`,
        "Only found in gold crates. Fires at the nearest visible zombie. Zombies target it if it’s closer than any player. Put it behind a barricade.",
      ];
    case "snare":
      return [
        `Holds one zombie for ${item.hp / HZ} seconds`,
        "Loses 30 HP per second while occupied. You can shoot the zombie. Killing it breaks the snare.",
      ];
  }
}

function gear(item: Item): Entry {
  const [trait, tip] = describe(item);
  const stats =
    "hp" in item
      ? [item.hp, item.capacity, "crate" in item ? "Crate" : "+" + item.refill, "fuse" in item || item.icon === "snare" ? "—" : 1]
      : [
          "spread" in item ? item.damage + "×" + (item.spread.length + 1) : item.damage,
          "manual" in item ? pace(item.manual) : "—",
          "stock" in item ? item.capacity : "∞",
          "stock" in item ? "+" + item.refill : "—",
        ];
  return {
    name: item.name,
    when: item.after ? "Clear wave " + item.after : "At start",
    art: item.icon,
    stats,
    trait,
    tip,
  };
}

const sections = [
  {
    name: "Zombies",
    icon: "skull",
    headings: ["Zombie", "HP", "Bite", "Speed", "Loot"],
    groups: () => [{ entries: zombies() }],
    note: "Speed is in tiles per second. The first kill drops a crate. Get 6 or 16 kills in two seconds for extra chances.",
  },
  {
    name: "Weapons",
    icon: "target",
    headings: ["Weapon", "Damage", "Shots/s", "Max", "Refill"],
    groups: () => [{ entries: equipment.filter((item) => !("hp" in item)).map(gear) }],
    note: "Shots/s uses manual aim. Weapons start full. Crates and wave refills stop at each weapon’s limit.",
  },
  {
    name: "Buildings",
    slug: "defenses", // Keep shared links to existing field guide entries.
    icon: "hammer",
    headings: ["Building", "HP", "Max", "Refill", "Repair"],
    groups: () => buildingGroups.map(({ name, slots }) => ({
      category: name,
      entries: slots.map((slot) => gear(equipment[slot])),
    })),
    note: "Walls and snares refill after each wave and from gold crates. After wave 8, collect a gold crate for a turret. Repairs use one matching building. Salvage intact buildings to reuse them.",
  },
];

const slug = (item: { name: string; slug?: string }) => item.slug ?? item.name.toLowerCase().replaceAll(" ", "-");

function entryGroup({ category, entries }: { category?: BuildingCategory; entries: Entry[] }) {
  const heading = category
    ? `<tr class="category-row" data-category="${category}"><th scope="rowgroup" colspan="5">
         <span class="build-heading">${categoryLabel(category)}</span>
       </th></tr>`
    : "";
  const rows = entries.map((entry) => `<tr>
    <th scope="row"><button tabindex="0" data-entry="${slug(entry)}">
      <span class="mini" aria-hidden="true"></span>
      <span>${entry.name}<small>${entry.when}</small></span>
    </button></th>
    ${entry.stats.map((value) => `<td>${value}</td>`).join("")}
  </tr>`);
  return `<tbody>${heading}${rows.join("")}</tbody>`;
}

// Copy the arena frames to a strip. CSS only animates the large preview while the guide is open.
function illustrate(target: Element, art: Entry["art"], large = false) {
  if (typeof art === "string") {
    target.innerHTML = icon(art);
    return;
  }
  // Turn once over eight walk cycles. A single CSS strip needs no timers
  // or per-frame work and stays on its first view with reduced motion.
  const count = large ? (actors ? directions * 2 : 4) : 1;
  const { width, height } = pose(art, 1, 0, false);
  const c = surface(width * count, height);
  for (let i = 0; i < count; i++) {
    if (actors) {
      const angle = (3 + directions - Math.floor(i / 2)) % directions;
      drawActor(
        c,
        actors,
        art,
        gait[i % 4],
        angle,
        false,
        i * width + Math.floor(width / 2),
        art === COLOSSUS ? colossusPreview.foot : 29,
      );
    } else c.drawImage(pose(art, 1, [0, 1, 0, -1][i], false), i * width, 0);
  }
  if (large) {
    c.canvas.style.width = count * 100 + "%";
    c.canvas.style.animationTimingFunction = "steps(" + count + ")";
    c.canvas.style.animationDuration = (variants[art].stepTicks * count) / (2 * HZ) + "s";
  }
  target.replaceChildren(c.canvas);
  if (!actors)
    void artReady.then((ready) => {
      if (ready && c.canvas.isConnected && target.firstChild === c.canvas) illustrate(target, art, large);
    });
}

export function fieldGuide(root: HTMLElement, ground: HTMLCanvasElement) {
  const [, page, item] = location.hash.split("/");
  root.innerHTML = `<div role="tablist" aria-label="Field guide">
    ${sections
      .map(
        (s) => `<button role="tab" id="tab-${slug(s)}" data-section="${slug(s)}"
      aria-controls="field-page" class="button">${icon(s.icon)}${s.name}</button>`,
      )
      .join("")}
    </div>
    <div id="field-page" role="tabpanel">
      <div class="exhibit">
        <div class="scene" aria-hidden="true"><div class="specimen"></div></div>
        <div class="caption" aria-live="polite" aria-atomic="true"></div>
      </div>
      <div class="comparison"></div>
    </div>`;
  const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>("[role=tab]"));
  const panel = root.querySelector<HTMLElement>("#field-page")!;
  const comparison = root.querySelector<HTMLElement>(".comparison")!;
  const specimen = root.querySelector(".specimen")!;
  const caption = root.querySelector(".caption")!;

  const selections = new Map<string, string>();
  const first = sections.find((s) => slug(s) === page) ?? sections[0];
  const oldWeaponLink = page === "weapons" && item === "pulse";
  if (item) selections.set(first.name, oldWeaponLink ? "uzi" : item);

  // Held arrow keys can exceed Safari's history update limit. Render every
  // selection immediately, but only write the latest link in each burst.
  let linkTimer = 0;
  let nextWrite = 0;
  function shareEntry(hash: string) {
    clearTimeout(linkTimer);
    if (hash === location.hash) return;
    const write = () => {
      if (!root.isConnected || !location.hash.startsWith("#guide")) return;
      history.replaceState(history.state, "", hash);
      nextWrite = performance.now() + 150;
    };
    const wait = nextWrite - performance.now();
    if (wait > 0) linkTimer = window.setTimeout(write, wait);
    else write();
  }

  function open(section: (typeof sections)[number], initial = false) {
    const current = sections.indexOf(section);
    for (const [i, tab] of tabs.entries()) {
      tab.setAttribute("aria-selected", String(current === i));
      tab.tabIndex = current === i ? 0 : -1;
      tab.classList.toggle("gold", current === i);
      tab.classList.toggle("slate", current !== i);
    }
    tabs[current].focus({ preventScroll: true });
    panel.setAttribute("aria-labelledby", tabs[current].id);
    const groups = section.groups();
    const entries = groups.flatMap((group) => group.entries);
    comparison.innerHTML = `<table aria-label="${section.name} stats">
      <thead><tr>${section.headings.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead>
      ${groups.map(entryGroup).join("")}</table>
      ${current === 0 ? `<button class="boss-link" type="button">${icon("skull")} Leviathan preview ${icon("play")}</button>` : ""}
      <p class="field-note">${section.note}</p>`;
    comparison.scrollTop = 0;
    const rows = Array.from(comparison.querySelectorAll<HTMLTableRowElement>("tbody tr:not(.category-row)"));
    const buttons = rows.map((row) => row.querySelector("button")!);
    function select(index: number, updateLink: boolean) {
      const entry = entries[index];
      const id = slug(entry);
      selections.set(section.name, id);
      buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
      rows[index].scrollIntoView({ block: "nearest" });
      illustrate(specimen, entry.art, true);
      caption.innerHTML = `<h3>${entry.name}</h3><span>${entry.trait}</span><p>${entry.tip}</p>`;
      if (updateLink) shareEntry("#guide/" + slug(section) + "/" + id);
    }
    for (const [i, row] of rows.entries()) {
      illustrate(row.querySelector(".mini")!, entries[i].art);
      row.onclick = () => select(i, true);
      buttons[i].onkeydown = (event) => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        const next = (i + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length;
        buttons[next].focus({ preventScroll: true });
        select(next, true);
      };
    }
    const selected = entries.findIndex((entry) => slug(entry) === selections.get(section.name));
    select(Math.max(0, selected), !initial || oldWeaponLink);
    // The preview has no simulation ID and never joins the live zombie table.
    const preview = comparison.querySelector<HTMLButtonElement>(".boss-link");
    if (preview) {
      const showPreview = () => {
        const guide = [...root.children];
        const scroll = comparison.scrollTop;
        shareEntry("#guide/zombies/leviathan");
        leviathanGuide(root, ground, () => {
          root.replaceChildren(...guide);
          // The sprite sheet may have finished decoding during the preview.
          open(section);
          comparison.scrollTop = scroll;
          comparison.querySelector<HTMLButtonElement>(".boss-link")!.focus();
        });
      };
      preview.onclick = showPreview;
      if (initial && item === "leviathan") showPreview();
    }
  }

  for (const [i, tab] of tabs.entries()) {
    tab.onclick = () => open(sections[i]);
    tab.onkeydown = (event) => {
      const n = tabs.length;
      const next = { ArrowLeft: (i + n - 1) % n, ArrowRight: (i + 1) % n, Home: 0, End: n - 1 }[event.key];
      if (next !== undefined) {
        event.preventDefault();
        open(sections[next]);
      }
    };
  }
  open(first, true);
}
