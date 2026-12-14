---
type: C4 Component
title: Saved steps
status: stable
groma:
  id: backup-log
  parent: game-browser
  code:
    - scanner: typescript
      file: src/regions/journal.ts
  technology: In-memory journal
  color: blue
  icon: backup
description: Keeps a second browser ready to continue the fight.
---

Changes travel in numbered records. A record can cover more than one game step. Up to three backups keep them in memory. With three backups, two must confirm a record before its result is shown. With one or two, one receipt is enough. An area with 12 unconfirmed records waits for its backups. A player alone has the only copy.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/regions/journal.ts](../../../../../../src/regions/journal.ts) | [src/regions/runtime.ts](../../../../../../src/regions/runtime.ts) | Confirms a step | Backup receipts |
