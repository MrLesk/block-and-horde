# Block & Horde Multiplayer Protocol

This document defines the canonical multiplayer protocol for Block & Horde. It
coordinates Cloudflare signaling, WebRTC peer setup, host-authored gameplay
state, guest input, lobby readiness, match lifecycle, and disconnect outcomes.
Gameplay rules remain authoritative in [docs/gameplay.md](gameplay.md), and
stack boundaries remain authoritative in [docs/stack.md](stack.md).

## Authority Boundary

The host browser owns all gameplay-relevant state. The host runs the fixed-step
simulation, applies player inputs, owns physics, enemy AI, waves, pickups,
damage, scoring, match lifecycle, and emits snapshots and gameplay events.

Guests send input for their own player and render host state. A guest never sends
authoritative position, health, score, pickup, enemy, projectile, wave, or match
state.

Cloudflare Workers and Durable Objects never own gameplay simulation state. They
host the website, coordinate room WebSocket signaling, relay WebRTC setup
messages, and track short-lived room membership. They do not run simulation
ticks, resolve physics, spawn enemies, apply damage, score points, pause
gameplay, or decide match results.

LAN and online rooms use the same protocol. LAN play is not a separate transport
or room mode; it is the same WebRTC flow using local ICE candidates when the
network allows them.

## Protocol Version

Protocol version `1` is required.

Every signaling and DataChannel message includes `protocolVersion: 1`.
Implementations reject any other version before applying side effects. Accepted
messages use the version 1 envelope and schemas defined in this document.

## Identifiers

| Identifier | Owner | Format | Meaning |
| --- | --- | --- | --- |
| `roomId` | Signaling Durable Object | Case-sensitive URL-safe random string, at least 16 characters | Public invite identifier for one room while the host remains connected. |
| `browserSessionId` | Browser client | UUID string generated with `crypto.randomUUID()` and stored for the browser storage partition | Identifies one browser session for duplicate-seat checks. It is not authentication. |
| `peerId` | Signaling Durable Object | UUID string generated when a signaling socket is accepted | Identifies one active signaling peer inside a room. |
| `seat` | Host/signaling room membership | `player1` or `player2` | Active gameplay slot. The host is always `player1`. A remote guest may occupy `player2`. |
| `matchId` | Host browser | UUID string generated when a match starts | Identifies one run inside a room. Restarting creates a new `matchId` in the same `roomId`. |
| `messageId` | Sender | UUID string generated for each protocol message | Used for validation, diagnostics, and idempotent handling of reliable events. |

The host browser may also own same-browser local player 2 in an online invite
room. Local player 2 does not create a signaling peer, WebRTC connection, or
DataChannel session. The host includes local player 2 in host-authored room state
and snapshots.

## Peer Roles

`host`
: Browser that created the room, owns `player1`, owns the authoritative
simulation, creates WebRTC offers and DataChannels, and is the only peer that can
start, pause, resume, restart, or end the shared match.

`guest`
: Browser that joined through an invite link, owns `player2`, sends guest input,
sets guest readiness, may request pause, and renders host snapshots and events.

`signaling`
: Cloudflare Worker and room Durable Object acting as the WebSocket signaling
system. It accepts or rejects room membership and relays WebRTC setup messages.
It is not a gameplay peer.

Spectators are not supported.

## Message Envelope

All protocol messages are JSON objects with this envelope:

```json
{
  "protocolVersion": 1,
  "type": "namespace.message-name",
  "messageId": "uuid",
  "roomId": "room id or null before room assignment",
  "sender": {
    "role": "host | guest | signaling",
    "peerId": "peer id or null before peer assignment",
    "seat": "player1 | player2 | null"
  },
  "body": {}
}
```

Rules:

- `type` is a lowercase dot-separated message name listed in this document.
- `roomId` is `null` only for messages that happen before room assignment, such
  as room creation requests and validation errors before a room is known.
- `sender.peerId` is `null` only before the signaling system assigns a peer.
- `body` is required and must match the exact schema for the message `type`.
- Unknown message types, missing fields, unknown top-level fields, invalid enum
  values, and invalid `body` fields are rejected.
