import { readFile } from "node:fs/promises";
import { median, metrics } from "./bench-metrics.mjs";

const escape = (text) =>
  String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const fmt = (n) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const sum = (items, key) => items.reduce((total, item) => total + item[key], 0);
const names = {
  split: "Two camps",
  crowd: "One camp",
  bridge: "Connected camps",
};
// A lower CPU reading alone must not imply that the game responds faster.
function outcome(c, compact = false) {
  const better = c.rows.filter((r) => r.status === "better");
  const worse = c.rows.filter((r) => r.status === "worse");
  if (c.verdict === "incomplete") return compact ? "Missing checks" : "Some area receipts are missing";
  if (c.verdict === "sample") return compact ? "Sample" : "More trials needed";
  if (better.length && worse.length) return compact ? "Mixed results" : "Some gains, some losses";
  const changes = better.length ? better : worse;
  if (!changes.length) {
    if (c.verdict === "variable") return compact ? "Varied" : "Results varied";
    return compact ? "Similar" : "No clear change";
  }
  const direction = better.length ? "lower" : "higher";
  if (compact) return changes.length + " " + direction;
  if (changes.length === 2 && changes.every((m) => m.key === "delay" || m.key === "typical"))
    return better.length ? "Faster input confirmation" : "Slower input confirmation";
  if (changes.length > 1) return changes.length + " measures were " + direction;
  const row = changes[0];
  if (row.key === "cpu") return better.length ? "Less browser CPU time" : "More browser CPU time";
  if (row.key === "stalls") return better.length ? "Fewer long frame gaps" : "More long frame gaps";
  if (row.key === "delay") return better.length ? "Faster input replies" : "Slower input replies";
  if (row.key === "typical")
    return better.length ? "Faster replies for the median guest" : "Slower replies for the median guest";
  if (row.key === "repairs") return better.length ? "Fewer full repairs" : "More full repairs";
  if (row.key === "unmatched") return better.length ? "Fewer commands combined" : "More commands combined";
  return row.label + " was " + direction;
}
const scopes = {
  preview: ["Current game", "With preview"],
  "baseline-change": ["Earlier game", "Current game"],
  "preview-change": ["Earlier preview", "Current preview"],
};
const titles = {
  preview: "Preview off vs on",
  "baseline-change": "Game over time",
  "preview-change": "Preview over time",
};
function menu(report) {
  const cases = report.comparisons;
  if (cases.length === 1) return "";
  const groups = new Map();
  for (const [i, c] of cases.entries()) {
    const key = c.players + " players · " + names[c.layout];
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ i, c });
  }
  const variants = new Set(cases.map((c) => c.scope));
  const headings = [...variants].map((s) => `<span>${titles[s]}</span>`).join("");
  return `<nav aria-label="All comparisons" style="--columns:${variants.size}"><div class="head"><span>${report.trials.length} trials ${report.config.alternateMode ? "across builds" : "in this build"}</span>${headings}</div>
    ${[...groups]
      .map(
        ([label, group]) =>
          `<div><span>${label}</span>${group
            .map(
              ({ i, c }) =>
                `<button data-index="${i}" class="${c.verdict}" aria-label="${label}, ${titles[c.scope]}, ${outcome(c)}${c.peaks.length ? ", check individual runs" : ""}" aria-controls="case-${i}">${outcome(c, true)}${c.peaks.length ? " <em>!</em>" : ""}</button>`,
            )
            .join("")}</div>`,
      )
      .join("")}</nav>`;
}
const badges = {
  within: "Similar",
  sample: "Sample",
  varies: "Mixed",
  worse: "Higher",
  better: "Lower",
};

