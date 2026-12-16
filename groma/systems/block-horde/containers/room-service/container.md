---
type: C4 Container
title: Room service
status: stable
groma:
  id: room-service
  parent: block-horde
  technology: Cloudflare Durable Objects
  color: violet
  icon: cloud
description: Introduces players and manages changes of room owner.
---

Each room code selects a Cloudflare Durable Object, a small program with its own storage. It helps the players connect, remembers who can return and picks the next room owner when necessary. It keeps the same game identifier through a host change so the team can record one score. Combat, the map and backups stay with the players.
