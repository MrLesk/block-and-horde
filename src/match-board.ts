import { roleIcon, type Role } from "./roles.ts";
import type { Departure, ResultRow } from "./match.ts";

type Entry = { id: number; name: string; role: Role; row?: ResultRow; left?: boolean };
const columns = ["Player", "Kills", "Built", "Crates"] as const;
type Column = 0 | 1 | 2 | 3;
const pageSize = 12;
const names = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const count = new Intl.NumberFormat("en-US");

// The standings are a local snapshot. Sorting, paging and finding yourself
// do not need a connection and cannot change the order for another player.
export class MatchBoard {
  private column: Column = 1;
  private descending = true;
  private page = 0;
  private me = 0;
  private entries: Entry[] = [];
  private root?: HTMLElement;
  private frozen = false;
  reset() {
    this.column = 1;
    this.descending = true;
    this.page = 0;
    this.entries = [];
    this.root = undefined;
    this.frozen = false;
  }
  update(
    ids: number[],
    me: number,
    name: (id: number) => string,
    role: (id: number) => Role,
    rows: ResultRow[],
    final: boolean,
    departed: Departure[] = [],
  ) {
    if (this.frozen) return;
    this.me = me;
    this.frozen = final;
    if (final) this.page = 0;
    const scores = new Map(rows.map((row) => [row[0], row]));
    this.entries = ids.map((id) => ({ id, name: name(id), role: role(id), row: scores.get(id) }));
    if (departed.length) {
      // The final score can arrive just before the updated roster.
      const active = new Set(ids);
      for (const { row } of departed) {
        const id = row[0];
        if (!active.has(id)) this.entries.push({ id, name: name(id), role: "", row, left: true });
      }
    }
    this.draw();
  }
  mount(panel: HTMLElement) {
    const actions = document.createElement("div");
    actions.className = "match-actions";
    while (panel.firstChild) actions.appendChild(panel.firstChild);
    const root = (this.root = document.createElement("section"));
    root.id = "match-board";
    root.setAttribute("aria-label", "Match leaderboard");
    root.innerHTML =
      '<div class="match-title"><h3>This game</h3><span></span></div>' +
      '<div class="match-scroll" tabindex="0"><table aria-label="Player stats"><thead><tr><th scope="col">#</th>' +
      columns
        .map(
          (col, i) =>
            '<th scope="col"><button data-sort="' +
            i +
            '" type="button">' +
            col +
            '<i aria-hidden="true"></i></button></th>',
        )
        .join("") +
      "</tr></thead><tbody></tbody></table></div>" +
      '<div class="match-pages" hidden><button type="button" aria-label="Previous players">‹</button><span></span><button type="button" class="find-me"></button><button type="button" aria-label="Next players">›</button></div>' +
      '<div class="role-guide" hidden></div>';
    for (const b of root.querySelectorAll<HTMLButtonElement>("[data-sort]")) {
      b.onclick = () => {
        const column = Number(b.dataset.sort) as Column;
        this.descending = this.column === column ? !this.descending : column !== 0;
        this.column = column;
        this.page = 0;
        this.draw(true);
      };
    }
    const [prev, find, next] = root.querySelectorAll<HTMLButtonElement>(".match-pages button");
    prev.onclick = () => {
      this.page--;
      this.draw(true);
    };
    next.onclick = () => {
      this.page++;
      this.draw(true);
    };
    find.onclick = () => {
      const index = this.entries.findIndex((a) => a.id === this.me);
      this.page = Math.floor(index / pageSize);
      this.draw();
      root.querySelector("tr.mine")?.scrollIntoView({ block: "nearest" });
    };
    const side = document.createElement("div");
    side.className = "match-side";
    side.append(root);
    // Keep controls close to the standings on wide screens. On a
    // phone the same elements fall into a single scrollable column.
    if (actions.querySelector(".stat")) {
      for (const item of actions.querySelectorAll(
        '[data-act="restart"], #rematch-wait, [data-act="challenge"], .result',
      ))
        side.append(item);
      if (actions.lastElementChild?.matches("hr")) actions.lastElementChild.remove();
    } else if (actions.querySelector('[data-act="resume"]')) {
      for (const item of actions.querySelectorAll('[data-act="friendly"], .mix')) side.append(item);
    }
    panel.append(actions, side);
    this.draw();
  }
  private draw(top = false) {
    const root = this.root;
    if (!root?.isConnected) return;
    const { entries, column, descending } = this;
    entries.sort((a, b) => {
      if (column && !!a.row !== !!b.row) return a.row ? -1 : 1;
      const diff = column ? (a.row?.[column] ?? 0) - (b.row?.[column] ?? 0) : names.compare(a.name, b.name);
      return (descending ? -diff : diff) || a.id - b.id;
    });
    const pages = Math.ceil(entries.length / pageSize);
    this.page = Math.max(0, Math.min(this.page, pages - 1));
    const first = this.page * pageSize,
      last = Math.min(entries.length, first + pageSize);
    root.querySelector(".match-title span")!.textContent =
      entries.length + (entries.length === 1 ? " player" : " players");
    for (const b of root.querySelectorAll<HTMLButtonElement>("[data-sort]")) {
      const current = Number(b.dataset.sort) === column;
      if (current) b.parentElement!.setAttribute("aria-sort", descending ? "descending" : "ascending");
      else b.parentElement!.removeAttribute("aria-sort");
    }
    const body = root.querySelector("tbody")!;
    body.replaceChildren();
    for (let i = first; i < last; i++) {
      const e = entries[i];
      const tr = body.insertRow();
      const mine = e.id === this.me;
      if (mine) tr.className = "mine";
      tr.insertCell().textContent = String(i + 1);
      const label = tr.insertCell();
      const holder = document.createElement("div");
      holder.innerHTML = roleIcon(e.role);
      const name = document.createElement("bdi");
      name.textContent = e.name;
      name.title = e.name;
      holder.append(name);
      if (e.left || (mine && e.name !== "YOU")) {
        const status = document.createElement("small");
        status.textContent = e.left ? "Left" : "You";
        holder.append(status);
      }
      label.append(holder);
      for (let j = 1; j <= 3; j++) {
        const cell = tr.insertCell();
        cell.textContent = e.row ? count.format(e.row[j]) : "–";
        if (column === j) cell.className = "ordered";
      }
    }
    const pager = root.querySelector<HTMLElement>(".match-pages")!;
    pager.hidden = pages <= 1;
    if (pages > 1) {
      const [prev, find, next] = pager.querySelectorAll("button");
      prev.disabled = !first;
      next.disabled = last === entries.length;
      pager.querySelector("span")!.textContent = first + 1 + "–" + last;
      const index = entries.findIndex((a) => a.id === this.me);
      find.hidden = index < 0;
      find.textContent = "You #" + (index + 1);
    }
    const roles = new Set(entries.map((e) => e.role));
    const guide = root.querySelector<HTMLElement>(".role-guide")!;
    guide.innerHTML = (
      [
        ["host", "Host"],
        ["area", "Area coordinator"],
        ["both", "Host + area coordinator"],
      ] as const
    )
      .filter(([role]) => roles.has(role))
      .map(([role, label]) => "<span>" + roleIcon(role) + label + "</span>")
      .join("");
    guide.hidden = !guide.childElementCount;
    if (top) root.querySelector(".match-scroll")!.scrollTop = 0;
  }
}
