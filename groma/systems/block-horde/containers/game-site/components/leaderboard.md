---
type: C4 Component
title: Leaderboard
status: stable
groma:
  id: leaderboard
  parent: game-site
  code:
    - scanner: typescript
      file: worker/leaderboard.ts
  technology: Cloudflare Workers
  color: yellow
  icon: chart
description: Checks finished games and publishes the top 100.
---

A solo browser gets a signed start time. A co-op host uses the room’s start time. The site checks that the wave, kills and duration fit the game rules. Every run has one identifier so a repeated message cannot add a second score. These checks cannot prove a browser played fairly.

From wave 1, a run counts on defeat or when the last player leaves. A host change keeps the game going. A solo tab can send a short message as it closes. The site waits 15 seconds for a reload to cancel that save. Restarting discards the run.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [Leaderboard](leaderboard.md "leaderboard") | [Cloudflare D1](../../../../../externals/cloudflare-d1.md "cloudflare-d1") | Ranks games and keeps the best 1,000 | SQL transaction |