- Wall-clock timestamps are diagnostic only and are not part of the canonical
  ordering model. Gameplay ordering uses host simulation ticks and sequence
  numbers.

## Validation Expectations

Signaling validates:

- `protocolVersion`, envelope shape, and exact message type.
- Room existence and room phase.
- Peer membership, role, and seat for the `roomId`.
- SDP message direction: host sends offers, guest sends answers.
- ICE candidate direction: only accepted room peers relay candidates.
- Duplicate active seats by `browserSessionId` and `seat`.

Invalid signaling messages do not mutate room state. If a socket is connected
well enough to receive an error, signaling sends `signaling.error`; otherwise it
closes the socket.

DataChannel validation is owned by the receiving browser. The host rejects any
guest message that tries to affect another seat or includes authoritative
gameplay state. Guests reject DataChannel messages not sent by the host. Invalid
DataChannel messages do not mutate simulation state. A peer that sends invalid
messages is disconnected from the room session.

The standalone local `/game` route can run same-screen local play with
`player1` through `player16` from the same browser. That local-only capacity
does not add extra signaling seats, guest peers, WebRTC connections, or
DataChannel roles. Online invite rooms remain host `player1` plus optional
remote `player2`.

## Signaling Transport

Signaling runs over WebSocket connections to the Cloudflare Worker. Each active
room is coordinated by one Durable Object. The Durable Object may keep only
short-lived signaling state:

- `roomId`
- host signaling socket
- accepted guest signaling socket
- active `browserSessionId`, `peerId`, role, and seat mappings
- whether `player2` is occupied by same-browser local co-op
- room phase: `lobby`, `locked`, or `closing`
- WebRTC SDP and ICE relay state needed for the current handshake

The Durable Object does not store snapshots, input commands, gameplay events,
health, positions, waves, scores, random seeds, or match results.

### Signaling Messages

| Type | Sender | Receiver | Purpose |
| --- | --- | --- | --- |
| `signaling.create-room` | Host | Signaling | Request a new room and assign the sender to `player1`. |
| `signaling.room-created` | Signaling | Host | Confirm room creation and return room and host peer identifiers. |
| `signaling.join-room` | Guest | Signaling | Request `player2` in an existing room. |
| `signaling.join-accepted` | Signaling | Guest | Confirm guest membership and return guest peer identifiers. |
| `signaling.peer-joined` | Signaling | Host | Notify the host that a guest joined and can receive an offer. |
| `signaling.join-rejected` | Signaling | Guest | Reject a join attempt with a canonical reason. |
| `signaling.local-seat-state` | Host | Signaling | Mark same-browser local player 2 as occupying or releasing `player2` in the lobby. |
| `signaling.room-locked` | Host | Signaling | Mark the invite closed because the host is starting the match. |
| `signaling.room-opened` | Host | Signaling | Return a completed room to the lobby so the invite can accept eligible joins again. |
| `signaling.sdp-offer` | Host | Signaling, then guest | Relay the host-created WebRTC SDP offer. |
| `signaling.sdp-answer` | Guest | Signaling, then host | Relay the guest-created WebRTC SDP answer. |
| `signaling.ice-candidate` | Host or guest | Signaling, then target peer | Relay WebRTC ICE candidates. |
| `signaling.leave-room` | Host or guest | Signaling | Gracefully leave the room signaling session. |
| `signaling.peer-left` | Signaling | Host | Notify the host that the guest left or disconnected. |
| `signaling.host-left` | Signaling | Guest | Notify guests that the host left and the room is ended. |
| `signaling.error` | Signaling | Host or guest | Report a protocol or validation error before closing or rejecting. |

### Room Creation

`signaling.create-room` body:

```json
{
  "browserSessionId": "uuid"
}
```

`signaling.room-created` body:

```json
{
  "roomId": "room id",
  "hostPeerId": "peer id",
  "seat": "player1",
  "iceServers": []
}
```

The host becomes `player1`, the room starts in the lobby, and the invite is valid
only while the host remains connected and the room phase is `lobby`.

