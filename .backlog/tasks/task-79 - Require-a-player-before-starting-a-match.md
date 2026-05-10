---
id: TASK-79
title: Require a player before starting a match
status: Done
assignee:
  - codex
created_date: '2026-05-10 14:15'
updated_date: '2026-05-10 14:17'
labels:
  - multiplayer
  - lobby
dependencies: []
documentation:
  - docs/gameplay.md
  - docs/protocol.md
priority: medium
ordinal: 49000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Prevent hosts from starting an online match until the room has at least one active local or online player. Keep player-facing lobby behavior and canonical multiplayer docs aligned with that rule.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Host lobby start is unavailable while the roster has zero players.
- [x] #2 A direct host start request with zero active players keeps the room in the lobby and does not lock signaling.
- [x] #3 Multiplayer match-start protocol validation requires at least one active player id and still rejects duplicate ids.
- [x] #4 Canonical gameplay and protocol docs state that starting a match requires at least one active player.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update host room start eligibility so `canStart` is false when the host roster is empty, and guard `HostRoomClient.startMatch()` after active player ids are computed.
2. Tighten multiplayer `match.start` active-player validation to reject empty arrays while preserving unique-id validation.
3. Update room/protocol tests that currently expect zero-player starts, and add assertions for the disabled empty-roster state.
4. Update `docs/gameplay.md` and `docs/protocol.md` to state that at least one active local or online player is required before `Start Game` can begin a match.
5. Run lint, typecheck, and unit tests before committing TASK-79 with the code/docs changes.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the non-empty active-player rule at the host room state/start boundary and at DataChannel `match.start` validation. Updated the host lobby copy and canonical gameplay/protocol docs to match the player-facing rule. Validation passed: `bun run lint`, `bun run typecheck`, `bun run test`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Host room snapshots only expose `canStart` when there is at least one connected player in the roster, and direct `startMatch()` calls return without locking an empty room.
- Multiplayer `match.start` validation now rejects empty `activePlayerIds` while preserving unique-id validation.
- Lobby copy and canonical gameplay/protocol docs now state that the host needs at least one active local or online player before starting.

Validation:
- `bun run lint`
- `bun run typecheck`
- `bun run test`
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