function rows(c) {
  return c.rows
    .map(({ label, unit, base, next, delta, status, a, b }) => {
      const sign = delta > 0 ? "+" : "";
      const percent =
        unit === "%"
          ? sign + fmt(delta) + " pp"
          : base
            ? sign + fmt((100 * delta) / base) + "%"
            : sign + fmt(delta);
      const scale = 100 / Math.max(0.01, base, next);
      return `<tr class="${status}"><th scope="row">${label} <small>${unit}</small></th>
      <td>${fmt(base)}</td><td>${fmt(next)}</td>
      <td class="bars"><span style="width:${scale * base}%"></span><span style="width:${scale * next}%"></span></td>
      <td>${percent}</td><td><strong>${badges[status]}</strong></td></tr>
      <tr class="runs" hidden><td colspan="6">${a.map((v, i) => `<span>Pair ${i + 1} &nbsp; ${fmt(v)} → ${fmt(b[i])} ${unit}</span>`).join("")}</td></tr>`;
    })
    .join("");
}
function diagnostics(trials) {
  const decisions = sum(trials, "decisions");
  if (!decisions) return "";
  const plan = median(trials.map((t) => t.planningP95));
  const multiple = sum(trials, "multiple");
  const addressed = sum(trials, "addressed");
  const corrected = sum(trials, "corrected");
  return `<details class="areas"><summary>How often could browsers share the work?</summary>
    <p>The preview suggested at least two browsers for active fights in <b>${fmt(multiple)} of ${fmt(decisions)}</b> decisions. Empty areas do not count. Planning took <b>${fmt(plan)} ms</b> per decision at p95, using the median of the runs. It runs about once a second. These figures cover up to the last 120 decisions per trial after warmup.</p>
    <p>Across the full runs, the coordinator corrected the area in <b>${fmt(corrected)} of ${fmt(addressed)}</b> guest inputs. A guest can cross an area border while the command travels. The coordinator uses the last confirmed position. A held input can apply to several steps.</p>
    <p>All players still ran the full simulation. These proposals measure possible assignments. Their effect on gameplay speed remains untested.</p>
    </details>`;
}

function relayDetails(c, first, second) {
  if (!c.relayPaths) return "";
  const paths = c.relayPaths.flat();
  const time = (r) => (Number.isFinite(r.medianMs) ? fmt(r.medianMs) + " ms" : "Unavailable");
  return `<details class="relay"><summary>TURN confirmed on ${fmt(sum(paths, "links"))} coordinator links across both sides</summary>
    <p>TURN relays messages when a direct connection fails. We forced it for this test. Each number below is the median time for a packet to travel to the other browser and back, measured at the end of one game.</p>
    ${c.relayPaths.map(([left, right], i) => `<p><b>Pair ${i + 1}</b> · ${first} ${time(left)} · ${second} ${time(right)}</p>`).join("")}
    <p>We received times for ${fmt(sum(paths, "measured"))} of ${fmt(sum(paths, "links"))} links. These readings cover the coordinator’s own links. They exclude extra hops through helpers. They help explain network changes and do not affect the score.</p>
  </details>`;
}

function comparison(c, report, index) {
  const [a, b] = scopes[c.scope];
  const latest = report.trials.filter(
    (t) =>
      t.players === c.players &&
      t.side !== "earlier" &&
      t.layout === c.layout &&
      t.mode === (c.scope === "baseline-change" ? "baseline" : "preview"),
  );
  const missed = sum(latest, "missed"),
    bad = sum(latest, "mismatches");
  const unchecked = sum(latest, "assigned") - sum(latest, "verified");
  const minFPS = Math.min(...latest.map((t) => t.fps));
  const inactive = sum(latest, "inactive");
  const fewest = Math.min(...latest.map((t) => t.minSamples));
  const most = Math.max(...latest.map((t) => t.maxSamples));
  const worstShare = Math.max(...latest.map((t) => t.noSeparateReply));
  const last = Math.max(...latest.map((t) => t.maxPending));
  const pairs = c.pairs + (c.pairs === 1 ? " pair" : " pairs");
  const extra = c.players - c.render;
  return `<section class="case" id="case-${index}" ${index ? "hidden" : ""}>
  <div class="top"><div><p class="eyebrow">${titles[c.scope]} · ${c.players} players · ${names[c.layout]} · ${pairs}</p>
  <h2>${outcome(c)}</h2></div><div class="check ${missed || bad ? "alert" : ""}">${missed || bad ? "Incomplete routing checks" : "All game states matched"}</div></div>
  <div class="detail">${c.render} rendered views${extra ? " · " + extra + (extra === 1 ? " extra simulation" : " extra simulations") : ""} · ${latest[0].links} linked to coordinator${latest[0].forwarded ? " · " + latest[0].forwarded + " via helpers" : ""}<br>${b} · Lowest average ${fmt(minFPS)} FPS · ${fmt(sum(latest, "checks"))} input replies · Lower is better in every row</div>
  ${
    c.peaks.length
      ? `<aside><b>Check individual runs</b>
    ${c.peaks.map((event) => `<div>${event.side === "a" ? a : b} · ${event.text}</div>`).join("")}</aside>`
      : ""
  }
  <div class="table-wrap">
  <table aria-label="Median across ${pairs}"><thead><tr><th>Median result</th><th><i></i>${a}</th><th><i></i>${b}</th><th class="bars"></th><th>Change</th><th>Signal</th></tr></thead>
  <tbody>${rows(c)}</tbody></table></div>
  <div class="bottom"><button type="button" aria-expanded="false">Show all pairs</button><small>95% of samples fall at or below p95.</small></div>
  ${Number.isFinite(fewest) ? `<p class="coverage">${b} · Each guest sent ${fmt(fewest)}${fewest === most ? "" : "–" + fmt(most)} inputs per run. Target ${fmt(report.config.seconds * 30)} at 30 per second.</p>` : ""}
  ${Number.isFinite(worstShare) && Number.isFinite(last) ? `<p class="coverage">The lowest share of inputs with separate replies for any guest was ${fmt(100 - worstShare)}%. We counted every input sent, including up to ${fmt(last)} per guest still in flight when the trial ended.</p>` : ""}
  ${latest[0].localDraws ? `<p class="coverage">Local draws measured for ${fmt(sum(latest, "localDraws"))} of ${fmt(sum(latest, "activeSamples"))} active inputs in rendered guest views.${inactive ? " Draw timing excludes " + fmt(inactive) + " inputs while players were down or inactive." : ""}</p>` : ""}
  ${relayDetails(c, a, b)}${
    c.scope === "baseline-change"
      ? ""
      : `<div class="notes">
    <article><span>Inputs checked</span><b>${fmt(sum(latest, "verified"))}</b>${fmt(sum(latest, "remote"))} on other browsers</article>
    <article><span>Routing checks</span><b>${fmt(bad)} mismatched</b>${fmt(missed)} missed${unchecked ? " · " + fmt(unchecked) + " inputs unchecked" : ""}</article>
    <article><span>Preview traffic</span><b>${fmt((100 * sum(latest, "observationBytes")) / sum(latest, "allBytes"))}%</b>of total game data sent</article>
    </div>${diagnostics(latest)}`
  }</section>`;
}

