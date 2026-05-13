---
id: TASK-87
title: Implement the canonical home and unified lobby UI
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-12 20:30'
updated_date: '2026-05-13 06:19'
labels:
  - frontend
  - ux
  - lobby
  - tests
milestone: m-1
dependencies:
  - TASK-85.2
references:
  - docs/design/pixi-2d-pivot/imagegen/imagegen-ui-direction-board.png
  - docs/design/pixi-2d-pivot/mockups/mockup-home.png
  - docs/design/pixi-2d-pivot/mockups/mockup-unified-lobby.png
documentation:
  - docs/design/pixi-2d-pivot/README.md
  - docs/stack.md
  - docs/gameplay.md
modified_files:
  - app/pages/index.vue
  - app/pages/lobby/host.vue
  - 'app/pages/invite/[roomCode].vue'
  - app/components/lobby/LobbyShell.vue
  - app/components/lobby/lobby-fixtures.ts
  - tests/public-lobby.test.ts
  - docs/design/pixi-2d-pivot/evidence/task-87
  - public/assets/game/v1/ui/block-and-horde-logo.png
  - assets/source/game/ATTRIBUTION.md
priority: high
ordinal: 55000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement the current canonical public home and lobby UI direction after mockup approval. The home screen uses the reviewed distressed beige/red Block & Horde logo direction, keeps Quick Play as the primary action, and still exposes Host a Room and Join an Invite. Hosts and guests use the same lobby surface; only the host has the Start Game action. The lobby has no ready/not-ready state. Local players are P1-P16 seats controlled from the same computer/browser, not separate online accounts, and occupied local-player seats can be removed. The lobby must make 1-16 local players and more than 100 online players plausible in the same room through compact local slots and a scalable online roster, without exposing WebRTC, signaling, authority, protocol, or other implementation language to players.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The home route follows the reviewed mockup direction: large distressed Block & Horde logo, short player-facing survival copy, primary Quick Play action, Host a Room action, Join an Invite action, and a compact explainer card.
- [x] #2 Host and guest lobby routes share the same lobby layout and component model; only host-only actions such as Start Game differ from participant actions.
- [x] #3 The lobby visibly supports 1-16 local players as P1-P16 seats controlled from this computer/browser, with compact occupied and empty local slots, input-device hints, and local-player removal controls for occupied seats.
- [x] #4 The lobby visibly supports more than 100 online players as remote players from other computers through grouped or virtualized roster behavior, count/search/filter affordances, and clear separation from local P1-P16 seats.
- [x] #5 Room code, invite, mode, map, difficulty, leave, local-player removal, and host start controls use player-facing language and avoid networking or backend terminology.
- [x] #6 The lobby does not include ready/not-ready state, ready buttons, mark-as-ready actions, or waiting-for-ready copy.
- [x] #7 Responsive browser evidence covers home, host lobby, and guest lobby at desktop and mobile widths, including a populated fixture with 16 local players and at least 100 online players.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update app/pages/index.vue to match the reviewed home direction: large distressed beige/red Block & Horde logo treatment, short player-facing survival copy, primary Quick Play action, Host a Room, Join an Invite, and a compact explainer card.
2. Refactor app/components/lobby/LobbyShell.vue internally while keeping the same prop/event model: fixed compact P1-P16 local same-computer slot panel, occupied local slot control hints and remove buttons, empty local slot hints, separate scalable remote online roster with count/search/grouped visible rows/overflow summary, host-only Start Game, and no ready/not-ready state.
3. Keep app/pages/lobby/host.vue and app/pages/invite/[roomCode].vue structurally thin unless a minimal data/harness hook is required for deterministic evidence.
4. Provide deterministic TASK-87 dense fixture data for tests and browser evidence: 16 local P1-P16 seats with mixed control hints and at least 128 remote online players. Fixture plumbing must be test/dev-only, must not become normal player-facing route behavior, and must not introduce networking/backend copy. If app route plumbing is needed for screenshots, guard it behind an exact dev/test-only fixture condition; otherwise prefer a test/evidence harness that keeps production routes clean.
5. Update tests/public-lobby.test.ts to cover home actions/copy, shared host/guest LobbyShell usage, host-only Start Game visibility, absence of ready/not-ready/mark-as-ready/waiting-for-ready strings, local P1-P16 seats and removal controls, scalable 100+ online roster behavior, and absence of forbidden networking/backend terms from public surfaces.
6. Capture responsive browser evidence for home, host lobby, guest lobby, and dense lobby fixture at desktop and mobile widths, saving screenshots under docs/design/pixi-2d-pivot/evidence/task-87/.
7. Run focused public-lobby tests, lint, typecheck, full tests if feasible, and git diff --check before finalizing TASK-87 through Backlog.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Mockup references are visual guidance only. The home/lobby contract is defined by this task's acceptance criteria, Definition of Done, and docs/design/pixi-2d-pivot/README.md; generated image text must not override written requirements.