`iceServers` is the canonical direct WebRTC configuration. It is an empty array,
so browsers gather direct ICE candidates without a relay service.

### Join

`signaling.join-room` body:

```json
{
  "roomId": "room id",
  "browserSessionId": "uuid"
}
```

`signaling.join-accepted` body:

```json
{
  "roomId": "room id",
  "hostPeerId": "peer id",
  "guestPeerId": "peer id",
  "seat": "player2",
  "roomPhase": "lobby",
  "iceServers": []
}
```

`signaling.peer-joined` body:

```json
{
  "guestPeerId": "peer id",
  "browserSessionId": "uuid",
  "seat": "player2"
}
```

A guest can join only while the room exists, the host is connected, the room
phase is `lobby`, and `player2` is open for a remote guest.

### Join Rejections

`signaling.join-rejected` body:

```json
{
  "reason": "room-not-found | room-full | match-started | duplicate-join | host-left"
}
```

Rejection rules:

- `room-not-found`: no active room exists for `roomId`.
- `room-full`: `player2` is already occupied, including same-browser local
  player 2 in the host browser.
- `match-started`: the room phase is `locked`.
- `duplicate-join`: the requested `browserSessionId` or seat already has an
  active signaling connection. The existing connection remains authoritative.
- `host-left`: the Durable Object is closing because the host left.

Rejected joins never become spectators.

### Same-Browser Local Player 2

When the host enables or disables same-browser local player 2 in the lobby, it
sends `signaling.local-seat-state`:

```json
{
  "seat": "player2",
  "occupied": true
}
```

The Durable Object records only whether `player2` is occupied by local co-op so
it can reject remote joins with `room-full`. This message creates no `guest`
peer, no WebRTC connection, and no DataChannel session. It is valid only while
the room phase is `lobby`.

### Room Lock

Before the host starts a match, and before it sends `match.start` to any guest
over the DataChannel, it sends `signaling.room-locked`:

```json
{
  "matchId": "uuid"
}
```

The Durable Object records only that the room is locked to new joins. It does not
inspect or store match state. Late join attempts receive
`signaling.join-rejected` with `match-started`.

### Return To Lobby

When a completed run returns to the lobby, the host sends
`signaling.room-opened`:

```json
{
  "previousMatchId": "uuid"
}
```

The Durable Object records only that the room phase is `lobby` again. It does
not store the run result. If same-browser local player 2 remains enabled in the
lobby, the host sends `signaling.local-seat-state` after reopening the room.

### SDP And ICE Relay

`signaling.sdp-offer` body:

```json
{
  "toPeerId": "guest peer id",
  "description": {
    "type": "offer",
    "sdp": "..."
  }
}
```

`signaling.sdp-answer` body:

```json
{
  "toPeerId": "host peer id",
  "description": {
    "type": "answer",
    "sdp": "..."
  }
}
```

`signaling.ice-candidate` body:

```json
{
  "toPeerId": "target peer id",
  "candidate": {
    "candidate": "...",
    "sdpMid": "0",
    "sdpMLineIndex": 0,
    "usernameFragment": "..."
  }
}
```

`candidate` is `null` only to relay WebRTC end-of-candidates. SDP offers always
come from the host and SDP answers always come from the guest.

### Disconnects And Host-Left Outcome

`signaling.leave-room` body:

```json
{
  "reason": "left | closed-page | room-closed"
}
```

If a guest leaves in the lobby, signaling sends the host `signaling.peer-left`
and opens `player2` again. If a guest leaves after the room is locked, the host
continues the match according to the gameplay rules; running-match rejoin is not
supported.

`signaling.peer-left` body:

```json
{
  "peerId": "guest peer id",
  "seat": "player2",
  "reason": "left | disconnected"
}
```

If the host leaves, closes the room, disconnects, or loses the page, the Durable
Object sends connected guests `signaling.host-left` and closes the room.

`signaling.host-left` body:

```json
{
  "reason": "host-left | room-closed"
}
```

Guests that receive `signaling.host-left` return to the room-ended state.

`signaling.error` body:

