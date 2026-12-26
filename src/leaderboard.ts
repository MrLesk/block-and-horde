import { icon } from "./art.ts";
import type { Finish, Standing } from "./results.ts";

declare const __API_ORIGIN__: string;
const api = typeof __API_ORIGIN__ === "string" ? __API_ORIGIN__ : "";

export async function beginSolo(): Promise<string | undefined> {
  try {
    const r = await fetch(api + "/api/run", { method: "POST", signal: AbortSignal.timeout(6000) });
    if (r.ok) return (await r.json()).ticket;
  } catch {
    // Solo play must still start offline.
  }
}
export async function finishSolo(
  start: Promise<string | undefined> | undefined,
  score: Finish,
): Promise<number | undefined> {
  const ticket = await start;
  if (!ticket) return;
  const r = await fetch(api + "/api/leaderboard", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ticket, score }),
    keepalive: true,
    signal: AbortSignal.timeout(10000),
  });
  if (r.ok) return (await r.json()).place;
}
// A page going away cannot tell a reload from a closed tab. The restored
// tab sends the same attempt without a score to cancel that specific exit.
export function soloExit(ticket: string, attempt: number, score?: Finish) {
  const body = new Blob([JSON.stringify({ ticket, attempt, score })], { type: "application/json" });
  // A cross-site beacon includes credentials. The OpenGame export uses a
  // keepalive fetch instead, with only the signed ticket in its body.
  if (score && !api) {
    try {
      if (navigator.sendBeacon?.("/api/exit", body)) return;
    } catch {
      // Some browsers refuse to queue a beacon while closing a tab.
    }
  }
  const send = () =>
    fetch(api + "/api/exit", { method: "POST", body, keepalive: true, signal: AbortSignal.timeout(4000) });
  // A returning tab has time to retry a lost cancellation. A later exit
  // gets a new attempt number, so this retry cannot cancel it.
  void send()
    .catch(() => undefined)
    .then((response) => {
      if (!score && (!response || response.status >= 500))
        window.setTimeout(() => void send().catch(() => {}), 1000);
    });
}
function table(games: Standing[]) {
  const table = document.createElement("table");
  table.setAttribute("aria-label", "Top 100 games");
  const headings = ["#", "Host", "Players", "Wave", "Kills", "Time"];
  const head = table.createTHead().insertRow();
  const buttons = headings.map((label, i) => {
    const th = document.createElement("th");
    th.scope = "col";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.setAttribute("aria-label", "Sort by " + (i ? label.toLowerCase() : "global rank"));
    th.append(button);
    head.append(th);
    return button;
  });
  const list = table.createTBody();
  const ranking: { row: HTMLTableRowElement; game: Standing; rank: number }[] = [];
  // Keep the original place and its medal attached to the game when a
  // reader looks at the same top 100 by kills, duration or team size.
  for (const [index, game] of games.slice(0, 100).entries()) {
    const row = list.insertRow();
    row.dataset.place = String(index + 1);
    ranking.push({ row, game, rank: index + 1 });
    const rank = row.insertCell();
    rank.textContent = String(index + 1);
    const host = row.insertCell();
    const name = document.createElement("bdi");
    name.textContent = game.host;
    name.title = game.host;
    host.append(name);
    if (index < 3) rank.insertAdjacentHTML("afterbegin", icon("cup"));
    const team = row.insertCell();
    team.dataset.unit = game.players === 1 ? " player" : " players";
    team.textContent = String(game.players);
    row.insertCell().textContent = String(game.wave);
    row.insertCell().textContent = game.kills.toLocaleString("en-US");
    row.insertCell().textContent =
      Math.floor(game.seconds / 60) + ":" + String(game.seconds % 60).padStart(2, "0");
  }
  let column = 0,
    descending = false;
  head.cells[0].setAttribute("aria-sort", "ascending");
  buttons.forEach((b, i) => {
    b.onclick = () => {
      head.cells[column].removeAttribute("aria-sort");
      descending = i === column ? !descending : i > 1;
      column = i;
      head.cells[column].setAttribute("aria-sort", descending ? "descending" : "ascending");
      const key = (["players", "wave", "kills", "seconds"] as const)[i - 2];
      ranking.sort((a, b) => {
        const diff =
          i === 0
            ? a.rank - b.rank
            : i === 1
              ? a.game.host.localeCompare(b.game.host)
              : a.game[key] - b.game[key];
        return (descending ? -diff : diff) || a.rank - b.rank;
      });
      list.replaceChildren(...ranking.map((item) => item.row));
      if (table.parentElement) table.parentElement.scrollTop = 0;
    };
  });
  return table;
}
export async function leaderboard(root: HTMLElement, online: boolean, pending?: Promise<void>) {
  if (!online) {
    root.innerHTML =
      "<p>Local games stay on this device.</p>" +
      (__API_ORIGIN__
        ? ""
        : '<a class="link" href="https://blockandhorde.com/#leaderboard" target="_blank" rel="noopener noreferrer">See the global top 100</a>');
    return;
  }
  root.innerHTML = '<p role="status">Loading the top 100…</p>';
  try {
    await pending;
    const r = await fetch(api + "/api/leaderboard", {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw Error();
    const games: Standing[] = await r.json();
    if (!Array.isArray(games)) throw Error();
    if (!games.length) {
      root.innerHTML =
        '<div class="first-score">' +
        icon("cup") +
        "<h3>First place is open</h3><p>Finish a solo or co-op game to set the first score.</p></div>";
      return;
    }
    root.replaceChildren(table(games));
  } catch {
    root.innerHTML =
      '<p role="status">Couldn’t load the scores.</p><button class="link" data-act="scores-retry">Try again</button>';
  }
}
