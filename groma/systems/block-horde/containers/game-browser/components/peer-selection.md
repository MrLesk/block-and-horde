---
type: C4 Component
title: Browser checks
status: stable
groma:
  id: peer-selection
  parent: game-browser
  code:
    - scanner: typescript
      file: src/regions/capacity.ts
    - scanner: typescript
      file: src/regions/lobby.ts
    - scanner: typescript
      file: src/regions/policy.ts
  technology: Timed game steps and network checks
  color: violet
  icon: gauge
description: Finds players with enough spare time and a good link.
---

A visible browser needs a direct connection and two healthy readings. At entry, a round trip may take up to 90 ms and the work sample must take under 16 ms. A slower phone can play without running an area.

The room normally looks for help at 21 players. Three poor readings can start the check as early as eight. The usual return point is 16.
