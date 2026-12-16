---
type: C4 System
title: Cloudflare D1
status: stable
groma:
  id: cloudflare-d1
  technology: SQL database
  color: yellow
  icon: database
description: Stores the best 1,000 games and their final teams.
---

Each game has one row. The wave comes first, then team kills. Earlier results win exact ties. The public list includes the host’s name, team size, wave, kills and time. Only the private row contains the other players’ names.
