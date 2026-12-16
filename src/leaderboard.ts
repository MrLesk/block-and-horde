import { icon } from "./art.ts";
import type { Finish, Standing } from "./results.ts";

export async function beginSolo(): Promise<string | undefined> {
  try {
    const r = await fetch("/api/run", { method: "POST", signal: AbortSignal.timeout(6000) });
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
  const r = await fetch("/api/leaderboard", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ticket, score }),
    keepalive: true,
    signal: AbortSignal.timeout(10000),
  });
  if (r.ok) return (await r.json()).place;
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
export async function leaderboard(root: HTMLElement, online: boolean) {
  if (!online) {
    root.innerHTML =
      '<p>Local games stay on this device.</p><a class="link" href="https://blockandhorde.com/#leaderboard" target="_blank" rel="noopener noreferrer">See the global top 100</a>';
    return;
  }
  root.innerHTML = '<p role="status">Loading the top 100…</p>';
  try {
    const r = await fetch("/api/leaderboard", { cache: "no-cache", signal: AbortSignal.timeout(10000) });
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