```json
{
  "reason": "invalid-message | unsupported-version | unknown-message-type | invalid-room | invalid-peer | wrong-room-phase"
}
```

`signaling.error` is not a gameplay outcome. It reports protocol validation
failure for implementers and diagnostics.

## WebRTC DataChannels

The host creates the WebRTC offer and the required DataChannels. The guest
accepts the channels from the host. A peer session is valid only when both
channels are established.

| Label | Reliability | Direction | Message types |
| --- | --- | --- | --- |
| `bh-control-v1` | Ordered, reliable | Host to guest and guest to host | Lobby readiness, match start, pause, reliable gameplay events, room health pings, disconnect intent, match end. |
| `bh-state-v1` | Unordered, unreliable, `maxRetransmits: 0` | Host to guest and guest to host | Guest input samples and host snapshots. |

Valid WebRTC gameplay sessions use exactly these two DataChannel labels. If
either channel cannot be established, the peer session fails and the room flow
reports a connection failure.

### DataChannel Messages

| Type | Sender | Channel | Purpose |
| --- | --- | --- | --- |
| `lobby.ready` | Guest | `bh-control-v1` | Set guest ready state in the lobby. |
| `lobby.state` | Host | `bh-control-v1` | Publish occupied seats and guest readiness. |
| `match.start` | Host | `bh-control-v1` | Start the match for connected peers. |
| `guest.input` | Guest | `bh-state-v1` | Send complete input state for `player2`. |
| `host.snapshot` | Host | `bh-state-v1` | Send authoritative simulation state. |
| `host.event` | Host | `bh-control-v1` | Send reliable gameplay events used for presentation and UI. |
| `match.pause-request` | Guest | `bh-control-v1` | Ask the host to pause or resume. |
| `match.pause-state` | Host | `bh-control-v1` | Publish authoritative pause state. |
| `session.leave` | Host or guest | `bh-control-v1` | Gracefully announce that the peer is leaving before channel close. |
| `session.ping` | Host | `bh-control-v1` | Measure peer responsiveness for room health diagnostics. |
| `session.pong` | Guest | `bh-control-v1` | Reply to the host's room health ping. |
| `match.end` | Host | `bh-control-v1` | Publish the final run result. |

No DataChannel reconnect message is defined. Running-match rejoin is not
supported by the gameplay contract. A browser that tries to return to a running
match uses signaling join and is rejected with `match-started`, or with
`room-not-found` or `host-left` if the room ended.

### Lobby Readiness

`lobby.ready` body:

```json
{
  "seat": "player2",
  "ready": true
}
```

Only a guest sends `lobby.ready`, and only for `player2`. The host's readiness is
implicit. Same-browser local player 2 is ready as soon as the host enables that
local slot and does not send a DataChannel message.

`lobby.state` body:

```json
{
  "seats": [
    {
      "seat": "player1",
      "role": "host",
      "ready": true,
      "connected": true
    },
    {
      "seat": "player2",
      "role": "guest",
      "ready": true,
      "connected": true
    }
  ]
}
```

The host sends `lobby.state` after a guest connects, after readiness changes,
and before match start.

### Match Start

`match.start` body:

```json
{
  "matchId": "uuid",
  "startTick": 0,
  "simulationTickRate": 60,
  "snapshotRate": 20,
  "activeSeats": ["player1", "player2"]
}
```

Only the host sends `match.start`. The host can start solo at any time, can
start with a guest when the guest is ready, and can start immediately with
same-browser local player 2 because the host browser controls both local seats.

### Guest Input

`guest.input` body:

```json
{
  "matchId": "uuid",
  "inputSeq": 1,
  "clientTick": 12,
  "seat": "player2",
  "move": {
    "x": 0,
    "y": -1
  },
  "aim": {
    "x": 0.85,
    "y": -0.53
  },
  "fire": true,
  "switchWeapon": "next | previous | pistol | shotgun | grenade | none"
}
```

The guest sends complete input state at the simulation tick rate. Because
`guest.input` is unreliable and self-contained, lost input messages are skipped
instead of retransmitted. The host applies the newest valid input available for
`player2` when stepping the authoritative simulation.

