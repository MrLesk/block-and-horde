import { actors, artReady, drawActor } from "./actor-sheet.ts";
import { icon } from "./art.ts";
import { NAME_LIMIT } from "./names.ts";
import { pose } from "./render.ts";
import { surface } from "./scenery.ts";
import { directions, gait } from "./sprite-layout.ts";
import { autoPreset, outfits, presets, survivorKind, type Preset } from "./survivors.ts";

export function nameInput(id: string, label = "Name") {
  return (
    '<label class="nickname"><span>' +
    label +
    '</span><input id="' +
    id +
    '" aria-label="Player name" placeholder="Optional" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" maxlength="' +
    NAME_LIMIT +
    '"></label>'
  );
}

// Share the six small portraits across the lobby, even for very large teams.
const portraits = new Map<Preset, string>();
export function portrait(preset: Preset) {
  let src = portraits.get(preset);
  if (!src) {
    const c = surface(20, 20);
    const kind = survivorKind(preset);
    if (actors) drawActor(c, actors, kind, 0, 3, false, 10, 27);
    else c.drawImage(pose(kind, 1, 0, false), 0, 3);
    src = c.canvas.toDataURL();
    if (actors) portraits.set(preset, src);
  }
  const image = new Image();
  image.src = src;
  image.alt = "";
  image.className = "portrait";
  return image;
}

// Like the Field Guide, a strip of the real walking frames can turn on
// hover or keyboard focus without adding work to the game loop.
function preview(preset: Preset) {
  const kind = survivorKind(preset);
  const frames = actors ? directions : 1;
  const c = surface(30 * frames, 30);
  for (let i = 0; i < frames; i++) {
    if (actors) drawActor(c, actors, kind, gait[i % 4], (3 + i) % directions, false, 30 * i + 15, 27);
    else c.drawImage(pose(kind, 1, 0, false), 5, 6);
  }
  c.canvas.style.width = 100 * frames + "%";
  c.canvas.style.animationTimingFunction = "steps(" + frames + ")";
  const stage = document.createElement("div");
  stage.className = "survivor-stage";
  stage.append(c.canvas);
  return stage;
}

export class SurvivorPicker {
  private readonly button = document.createElement("button");
  private readonly dialog = document.createElement("dialog");
  private auto = autoPreset(1);
  private readonly change: (preset?: Preset) => void;
  preset?: Preset;

  constructor(saved: Preset | undefined, change: (preset?: Preset) => void) {
    this.preset = saved;
    this.change = change;
    this.button.id = "survivor";
    this.button.dataset.act = "survivor";
    this.button.setAttribute("aria-haspopup", "dialog");
    const dialog = this.dialog;
    dialog.id = "survivors";
    this.button.setAttribute("aria-controls", dialog.id);
    dialog.setAttribute("aria-labelledby", "survivor-title");
    dialog.innerHTML =
      '<h2 id="survivor-title">Choose survivor</h2>' +
      '<button class="square" aria-label="Close">' +
      icon("close") +
      '</button><form method="dialog">' +
      nameInput("survivor-name", "Public name") +
      '<button class="button gold">Done</button></form>' +
      '<div class="survivor-grid"></div>';
    dialog.querySelector("button")!.onclick = () => dialog.close();
    // Escape closes only this dialog, even over a lobby, a pause or the name field.
    dialog.onkeydown = (event) => {
      event.stopPropagation();
      // Keep Tab and Escape native. Arrow keys move through the three columns.
      const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[event.key];
      if (!offset) return;
      const options = Array.from(dialog.querySelectorAll<HTMLButtonElement>("[data-preset]"));
      const i = options.indexOf(document.activeElement as HTMLButtonElement);
      if (i < 0) return;
      event.preventDefault();
      options[Math.min(options.length - 1, Math.max(0, i + offset))].focus();
    };
    document.body.append(dialog);
    if (!actors)
      void artReady.then((ready) => {
        if (!ready) return;
        this.refresh();
        if (dialog.open) {
          const focused = document.activeElement?.matches("[data-preset]");
          this.options();
          if (focused) dialog.querySelector<HTMLButtonElement>("[autofocus]")!.focus();
        }
      });
  }

  mount(parent: Element, id: number) {
    this.auto = autoPreset(id);
    this.refresh();
    parent.prepend(this.button);
  }

  unmount() {
    this.dialog.close();
    this.button.remove();
  }

  private refresh() {
    const current = this.preset ?? this.auto;
    this.button.title = "Choose survivor and name (" + (this.preset ?? "Auto · " + current) + ")";
    this.button.setAttribute("aria-label", this.button.title);
    const label = document.createElement("span");
    label.textContent = current;
    this.button.replaceChildren(portrait(current), label);
  }

  private options() {
    const grid = this.dialog.querySelector(".survivor-grid")!;
    grid.replaceChildren();
    for (const preset of [...presets, undefined]) {
      const option = document.createElement("button");
      option.dataset.preset = preset ?? "auto";
      option.setAttribute("aria-pressed", String(this.preset === preset));
      if (preset) {
        option.style.setProperty("--accent", outfits[preset].bandLight);
        option.append(preview(preset), preset);
      } else {
        const label = document.createElement("small");
        label.textContent = "By player number";
        option.append(portrait(this.auto), "Auto", label);
      }
      option.onclick = () => {
        if (preset === this.preset) return;
        // Keep the focused button and the name field in place while browsing.
        grid.querySelector('[aria-pressed="true"]')!.setAttribute("aria-pressed", "false");
        option.setAttribute("aria-pressed", "true");
        this.preset = preset;
        this.refresh();
        this.change(preset);
      };
      grid.append(option);
    }
    grid.querySelector<HTMLButtonElement>('[aria-pressed="true"]')!.autofocus = true;
  }

  open() {
    this.options();
    this.dialog.showModal();
  }
}
