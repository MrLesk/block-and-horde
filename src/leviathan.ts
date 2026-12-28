import { icon } from "./art.ts";
import { select } from "./audio.ts";
import { devourPreview, boss } from "./devour.ts";
import { COLOSSUS } from "./infected.ts";
import { leviathanFrames } from "./leviathan-art.ts";
import { actors, artReady, drawActor } from "./actor-sheet.ts";
import { pose } from "./render.ts";
import { surface } from "./scenery.ts";

const grid =
  '<svg class="icon" aria-hidden="true" viewBox="0 0 16 16" fill="currentColor"><path d="M1 1h6v6H1zM9 1h6v6H9zM1 9h6v6H1zM9 9h6v6H9z"/></svg>';
const loot = `<svg class="icon" aria-hidden="true" viewBox="0 0 20 16" shape-rendering="crispEdges">
  <path fill="#ffcd45" d="M2 0h16v2h2v12h-2v2H2v-2H0V2h2z"/>
  <path fill="#db681c" d="M1 6h18v2H1zm1 3h2v5H2zm14 0h2v5h-2z"/>
  <path fill="#392031" d="M5 3h10v10H5z"/><path fill="#fff3ac" d="M10 4h3L10 7h3l-6 5 2-4H7z"/>
</svg>`;

// Both views reuse the same frames. The lineup draws every actor at native
// resolution on a common baseline, including the fallback sprites.
function portrait(stage: HTMLElement, frames: HTMLCanvasElement[], reduced: boolean) {
  const button = stage.querySelector("button")!;
  const c = surface(128, 112);
  stage.prepend(c.canvas);
  c.canvas.setAttribute("role", "img");
  c.canvas.setAttribute("aria-label", "A six-eyed giant with claws and a glowing throat.");
  let lineup = false;
  function paint(i: number) {
    const w = c.canvas.width;
    const floor = c.canvas.height - 11;
    c.clearRect(0, 0, w, c.canvas.height);
    for (let j = 0; j < 31; j++) {
      const x = (j * 47 + i) % w;
      const y = (j * 37 + 224 - i * 2) % 112;
      c.fillStyle = j % 3 ? "#ff8c43" : "#ffda79";
      c.fillRect(x, y, j % 4 === 1 ? 2 : 1, 1);
    }
    const x = lineup ? 147 : 64;
    c.fillStyle = "#0e0b1caa";
    c.fillRect(x - 45, floor - 8, 90, 8);
    c.fillRect(x - 36, floor, 72, 2);
    if (lineup) {
      for (const [kind, center] of [
        [-1, 21],
        [COLOSSUS, 62],
      ]) {
        c.fillRect(center - 9, floor - 3, 18, 4);
        if (actors) drawActor(c, actors, kind, 0, 3, false, center, floor);
        else {
          const image = pose(kind, 1, 0, false);
          c.drawImage(image, center - (image.width >> 1), floor - image.height + 2);
        }
      }
    }
    c.drawImage(frames[i % frames.length], x - 50, floor - 83);
    // Asphalt thrown up along the lip of the hole.
    for (let j = 0; j < 28; j++) {
      const dx = ((j * 41) % 113) - 56;
      const y = floor - ((j * 31) % 7) + 3;
      const width = 2 + (j % 6);
      c.fillStyle = "#130f21";
      c.fillRect(x + dx, y, width, 3);
      c.fillStyle = ["#6e4655", "#483449", "#30283e"][j % 3];
      c.fillRect(x + dx + 1, y - 1, width - 1, 2);
      if (j % 3 === 0) {
        c.fillStyle = "#ff9141";
        c.fillRect(x + dx + 1, y - 1, width - 1, 1);
      }
    }
  }
  button.onclick = () => {
    select();
    lineup = !lineup;
    c.canvas.width = lineup ? 208 : 128;
    stage.classList.toggle("lineup", lineup);
    c.canvas.setAttribute(
      "aria-label",
      lineup
        ? "A survivor, a two-tile Colossus and a four-tile Leviathan at the same scale."
        : "A six-eyed giant with claws and a glowing throat.",
    );
    button.setAttribute("aria-pressed", String(lineup));
    button.innerHTML = lineup ? icon("turn") + "Close-up" : grid + "Compare sizes";
    paint(0);
  };
  paint(0);
  if (reduced && !actors)
    void artReady.then(() => {
      if (lineup && stage.isConnected) paint(0);
    });
  let last = 0;
  function tick(now: number) {
    if (!stage.isConnected) return;
    if (now - last >= 140 && !stage.closest("[hidden]")) {
      paint(Math.floor(now / 140) % 112);
      last = now;
    }
    requestAnimationFrame(tick);
  }
  if (!reduced) requestAnimationFrame(tick);
}

export function leviathanGuide(root: HTMLElement, ground: () => HTMLCanvasElement, back: () => void) {
  const frames = leviathanFrames();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  root.innerHTML = `<section class="leviathan" aria-label="Leviathan preview" tabindex="-1">
    <button class="boss-back">${icon("turn")} Zombies</button>
    <div class="boss-profile">
      <div class="scene boss-art">
        <span class="boss-tag">${icon("skull")} Boss preview</span>
        <div class="boss-sizes" aria-hidden="true"><span>You</span><span>Colossus</span><span>Leviathan</span></div>
        <button class="boss-compare" aria-pressed="false">${grid} Compare sizes</button>
      </div>
      <div class="boss-info">
        <div><span class="boss-wave">Wave ${boss.wave}</span><h3>Leviathan</h3></div>
        <div class="boss-stats">
          <div>${icon("heart")} ${boss.hp}<small>HP</small></div>
          <div>${icon("skull")} 80<small>Damage</small></div>
          <div>${grid} 4×4<small>Tiles</small></div>
          <div>${loot} 3<small>Crates</small></div>
        </div>
        <div class="boss-moves">
          <div>${icon("skull")}<div><h4>Devour</h4><p>Move off the cracks in ${boss.warning} seconds. It swallows walls and smaller zombies.</p></div></div>
          <div>${icon("target")}<div><h4>Weak point</h4><p>Shoot its glowing throat for 2× damage during the ${boss.feeding} seconds it feeds.</p></div></div>
          <div>${icon("blastwall")}<div><h4>Stun it</h4><p>Feed it a blast wall or a Bloater to stun it for ${boss.stun} seconds.</p></div></div>
        </div>
        <button class="button gold watch-devour">${icon("play")} Watch Devour</button>
      </div>
    </div>
    <div class="devour" hidden></div>
  </section>`;
  const prev = root.querySelector<HTMLButtonElement>(".boss-back")!;
  const info = root.querySelector<HTMLElement>(".boss-profile")!;
  const demo = root.querySelector<HTMLElement>(".devour")!;
  const watch = root.querySelector<HTMLButtonElement>(".watch-devour")!;
  portrait(root.querySelector(".boss-art")!, frames, reduced);
  watch.onclick = () => {
    select();
    root.querySelector(".leviathan")!.scrollTop = 0;
    info.hidden = true;
    demo.hidden = false;
    prev.innerHTML = icon("turn") + "Leviathan";
    devourPreview(demo, ground(), frames, reduced);
  };
  prev.onclick = () => {
    select();
    if (demo.hidden) return back();
    demo.replaceChildren();
    demo.hidden = true;
    info.hidden = false;
    prev.innerHTML = icon("turn") + "Zombies";
    watch.focus();
  };
  root.querySelector<HTMLElement>(".leviathan")!.focus({ preventScroll: true });
}