The host rejects guest input for any seat other than `player2` and rejects input
that tries to include position, velocity, health, ammo, score, pickup, enemy, or
match lifecycle state.

### Host Snapshots

The host simulation runs at 60 ticks per second. The host sends
`host.snapshot` at 20 snapshots per second, every third simulation tick while
the match is running. The host also sends lifecycle snapshots immediately after
`match.start`, after pause/resume, and with `match.end`; those lifecycle
snapshots update last-snapshot size diagnostics but are outside the rolling
20-per-second cadence budget.

`host.snapshot` body:

```json
{
  "matchId": "uuid",
  "snapshotSeq": 1,
  "hostTick": 3,
  "lastAppliedInputSeq": {
    "player2": 1
  },
  "phase": "playing | paused | ended",
  "wave": 1,
  "score": 0,
  "survivalTimeMs": 50,
  "weaponDefinitions": {
    "pistol": {
      "cooldownTicks": 18,
      "aimCueDistance": 2.2,
      "spreadAngles": [0],
      "fuseTicks": null,
      "blastRadius": null
    },
    "shotgun": {
      "cooldownTicks": 42,
      "aimCueDistance": 1.45,
      "spreadAngles": [-0.2617993878, -0.1308996939, 0, 0.1308996939, 0.2617993878],
      "fuseTicks": null,
      "blastRadius": null
    },
    "grenade": {
      "cooldownTicks": 60,
      "aimCueDistance": 3.2,
      "spreadAngles": [0],
      "fuseTicks": 90,
      "blastRadius": 3
    }
  },
  "entities": {
    "players": [],
    "enemies": [],
    "projectiles": [],
    "pickups": [],
    "arenaObjects": []
  }
}
```

Snapshots are authoritative. Guests render the newest valid snapshot and may
interpolate between snapshots for smoothness. Older snapshots are dropped when a
newer `snapshotSeq` for the same `matchId` has already been accepted. Guests may
predict their own movement locally, but host snapshots are the source of truth
for reconciliation.

Entity shapes inside `entities` are the serializable simulation snapshot
contracts. They are data only and are not Three.js scene objects. Enemy entities
include host-owned `kind`, `status`, `spawnStartedTick`, `spawnActivationTick`,
movement speed, contact fields, and target player id. Canonical enemy kinds are
`zombie`, `brute`, and `runner`, and guests render those kinds from the same
authoritative snapshot stream as the host.

Player entities include host-owned revive state. Alive players have
`revive: null`. Downed players expose `revive.reviverPlayerId`,
`revive.progressTicks`, `revive.requiredTicks`, `revive.radius`,
`revive.combatBlockRadius`, and `revive.blockedByEnemyId` so HUD and rendering
can show revive progress and blocked status without owning revive timing.

`weaponDefinitions` are host-authored weapon affordance values for the current
match. HUD and rendering use them with player weapon state to show selected
weapon readiness, shotgun spread cues, and grenade arc/blast cues without
duplicating gameplay constants. Projectile entities include `ageTicks`,
`lifetimeTicks`, and `blastRadius`; grenade fuse and in-flight blast-radius
presentation is derived from those fields. Grenade projectile collisions are
reported only through subsequent authoritative projectile snapshots: they bounce
with damped velocity and do not emit explosion events until the fuse expires.

### Host Gameplay Events

`host.event` body:

```json
{
  "matchId": "uuid",
  "eventSeq": 1,
  "hostTick": 42,
  "kind": "weapon-fired | explosion | pickup-collected | player-downed | player-revived | enemy-defeated | breakable-destroyed | wave-started | wave-cleared",
  "data": {}
}
```

Host events are reliable and ordered. They are used for presentation, audio,
short-lived UI, and other effects that should not depend on unreliable snapshot
delivery. Host events do not make guests authoritative; the next host snapshot
remains the state source of truth.

The `player-revived` event data includes the revived `playerId`, the
`reviverPlayerId`, and the revive completion position.

Guests ignore duplicate `eventSeq` values for the same `matchId`.

