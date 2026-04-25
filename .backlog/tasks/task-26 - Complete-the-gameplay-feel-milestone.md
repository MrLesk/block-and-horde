---
id: TASK-26
title: Complete the gameplay feel milestone
status: Done
assignee:
  - Codex
created_date: '2026-04-25 19:42'
updated_date: '2026-04-25 20:42'
labels:
  - gameplay
  - milestone
  - coordination
milestone: m-0
dependencies:
  - TASK-25
documentation:
  - AGENTS.md
  - docs/stack.md
  - docs/gameplay.md
  - docs/visual-language.md
  - docs/simulation.md
  - docs/protocol.md
  - DEVELOPMENT.md
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Coordinate the full gameplay-feel pass for Block & Horde after the in-room presentation pass. This parent task tracks the set of playable-room improvements: enemy swarm movement, combat feedback, spawn telegraphs, destruction polish, weapon identity, co-op revive behavior, and audio. Each child task must update canonical docs and validation alongside code, keep gameplay authority in the host simulation, and avoid backwards-compatibility shims or duplicate runtime paths.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Child tasks cover enemy steering and swarm spacing, combat feedback, spawn telegraphs, destruction/debris polish, weapon identity, co-op revive behavior, and audio.
- [x] #2 Child tasks are sequenced so parallel workers do not own overlapping write sets at the same time.
- [x] #3 Each child task records its own implementation plan, tests, docs updates, validation results, and final summary before being marked Done.
- [x] #4 The parent task final summary records the completed gameplay-feel scope and the final validation/browser smoke results for the integrated milestone.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Keep TASK-26 as the coordination record for the gameplay-feel milestone.
2. First worker wave runs only independent write sets:
   - TASK-26.1 owns enemy steering/swarm spacing in simulation and focused simulation docs/tests.
   - TASK-26.2 owns event-driven combat visual feedback in rendering/effects and focused rendering docs/tests.
3. Hold TASK-26.3 spawn telegraphs until enemy steering and combat feedback land, because it touches both wave simulation and render feedback.
4. Hold TASK-26.4 destruction polish and TASK-26.5 weapon identity until the combat feedback contracts are integrated, because both build on render effects and may touch weapon/destruction events.
5. Hold TASK-26.6 revive until enemy movement is integrated, because it changes downed-player failure/recovery semantics and HUD state.
6. Hold TASK-26.7 audio until core event feedback is integrated, so cue mapping can use the final event/effect vocabulary.
7. After each worker finishes, review diffs, run targeted validation, integrate conflicts, update child task notes/criteria, and run browser smoke before starting the next dependent wave.
8. Finish with full `bun run validate`, multi-client smoke, `/game` browser smoke, `git diff --check`, and parent final summary.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Created gameplay-feel child tasks TASK-26.1 through TASK-26.7. Initial compatible worker wave is TASK-26.1 and TASK-26.2 only; downstream tasks intentionally wait because they touch overlapping simulation/rendering/HUD/event contracts.

Spawned first 5.5/xhigh worker wave: Archimedes owns TASK-26.1 (simulation-side enemy steering/swarm spacing) and Fermat owns TASK-26.2 (render-side combat feedback/hit readability). They were given disjoint ownership and instructed not to stage, commit, push, or revert unrelated work.

Spawned Worker E Linnaeus (`019dc645-09dc-7dc1-8af6-0277d070cd0f`) on TASK-26.4 after TASK-26.3 follow-up passed local targeted verification. Remaining TASK-26.5 and TASK-26.6 are held to avoid simulation/render/HUD overlap.

Spawned Worker F Noether (`019dc64c-a64f-7b72-90b7-a04985c94c32`) on TASK-26.5 after local TASK-26.4 targeted tests passed. TASK-26.6 remains blocked on final weapon/HUD contracts.

Spawned Worker G Godel (`019dc657-2a7b-7041-b068-47dbb53c9b0a`) on TASK-26.6 after TASK-26.5 local targeted verification passed. This is the final child task for the milestone.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed the gameplay-feel milestone across all child tasks. The integrated game room now has directional player/enemy presentation, horde steering with obstacle-aware sliding, host-owned spawn telegraphs/contact grace, event/snapshot-driven combat feedback, bounded destruction/debris feedback, weapon-specific aim/readiness affordances, event-driven audio, and cooperative revive behavior.

Canonical docs were updated across gameplay, simulation, protocol, and visual language. Backlog child tasks TASK-26.1 through TASK-26.7 are Done with their own plans, acceptance criteria, Definition of Done, final summaries, and validation notes.

Final integrated validation passed: `bun run validate`; `bun run validate:multi-client` after rerunning by itself; `bun run smoke:worker`; `git diff --check`; targeted revive/weapon/render/HUD/audio/protocol/session tests; and `/game` browser DOM smoke where the run started from the HUD and reached Fighting state. Build emitted the existing Nuxt/Tailwind sourcemap warnings and a large game bundle chunk warning, but no validation failures.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
