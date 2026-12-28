import { icon } from "./art.ts";
import { NAME_LIMIT } from "./names.ts";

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

export const button = (act: string, label: string, img = "", color = "slate") =>
  '<button class="button ' +
  color +
  '" data-act="' +
  act +
  '">' +
  (img ? icon(img) : "") +
  label +
  "</button>";
export const link = (act: string, label: string) =>
  '<button class="link" data-act="' + act + '">' + label + "</button>";
export const close = (act: string) =>
  '<button class="square" aria-label="Close" data-act="' + act + '">' + icon("close") + "</button>";
export const nameField = (label = "Name") =>
  '<div class="identity">' + nameInput("player-name", label) + "</div>";

export const guideTabs = [
  { name: "Zombies", slug: "zombies", icon: "skull" },
  { name: "Weapons", slug: "weapons", icon: "target" },
  // Keep the original URL when displaying Buildings.
  { name: "Buildings", slug: "defenses", icon: "hammer" },
];

// Ship the real dialog controls in the HTML. Shared links can display
// them immediately, while scores, illustrations and game code load.
export function menuTemplates() {
  const field = `<div role="tablist" aria-label="Field guide">
    ${guideTabs
      .map(
        (s) => `<button role="tab" id="tab-${s.slug}" data-section="${s.slug}"
      aria-controls="field-page" class="button slate">${icon(s.icon)}${s.name}</button>`,
      )
      .join("")}
    </div>
    <div id="field-page" role="tabpanel">
      <div class="exhibit">
        <div class="scene" aria-hidden="true"><div class="specimen"></div></div>
        <div class="caption" aria-live="polite" aria-atomic="true"></div>
      </div>
      <div class="comparison"><p role="status">Loading entries…</p></div>
    </div>`;
  const panel = (id: string, title: string, content: string) =>
    `<template id="${id}-template"><h2 id="heading">${title}</h2>${content}</template>`;
  return [
    panel(
      "joining",
      "Co-op lobby",
      '<div class="sub">Game code</div><div id="code"></div>' +
        '<div id="joining"><p role="status">Connecting to the host…</p>' +
        "<p>You can choose your survivor and name before joining the fight.</p></div>" +
        '<a class="link" href="/">Back to main menu</a>',
    ),
    panel("field", "Field guide", close("field-close") + '<div id="field">' + field + "</div>"),
    panel(
      "leaderboard",
      "Leaderboard",
      close("scores-close") +
        '<div class="score-rules"><strong>Global top 100</strong><span>Highest wave wins. Team kills break ties.</span></div>' +
        '<div id="scores" tabindex="0" role="region" aria-label="Game rankings"><p role="status">Loading the top 100…</p></div>' +
        '<p class="score-note">From wave 1, games count on defeat or when the last player leaves. Restarts don’t count. We keep the best 1,000 games and their final teams. Only the host’s name is public.</p>',
    ),
    panel(
      "debug",
      "Debug room",
      close("home") +
        nameField() +
        "<p>See who runs each area. Pass hosting between players or disconnect a test host.</p>" +
        button("debug-quick", "Quick test", "play", "gold") +
        "<p>You and two test players on this device.</p>" +
        button("debug-host", "Invite friends", "team") +
        "<p>Share a room code and try it together.</p>" +
        link("coop", "Back to co-op"),
    ),
  ].join("\n");
}