Renderers may derive visual-only feedback from the combination of host events
and authoritative snapshots. Weapon-fired, explosion, pickup-collected,
player-downed, player-revived, enemy-defeated, and breakable-destroyed events can create
transient flashes, pulses, and bounded camera feedback. Projectile impacts and
non-lethal damage feedback can be inferred from host snapshot deltas, such as a
projectile disappearing or an entity health value decreasing. These derived
effects are presentation only: they are not sent back to the host, do not mutate
snapshots, and do not affect input, physics, damage, score, pickups, waves, or
match lifecycle.

Spawn warning and emergence presentation is derived from enemy status and spawn
timing fields in `host.snapshot`. It is not a separate gameplay event and does
not give guests authority over wave timing, enemy activation, or contact damage.

Audio runtimes consume the same host events and local snapshot deltas for short
asset-backed presentation cues. Browser autoplay state only controls whether a
cue is heard; it does not change protocol delivery or host authority.

### Pause

`match.pause-request` body:

```json
{
  "matchId": "uuid",
  "paused": true
}
```

A guest may request pause or resume. The request does not change shared state
until the host sends `match.pause-state`.

`match.pause-state` body:

```json
{
  "matchId": "uuid",
  "paused": true,
  "hostTick": 120,
  "reason": "host-toggle | guest-request"
}
```

Only the host sends `match.pause-state`. While paused, gameplay simulation ticks
do not advance.

### DataChannel Disconnect

`session.leave` body:

```json
{
  "matchId": null,
  "reason": "left | closed-page | room-closed"
}
```

A peer sends `session.leave` when it can gracefully announce the disconnect
before closing the DataChannels. A missing `session.leave` does not keep the room
alive. WebSocket and DataChannel close events still drive the disconnect
outcomes in the gameplay rules.

During a match, `matchId` is the active match UUID. In the lobby, `matchId` is
`null`.

If the host leaves, the room ends for guests. If the guest leaves during a
match, the host removes `player2` from active play and continues if the host is
still alive.

### Room Health Diagnostics

The host session tracks room health without making the guest authoritative. The
diagnostics include DataChannel connection state, recent inbound and outbound
message cadence, recent byte volume, outbound snapshot cadence, last encoded
snapshot size, and peer responsiveness.

While a match is running, the host sends `session.ping` once per second:

```json
{
  "matchId": "uuid",
  "pingSeq": 1,
  "hostTick": 180
}
```

The guest replies on the control channel with `session.pong`:

```json
{
  "matchId": "uuid",
  "pingSeq": 1
}
```

The host measures the round trip for the matching `pingSeq`. These messages are
diagnostic only. They do not carry input, position, health, score, enemy,
pickup, wave, pause, or match-result authority.

### Match End

`match.end` body:

```json
{
  "matchId": "uuid",
  "hostTick": 3600,
  "result": {
    "score": 1200,
    "waveReached": 4,
    "survivalTimeMs": 60000,
    "enemiesDefeated": 85
  }
}
```

Only the host sends `match.end`. The match ends when every active player is
down and no revive can complete. Restarting returns the same room to the lobby
with a new `matchId`; it does not reuse the previous run's snapshots, events, or
input sequence numbers. When the host returns the room to the lobby, it sends
`signaling.room-opened` and then publishes a fresh `lobby.state` to any connected
guest.

## Ordering And Idempotency

- Signaling messages are ordered by the WebSocket connection. The Durable Object
  validates membership and room phase before each side effect.
- `bh-control-v1` is ordered and reliable. Reliable lifecycle messages must be
  processed in channel order.
- `bh-state-v1` is unordered and unreliable. `guest.input` and `host.snapshot`
  are self-contained and ordered by `inputSeq` or `snapshotSeq`, not arrival
  time.
- Sequence numbers are scoped to `matchId` and message family.
- Duplicate reliable messages with the same `messageId` or event sequence are
  ignored after the first valid application.
- Messages for an older `matchId` are rejected once the host starts or restarts
  a different match in the same room.

## Unresolved Protocol Questions

None. The gameplay document has no unresolved product questions that block this
protocol contract.
