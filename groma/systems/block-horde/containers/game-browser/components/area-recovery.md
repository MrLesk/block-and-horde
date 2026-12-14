---
type: C4 Component
title: Area recovery
status: stable
groma:
  id: area-recovery
  parent: game-browser
  code:
    - scanner: typescript
      file: src/regions/recovery.ts
    - scanner: typescript
      file: src/regions/replacement.ts
  technology: Saved records and transfer checks
  color: blue
  icon: history
description: Hands a missing owner’s work to another player.
---

The room asks which complete records survived. With three backups it needs two replies when the area owner is gone. With one or two it needs them all. This overlap protects what players already saw. The new owner restores the latest verifiable state and any actions still crossing a border.

If only a Web Worker stops, the player can stay in the fight. A teammate can take over that area directly from a backup, keeping the other owners and boundaries in place. Too many lost copies can end the match.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/regions/recovery.ts](../../../../../../src/regions/recovery.ts) | [src/regions/journal.ts](../../../../../../src/regions/journal.ts) | Checks saved records | Backup indices |
| [src/regions/recovery.ts](../../../../../../src/regions/recovery.ts) | [src/regions/session.ts](../../../../../../src/regions/session.ts) | Returns recovered state | Verified copies |