Supervisor approved McClintock's TASK-87 plan with one fixture constraint: dense fixture data may be used for tests and screenshot evidence only, not as normal player-facing route behavior. If route plumbing is required for screenshots, it must be guarded by an exact dev/test-only fixture condition and must not introduce networking/backend copy. Implementation is now authorized for TASK-87.

Checkpoint after approved TASK-87 implementation pass: changed `app/pages/index.vue`, `app/pages/lobby/host.vue`, `app/pages/invite/[roomCode].vue`, `app/components/lobby/LobbyShell.vue`, added `app/components/lobby/lobby-fixtures.ts`, and updated `tests/public-lobby.test.ts`. Dense fixture data is guarded by `import.meta.dev` plus exact `fixture=dense-lobby` query and is used only for tests/evidence plumbing, not normal route behavior. Validation at this checkpoint: `bunx vitest run tests/public-lobby.test.ts` passed (10 tests); `bun run lint` passed after removing unused lobby variables; scoped `git diff --check` for TASK-87-owned files passed. Source inspection for desktop/mobile layout found no TASK-87 source-level blocker: home and lobby use responsive single-column mobile grids, desktop split grids, truncation/min-width controls for dense labels, fixed local-seat dimensions, and overflow-contained remote roster. Pending: global `bun run typecheck` and browser screenshot evidence are intentionally not complete because the concurrent TASK-85.3 renderer transition currently leaves Three dependencies/runtime renderer state unstable; do not mark TASK-87 Done until typecheck and persistent screenshots can be completed after TASK-85.3 stabilizes.

Closeout validation completed: `bunx vitest run tests/public-lobby.test.ts` passed (10 tests), `bun run lint` passed, `bun run typecheck` passed, `bun run test` passed (12 Rust game-core tests, 112 Vitest tests), and `git diff --check` passed. Reviewed TASK-87 screenshot evidence for home, host lobby, guest lobby, and dense lobby fixture at desktop/mobile widths. TASK-87 public-surface scan found forbidden networking/backend and ready-state terms only in tests that assert their absence. Dense lobby fixture remains guarded by `import.meta.dev` plus exact `fixture=dense-lobby` query.

Post-closeout correction: the home route was using CSS text to approximate the reviewed logo. Replaced it with a real transparent `public/assets/game/v1/ui/block-and-horde-logo.png` asset extracted from the reviewed home mockup direction, updated the home route to render that asset, tightened mobile home layout constraints, and updated the focused public UI test to assert the selected logo asset. Validation passed: `bunx vitest run tests/public-lobby.test.ts`, `bun run lint`, `bun run typecheck`, `git diff --check`; browser screenshots were reviewed at desktop width and real 390px DevTools-emulated mobile width.

Logo correction attribution added for `public/assets/game/v1/ui/block-and-horde-logo.png` because the committed UI image is derived from the reviewed imagegen mockup output and now ships as a runtime public asset. Full validation also passed: `bun run test` (12 Rust tests and 114 Vitest tests).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented and verified the canonical public home and unified lobby UI for TASK-87. The home route now presents the distressed Block & Horde direction with Quick Play, Host a Room, Join an Invite, short survival copy, and compact room explainer. Host and guest lobby routes share `LobbyShell`; host-only Start Game remains gated to the host surface. The lobby supports P1-P16 local same-computer seats with input hints and removal controls, separates online players into a searchable/filterable grouped roster for 100+ players, and avoids ready-state and implementation/networking terminology on player-facing surfaces. Dense fixture data is dev/test/evidence-only via the exact `fixture=dense-lobby` guard.

Validation: `bunx vitest run tests/public-lobby.test.ts` passed, `bun run lint` passed, `bun run typecheck` passed, `bun run test` passed, and `git diff --check` passed. Screenshot evidence was reviewed under `docs/design/pixi-2d-pivot/evidence/task-87/` for home, host lobby, guest lobby, and dense lobby desktop/mobile states.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Whitespace/diff check passes or limitation documented
- [x] #6 Task final summary captures changes and verification
- [x] #7 Browser screenshot evidence is captured for home, host lobby, guest lobby, and dense lobby fixture at relevant viewport sizes.
- [x] #8 Focused UI tests cover home actions, shared host/guest lobby structure, host-only start visibility, absence of ready/not-ready UI, local-player removal controls, 16 local P1-P16 seats, and 100+ online roster rendering/grouping.
<!-- DOD:END -->
