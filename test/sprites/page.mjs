import { Arena, pose } from "../../src/render.ts";
import { COLOSSUS } from "../../src/infected.ts";
import { charge } from "../../src/charge.ts";
import { COLS } from "../../src/grid.ts";
import { chargeFrame, frames, scene, scenes } from "./scene.mjs";
import { angles, poses } from "./colossus.mjs";
import { measure, modes, sprites } from "./bench.mjs";

const el = (id) => document.getElementById(id);
const arena = new Arena(document.createElement("canvas"));
const status = (msg) => (el("status").textContent = msg);
const reports = window.saved;
let art,
  preview,
  running = false,
  interrupted = false;
let frame = 0,
  playing = !arena.reduced,
  mode = 1,
  direction = 0,
  spec = scenes[0];
function resize() {
  // Use the entire viewport for Arena.resize, then fit that exact buffer into the preview.
  arena.canvas.remove();
  arena.resize();
  arena.canvas.removeAttribute("style");
  el("arena").append(arena.canvas);
}
function count(s) {
  el("count").textContent = [
    s.players + " players",
    s.zombies.toLocaleString("en") + " zombies",
    s.giants + (s.giants === 1 ? " charge" : " simultaneous charges"),
    arena.canvas.width + " × " + arena.canvas.height,
  ].join(" · ");
}
function reset() {
  arena.reset();
  preview = scene(arena, spec, direction);
  highlight(spec, modes[mode]);
  art.select(modes[mode]);
  count(spec);
  draw();
}
function draw() {
  preview.draw(frame, preview.prepare(frame));
  const d = direction,
    rush = frame >= charge.windup * 2;
  const steps = [1, COLS, -1, -COLS];
  const hit = Math.floor(frame / 2) === charge.windup - 3;
  const [angle, stage] = chargeFrame(
    {
      x: 0,
      y: 0,
      from: -2 * steps[(d + 1) % 4],
      delay: charge.windup - Math.floor(frame / 2),
      charge: { phase: rush ? "rush" : "windup" },
    },
    steps[d] * 12,
    arena.reduced,
  );
  for (const [id, image] of [
    ["old", pose(COLOSSUS, d === 2 ? -1 : 1, rush ? 3 : 2, hit)],
    ["new", art.png(angle, stage, hit)],
  ]) {
    const c = el(id).getContext("2d");
    c.clearRect(0, 0, c.canvas.width, c.canvas.height);
    c.drawImage(image, 0, 0);
  }
  el("phase").textContent = poses[stage];
  el("scrub").value = frame;
  el("play").textContent = playing ? "Pause" : "Play";
}
let last = 0;
function animate(now) {
  const advance = Math.floor((now - last) * 0.06);
  if (!running && playing && advance > 0) {
    frame = (frame + Math.min(4, advance)) % frames;
    last = advance > 4 ? now : last + advance / 0.06;
    draw();
  }
  if (!running) requestAnimationFrame(animate);
}
function highlight(s, name) {
  for (const [id, index] of [
    ["mode", modes.indexOf(name)],
    ["scene", scenes.indexOf(s)],
    ["direction", direction],
  ])
    for (const [i, btn] of Array.from(el(id).children).entries())
      btn.setAttribute("aria-pressed", i === index);
}
function group(id, names, onSelect) {
  const parent = el(id);
  for (const [i, name] of names.entries()) {
    const btn = document.createElement("button");
    btn.textContent = name;
    if (id === "direction") btn.prepend(art.png((i * angles) / 4, 1, false));
    btn.onclick = () => {
      onSelect(i);
      reset();
    };
    parent.append(btn);
  }
}
function results() {
  const selector = el("reports");
  const report = reports[selector.selectedIndex];
  el("meta").textContent =
    (report.cpu ? report.cpu + " · " : "") +
    report.viewport.join(" × ") +
    " viewport · " +
    report.canvas.join(" × ") +
    " canvas · " +
    report.results[0].rows[0].frames +
    " samples per mode and scene · " +
    report.rounds +
    " passes";
  el("summary").replaceChildren();
  for (const s of report.results) {
    const table = document.createElement("table");
    table.createCaption().textContent =
      s.title + " · " + s.giants + (s.giants === 1 ? " charge" : " charges");
    const head = table.createTHead().insertRow();
    for (const text of ["Mode", "Median", "P95", "Gap", "Late"]) {
      const th = document.createElement("th");
      th.textContent = text;
      head.append(th);
    }
    const body = table.createTBody();
    for (const r of s.rows) {
      const tr = body.insertRow();
      for (const val of [r.mode, r.median.toFixed(2), r.p95.toFixed(2), r.gap95.toFixed(1), r.late])
        tr.insertCell().textContent = val;
    }
    el("summary").append(table);
  }
}
function show(index) {
  const selector = el("reports");
  selector.hidden = false;
  selector.replaceChildren(...reports.map((r) => new Option(r.label)));
  selector.selectedIndex = index;
  selector.onchange = results;
  results();
}
function check() {
  if (interrupted || document.hidden)
    throw Error("Run stopped. Keep this page visible and the window size fixed.");
}
async function run(full = false) {
  if (running) {
    interrupted = true;
    return;
  }
  running = true;
  interrupted = false;
  el("run").textContent = "Stop";
  const controls = document.querySelectorAll(".grid button, .grid input");
  for (const c of controls) c.disabled = true;
  try {
    const report = await measure(
      arena,
      art,
      (s, name, done, total) => {
        highlight(s, name);
        count(s);
        status("Measuring " + s.title + " · " + name + " · Pass " + (done + 1) + " of " + total);
        el("progress").firstElementChild.style.width = (100 * done) / total + "%";
      },
      check,
      full,
    );
    const label = "This device";
    if (reports.at(-1)?.label === label) reports.pop();
    reports.push({ label, ...report });
    show(reports.length - 1);
    status("Complete. See this device’s timings below.");
    el("progress").firstElementChild.style.width = "100%";
    return report;
  } catch (e) {
    status(
      interrupted ? "Stopped. Keep the tab visible and the window size fixed for a full run." : e.message,
    );
    el("progress").firstElementChild.style.width = "0";
    if (!interrupted) throw e;
  } finally {
    running = false;
    for (const c of controls) c.disabled = false;
    el("run").textContent = "Run benchmark";
    resize();
    reset();
    requestAnimationFrame(animate);
  }
}

async function init() {
  await document.fonts.load("12px Jersey");
  resize();
  art = await sprites(arena);
  group("mode", modes, (i) => (mode = i));
  group(
    "scene",
    scenes.map((s) => s.title),
    (i) => (spec = scenes[i]),
  );
  group("direction", ["Right", "Down", "Left", "Up"], (i) => (direction = i));
  el("play").onclick = () => {
    playing = !playing;
    draw();
  };
  el("scrub").max = frames - 1;
  el("scrub").oninput = (e) => {
    playing = false;
    frame = Number(e.target.value);
    draw();
  };
  el("run").disabled = false;
  el("run").onclick = () => run().catch(console.error);
  window.addEventListener("resize", () => {
    if (running) interrupted = true;
    else {
      resize();
      reset();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (running) interrupted = true;
  });
  status(art.checked + " frames match the live model. A full test takes about a minute at 60 Hz.");
  if (reports.length) show(0);
  reset();
  requestAnimationFrame(animate);
}
window.lab = {
  ready: init().catch((e) => {
    status(e.message);
    throw e;
  }),
  run,
};
