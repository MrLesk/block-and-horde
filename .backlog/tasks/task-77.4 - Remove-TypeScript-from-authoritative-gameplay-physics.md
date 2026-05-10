---
id: TASK-77.4
title: Remove TypeScript from authoritative gameplay physics
status: To Do
assignee: []
created_date: '2026-05-10 13:24'
updated_date: '2026-05-10 13:24'
labels:
  - physics
  - cleanup
  - wasm
dependencies:
  - TASK-77.3
documentation:
  - docs/stack.md
  - docs/simulation.md
parent_task_id: TASK-77
priority: high
ordinal: 47000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Remove the current TypeScript-owned gameplay physics path once the Rust/WASM authority owns gameplay-relevant 2D physics. TypeScript may keep rendering helpers and presentation-only local effects, but it must not own collision, body state, knockback, projectile hits, enemy contact, breakable bodies, or other gameplay outcomes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Authoritative gameplay no longer imports or initializes TypeScript Rapier modules.
- [ ] #2 TypeScript physics code that remains is presentation-only and is not used to decide gameplay outcomes.
- [ ] #3 Tests that previously validated gameplay physics now validate the Rust/WASM authority results through the bridge.
- [ ] #4 Dependencies and bootstrap tests reflect the new gameplay physics ownership.
- [ ] #5 Docs and code agree that gameplay-relevant physics lives in Rust/WASM.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
