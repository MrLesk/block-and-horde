export function labelChallenge(wave: number) {
  const label = document.getElementById("solo-label")!;
  label.textContent = wave ? "Beat wave " + wave : "Play solo";
  label.classList.toggle("long", wave > 99);
  label.parentElement!.ariaLabel = wave ? label.textContent + " in solo play" : null;
}

// Direct links and in-game dialogs use the same keyboard controls. The hosted
// page can bind them before downloading the guide entries or the game.
export function guideControls(root: HTMLElement, open: (index: number) => void) {
  const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-section]"));
  const panel = root.querySelector<HTMLElement>("#field-page")!;
  for (const [i, tab] of tabs.entries()) {
    tab.onclick = () => open(i);
    tab.onkeydown = (event) => {
      const n = tabs.length;
      const next = { ArrowLeft: (i + n - 1) % n, ArrowRight: (i + 1) % n, Home: 0, End: n - 1 }[event.key];
      if (next !== undefined) {
        event.preventDefault();
        open(next);
      }
    };
  }
  return (
    selected = Math.max(
      0,
      tabs.findIndex((tab) => tab.dataset.section === location.hash.split("/")[1]),
    ),
  ) => {
    for (const [i, tab] of tabs.entries()) {
      tab.setAttribute("aria-selected", String(selected === i));
      tab.tabIndex = selected === i ? 0 : -1;
      tab.classList.toggle("gold", selected === i);
      tab.classList.toggle("slate", selected !== i);
    }
    tabs[selected].focus({ preventScroll: true });
    panel.setAttribute("aria-labelledby", tabs[selected].id);
    return tabs[selected].dataset.section!;
  };
}

export function keepPanelFocus(event: KeyboardEvent) {
  if (event.key !== "Tab" || document.getElementById("overlay")!.hidden) return;
  const panel = document.getElementById("panel")!;
  const current = document.activeElement;
  // A native dialog, e.g. the survivor picker, manages its own focus.
  if (!panel.contains(current)) return;
  const fields = Array.from(panel.querySelectorAll<HTMLElement>("button, input, a[href], [tabindex]")).filter(
    (field) => field.tabIndex >= 0 && !field.matches(":disabled") && field.getClientRects().length,
  );
  const first = fields[0],
    last = fields.at(-1);
  if (event.shiftKey ? current === first : current === last) {
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  }
}