export async function html(report) {
  const cfg = report.config;
  const font = await readFile("node_modules/@fontsource/jersey-10/files/jersey-10-latin-400-normal.woff2");
  const license = await readFile("node_modules/@fontsource/jersey-10/LICENSE", "utf8");
  const path = cfg.relay ? "Cloudflare TURN" : cfg.site === "local" ? "Local WebRTC" : "WebRTC";
  const cases = report.comparisons;
  const problem = cases.findIndex((c) => c.regression);
  const repair = cases.findIndex((c) => c.peaks.some((e) => e.key === "repairs"));
  const selected =
    problem >= 0
      ? problem
      : repair >= 0
        ? repair
        : Math.max(
            0,
            cases.findLastIndex((c) => c.scope === "baseline-change"),
          );
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Block &amp; Horde · Multiplayer benchmark</title>
<style>
@font-face{font-family:Jersey;src:url(data:font/woff2;base64,${font.toString("base64")})}
:root{color-scheme:dark;--bg:#100f1c;--panel:#1f1d30;--muted:#bbb8d0;--gold:#ffcf61;--green:#88e8cd;--border:#3b374d}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:#fff3dc;font:15px/1.5 system-ui,sans-serif;font-variant-numeric:tabular-nums}
main{width:min(1024px,94%);margin:38px auto 60px}
header,.top,.bottom{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
header{margin-bottom:20px}
nav{margin:0 0 18px;font-size:14px}
nav div{display:grid;grid-template-columns:1.5fr repeat(var(--columns),1fr);align-items:center;gap:6px;margin-bottom:6px}
nav button{padding:7px;color:var(--muted);background:#201d30;border-color:#393548}
nav .head{text-align:center;color:var(--muted);font-size:13px}
nav .head span:first-child{text-align:left}
nav .gain{color:var(--green)}nav .variable{color:var(--gold)}
nav .regression,nav .mixed,nav .incomplete{color:#ffa18f}
nav button:hover{border-color:var(--muted)}
nav em{color:var(--gold);font-weight:800;font-style:normal}
nav [aria-pressed=true]{border-color:var(--gold);background:#363149;box-shadow:inset 0 -2px var(--gold)}
@media(min-width:751px){header select{display:none}}
h1,h2,.brand{font:normal clamp(38px,6.6vw,65px)/.95 Jersey,monospace;margin:0}
.brand,.eyebrow{text-transform:uppercase;letter-spacing:.07em;color:var(--gold)}
.brand{font-size:26px;margin:0 0 7px}.brand:before{content:"";display:inline-block;background:var(--gold);width:13px;height:13px;box-shadow:6px 6px var(--green);margin-right:15px}
h2{font-size:clamp(34px,4.4vw,47px)}
.eyebrow{font-weight:750;margin:0 0 6px;font-size:12px}
.case{padding:clamp(14px,3vw,32px);border:1px solid var(--border);border-top:4px solid #625478;background:var(--panel);box-shadow:0 6px #090915}
small,.detail,footer,details{font-size:14px;color:var(--muted)}
.detail{margin:12px 0 23px}
.check{padding:6px 11px;background:#1a3a39;color:var(--green);font-weight:650;font-size:13px}
.alert{background:#462a35;color:#ffa18f}
aside{font-size:14px;background:#312937;color:#fff3dc;border-left:3px solid var(--gold);padding:10px 15px;margin-bottom:12px}
aside b{color:var(--gold)}
.table-wrap{overflow:auto}
table{width:100%;border-collapse:collapse;line-height:1.35;text-align:right}
td,th{padding:14px 8px;white-space:nowrap;border-bottom:1px solid var(--border)}
th:first-child{text-align:left;padding-left:0}
th:last-child,td:last-child{padding-right:0}
thead th{font-size:13px;color:var(--muted);font-weight:600}
tbody th{font-weight:540}td:nth-child(3){font-weight:700}
th small{font-weight:400;font-size:12px;margin-left:4px}
i,.bars span{background:#a39cca}
i{display:inline-block;width:9px;height:9px;margin-right:6px}
th:nth-child(3) i,.bars span+span{background:var(--green)}
.bars{width:17%}.bars span{display:block;height:6px;margin:4px 0}
strong{font-size:13px;color:var(--muted);font-weight:600}
.worse strong,.worse td:nth-last-child(2){color:#ffa18f}
.better strong,.better td:nth-last-child(2){color:var(--green)}
.varies strong{color:var(--gold)}
.runs td{text-align:left;font-size:13px;white-space:normal;color:var(--muted);background:#191829}
.runs span{display:inline-block;margin:2px 18px 2px 0}
button,select{font:inherit;font-weight:600;font-size:14px;padding:10px 15px;border:1px solid #645b83;background:#302c49;cursor:pointer;color:inherit;max-width:100%}
button:focus-visible,select:focus-visible,summary:focus-visible{outline:2px solid var(--gold)}
.bottom{margin:15px 0 0}
.coverage{font-size:13px;color:var(--muted);max-width:90ch;margin:16px 0 0}
.legend{font-size:13px;color:var(--muted);margin:-7px 0 18px}.legend b{color:var(--gold);padding-right:4px}
.notes{display:grid;grid-template-columns:repeat(3,1fr);margin-top:24px;padding-top:22px;border-top:1px solid var(--border)}
article{font-size:13px;color:var(--muted)}
article span{display:block;color:#dbd6e5;font-size:14px}
article b{display:block;color:#fff4de;font:34px/1.2 Jersey,monospace}
summary{cursor:pointer;color:var(--gold);font-weight:650;padding:12px 0}
details{margin-top:12px}details p{max-width:85ch;margin-top:3px}
footer{padding-top:12px;border-top:1px solid var(--border);overflow-wrap:anywhere}
@media(max-width:750px){.bars,nav{display:none}main{margin-top:25px}table{font-size:13px}.notes{gap:12px}article b{font-size:27px}}
@media(max-width:660px){
  .notes{grid-template-columns:1fr}article b{display:inline;margin-right:10px}select{width:100%}
  table,thead,tbody,.runs:not([hidden]),.runs td{display:block}
  tr:not(.runs){display:grid;grid-template-columns:repeat(4,minmax(0,1fr));align-items:center;border-bottom:1px solid var(--border)}
  td,th{padding:4px 0 11px 2px;white-space:normal;overflow-wrap:anywhere;border-bottom:0}
  thead th{padding-top:0;font-size:12px}thead th:first-child{display:none}
  tbody th{grid-column:1/-1;font-size:14px;padding-top:10px}
  td:nth-child(2),thead th:nth-child(2){text-align:left;padding-left:0}
  .runs td{padding:9px}strong{font-size:12px}
}
@media print{body{background:white;color:black}.case[hidden]{display:block}.case{break-inside:avoid}select,button,nav{display:none}*{color:black!important;background:white!important;box-shadow:none!important}}
</style></head>
<body><main><header><div><div class="brand">Block &amp; Horde</div><h1>Multiplayer benchmark</h1></div>
<select aria-label="Choose comparison" ${cases.length === 1 ? "hidden" : ""}>${report.comparisons
    .map(
      (c, i) =>
        `<option value="${i}" ${i === selected ? "selected" : ""}>${c.players} players · ${names[c.layout]} · ${titles[c.scope]}${c.regression || c.peaks.length ? " · !" : ""}</option>`,
    )
    .join("")}</select></header>
<div class="detail">${path} · One machine · ${cfg.seconds}s per trial after ${cfg.warmup}s warmup${cfg.rtt || cfg.jitter || cfg.stall ? ` · +${cfg.rtt} ms per link · ±${cfg.jitter} ms variation · ${cfg.stall} ms stalls` : " · No added delay"}</div>
${menu(report)}
${cases.length > 1 && cases.some((c) => c.peaks.length) ? '<p class="legend"><b>!</b> Check individual runs for long frames or recovery problems.</p>' : ""}
${report.comparisons.map((c, i) => comparison(c, report, i)).join("")}
<details><summary>How to read these results</summary>
<p>${path}. Each pair started with the same players, positions, seed and scripted controls. Each trial ran ${cfg.warmup} seconds of warmup and ${cfg.seconds} measured seconds. ${cfg.alternateMode ? "Each pair ran both builds in the same mode. We alternated which build ran first." : "Within each build, we alternated whether the preview ran first or second."} All browsers ran on one machine.</p>
<p>The preview still runs the entire game. It checks which browser would handle each area. It cannot prove a speedup from dividing the simulation. Only the live coordinator makes decisions.</p>
<p>Input delay measures how long a guest waits for the game to confirm a command. Local prediction can display movement sooner. We measure the 95th percentile (p95) for each guest, including players without a rendered view. The worst p95 is the highest of these values. The median p95 is the middle one. A two-hop path uses another browser to pass updates. A TURN relay can be on either path. Frame gap takes the worst p95 among rendered views. CPU adds all Chromium processes, in milliseconds per 30 Hz game step. Multiple cores can work at once.</p>
${report.trials[0].localDraw ? "<p>Local draw measures the time from submitting an input to finishing the next draw with an active predicted player. It takes the highest p95 across rendered guests. It excludes time before the game samples the controls, time on a physical display and time while the player is down. It does not show whether every command caused visible movement. A sample can miss the next draw when the player goes down or the trial ends.</p>" : ""}
<p>Combined samples have no separate reply because the game has already confirmed a later command. We leave out commands still in flight at the end. The change is in percentage points (pp). A higher value alongside lower delay deserves a closer look.</p>
<p>Each guest must send within 5% of the planned number of inputs during measurement. This catches overloaded test clients that still receive updates but stop sending controls.</p>
<p>Coordinator upload excludes warmup. CPU and total application bytes include warmup. Network totals include forwarded copies, exclude protocol overhead and use decimal KB. Preview traffic is its share of total bytes with the feature enabled. A missed check means the area result did not arrive by the next check. Unchecked inputs include any assigned inputs in a final unfinished window or still awaiting a reply.</p>
<p>Each table column shows the median across runs. The frame rate, input replies and routing totals describe the right-hand version across all its trials. We flag a change when both the median and at least two thirds of matched pairs exceed the limits in the same direction. Fewer than three pairs give a sample only. These limits are practical thresholds. Small timing differences can change the order in which inputs arrive.</p>
<ul>${metrics
    .filter(([k]) => report.comparisons.some((c) => c.rows.some((r) => r.key === k)))
    .map(([, label, unit, floor, percent]) =>
      floor === 0 && percent === 0
        ? `<li>${label} flags any repeated change.</li>`
        : `<li>${label} uses the larger of ${floor} ${unit === "%" ? "percentage point" : unit} and ${fmt(percent * 100)}%.</li>`,
    )
    .join("")}</ul>
</details><footer>${escape(report.started.slice(0, 16).replace("T", " "))} UTC · ${escape(report.machine.cpu)} · Chromium ${escape(report.trials[0].browser)} · ${path} · Added delay ${cfg.rtt} ms · Jitter ${cfg.jitter} ms · Stall ${cfg.stall} ms<br>Game ${escape(report.source)} · Test driver ${escape(report.driver)}${report.previous ? " · Compared with " + escape(report.previous) : ""}</footer>
</main><script>
const select=document.querySelector("select"), cases=document.querySelectorAll(".case"), buttons=document.querySelectorAll("nav button");
select.onchange=()=>{
  cases.forEach((s,i)=>s.hidden=i!==Number(select.value));
  buttons.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.index===select.value)));
};
buttons.forEach(b=>b.onclick=()=>{select.value=b.dataset.index;select.onchange()});
select.onchange();
for(const s of cases){const b=s.querySelector("button");b.onclick=()=>{
  const expand=b.getAttribute("aria-expanded")!=="true";
  b.setAttribute("aria-expanded",String(expand));b.textContent=expand?"Hide pairs":"Show all pairs";
  for(const row of s.querySelectorAll(".runs"))row.hidden=!expand;
};}
</script><!-- ${license.replaceAll("--", "==")} --></body></html>`;
}
