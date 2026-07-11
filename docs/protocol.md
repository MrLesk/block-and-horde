# Block & Horde Protocol

This document defines the public room, signaling, and gameplay transport
contracts. The host browser is authoritative. Cloudflare coordinates direct
connections but never receives gameplay traffic.

## Naming And Validation

Wire fields use `camelCase`. Rust fields use `snake_case` with explicit serde
renames. Every JSON schema denies unknown fields.

Public unsigned 64-bit values such as seeds, stable IDs, ticks, sequences, and
scores serialize as canonical decimal strings in human-readable formats such
as JSON. A canonical value is `0` or a nonzero decimal value without a leading
zero. JSON numbers are invalid for these fields. Binary gameplay serialization
carries native unsigned 64-bit integers.

Before any mutation, receivers reject:

- an unsupported protocol version or message type
- a missing or unknown field
- an invalid enum value, identifier, number, or vector
- a payload larger than its declared limit
- a stale input sequence
- a sender that is not authorized for the claimed room, peer, or player

There is no compatibility decoding, alternate envelope, or permissive fallback.

## Identifiers

- `roomId` is a cryptographically random public invite identifier. It maps to
  exactly one room Durable Object.
- `browserSessionId` identifies one browser storage partition for duplicate
  detection and host recovery. It is not an account or authentication token.
- `peerId` identifies one accepted signaling socket.
- `playerId` identifies one fighter in inputs and gameplay state.
- `matchId` identifies one run within a room.
- `messageId` identifies one JSON control or signaling envelope.
- Simulation entity IDs are stable host-issued values independent of Bevy
  entity IDs.

## JSON Envelope

Signaling and reliable control messages use this exact top-level shape:

```json
{
  "protocolVersion": 1,
  "type": "namespace.message",
  "messageId": "uuid",
  "roomId": "room-id-or-null",
  "sender": {
    "role": "host | guest | signaling",
    "peerId": "peer-id-or-null",
    "playerId": "player-id-or-null"
  },
  "body": {}
}
```

An encoded signaling envelope may not exceed 64 KiB. A socket accepts at most
32 signaling messages in a 10-second window and retains its newest 32 message
IDs for replay rejection. Rate and replay state live in the serialized
hibernation attachment; exceeding either boundary is rejected before relay or
room persistence.

The browser applies the same exact-envelope and 64 KiB checks before accepting
a signaling or reliable control message. It retains the newest 32 message IDs
per connection. Reliable control sequences are canonical decimal strings and
must increase for their authenticated sender. Unknown, replayed, stale,
wrong-room, wrong-target, and wrong-sender messages cannot reach room or game
callbacks.

## Signaling Endpoint

`/api/signaling` is the only Worker route. It upgrades to WebSocket and routes
the socket to the Durable Object named by `roomId`. Room creation generates the
cryptographically random ID before selecting the object.

A connection without a `roomId` query is routed to a fresh room and must first
send `room.create`. A connection with one exact, valid `roomId` query must first
send `room.join` or `room.resume`. Until admission succeeds the socket has no
peer or player identity.

Signaling messages cover:

- room creation, join, host resume, intentional leave, room lock, and return to
  lobby
- room created, join accepted/rejected, peer joined/left, host promoted, host
  changed, host lost, and room ended
- SDP offer, SDP answer, connection-ready confirmation, and ICE candidate relay
  to one intended peer
- protocol error

Client message types are `room.create`, `room.join`, `room.resume`,
`room.leave`, `room.lock`, `room.returnToLobby`, `signal.offer`,
`signal.answer`, `signal.ready`, and `signal.candidate`. Offers travel only from
host to guest; answers travel only from guest to host; `signal.ready` travels
only from the host after it applies that answer; candidates travel only between
a guest and the host. Guest-to-guest relay and an unauthorized target are
invalid.

Join rejection reasons are structural room outcomes such as room not found,
room already running, duplicate browser session, or host recovery in progress.
Unsupported direct networking is not a signaling rejection.

## Durable Object State

One SQLite Durable Object owns structural coordination for one room. It uses
WebSocket hibernation and serialized socket attachments.

Persistent state is limited to:

- room ID and phase
- host peer identity and browser session ID
- accepted guest peer identities, browser session IDs, and player IDs
- next player number
- room expiry

SDP and ICE payloads are relayed but never persisted. Inputs, snapshots,
gameplay events, positions, health, Momentum, waves, scores, match results, and
DataChannel health pings are never stored by Cloudflare.

Open or idle signaling sockets keep a lobby room alive. A lobby host's
accidental disconnect starts one 60-second alarm. The same
`browserSessionId` can resume the host role before it fires. When it fires, the
room is deleted. Intentional lobby host leave promotes the first accepted guest.
Running host loss ends the room for all guests. Empty metadata is deleted
immediately. A live room is never migrated between Durable Objects.

## Direct Connection

The host creates one `RTCPeerConnection` per guest. Guests connect only to the
host. LAN and internet rooms use the same WebRTC path and the same room
protocol.

The complete ICE server response is:

```json
[
  { "urls": "stun:stun.cloudflare.com:3478" }
]
```

No TURN server or gameplay relay exists.

The host creates exactly two DataChannels for each guest:

| Label | Required configuration | Content |
| --- | --- | --- |
| `bh-control-v1` | `ordered: true` with reliable delivery | JSON room lifecycle, pause, end, and reliable gameplay events. |
| `bh-state-v1` | `ordered: false`, `maxRetransmits: 0` | Binary Lightyear raw-link packets only. |

JSON gameplay snapshots are invalid on `bh-state-v1`. Binary gameplay payloads
are invalid on `bh-control-v1`.

Reliable control types are `control.ping`, `control.pong`, `control.pause`,
`control.resume`, `control.restart`, `control.disconnect`, `control.results`,
and `control.gameplayEvents`. Every body carries a monotonic `sequence`. The
room session owns one outgoing control sequence per direct peer, including ping
and pong, so health traffic cannot race lifecycle or gameplay events.
`control.restart` also carries the new `matchId`, so guests admit the next
run only after the reliable restart transition even when state packets arrive
out of order. Input sequences remain monotonic across same-room restarts.
Disconnect messages add one reason, results add the exact `MatchResult`, and
gameplay-event batches add exact event envelopes. Control bodies reject unknown
fields before reaching room or authority callbacks.

`bh-state-v1` accepts exactly two tagged binary packet kinds: guest-to-host
`PlayerInput` and host-to-guest `GameplaySnapshot`. A packet decoded in the
wrong direction is rejected. `StepOutput` is the local browser authority return
and is never a state-channel packet because it also contains reliable gameplay
events. It has no transport byte limit. `step()` returns it atomically after
advancing, while `drainOutput()` returns pending lifecycle output without
advancing.

Each direct peer owns one Rust Lightyear raw `Link`. The browser DataChannel
adapter pushes received bytes into that link and drains outbound bytes from it;
only the Rust codec encodes or decodes the packet contract. TypeScript never
interprets a binary gameplay payload and never advances gameplay state.

State delivery may be delayed, reordered, or lost. Guests keep the newest
snapshot sequence for the admitted match and discard older arrivals. Reliable
lifecycle messages remain authoritative over delayed state, and restart admits
only the match ID named by the ordered control transition.

## Connection Deadline And Outcome

After both peers have applied their remote descriptions, each side starts a
20-second deadline. The host knows this when it applies the guest answer and
then relays `signal.ready`; the guest starts only after receiving that
confirmation. Both `bh-control-v1` and `bh-state-v1` must be open before the
deadline. The attempt fails immediately if the peer connection reaches
`failed` first.

Failure performs these actions in order:

1. close the pending peer connection and channels
2. remove pending room membership
3. produce the local `ConnectionOutcome` value `network-not-supported`

`network-not-supported` is never sent as a signaling rejection. The guest sees
the exact copy and actions in [gameplay.md](gameplay.md). `Try Again` creates a
fresh signaling socket and a fresh `RTCPeerConnection` for the same room.
Lobby host recovery likewise creates a fresh signaling socket and sends
`room.resume` with the same browser session and room ID; an admitted socket is
never reused for another connection attempt.

## Public Gameplay Contracts

Lightyear serializes the Rust contracts into binary raw-link packets.

Binary input packets may not exceed 4 KiB and binary snapshot packets may not
exceed 2 MiB. Size is checked before decode. Decode rejects trailing bytes,
unknown packet or enum tags, wrong packet direction, invalid identifiers,
non-finite or out-of-range vectors, zero or duplicate entity IDs, and state
above authoritative entity budgets. These failures do not queue input or mutate
authority state.

Snapshot validation also enforces the redundant direct contract: canonical
milestone and weapon-definition order, team-wide inventory unlocks and limits,
unique player acknowledgements, valid player and enemy references, exact
projectile ownership and weapon shapes, wave counts, phase/result consistency,
revive and health states, positive pickups, and arena-object health, endpoint,
and charge shapes. Projectile and built-object attribution may outlive a removed
owner and remains valid.

Wave validation requires a positive wave number, a remaining budget within that
wave's definition, current enemies plus remaining spawns within that budget,
exact active/spawning counts, and a status consistent with those counts. Enemy
roles must have been introduced by the current wave; maximum health and
activation timing must match the role, wave, and status. Pickup snapshots carry
the exact stored base amount for their
kind; Expanded Supplies applies only when collected. Fixed-shape arena objects
use their canonical half extents, and Trip Charges use the exact 1.25-unit
trigger radius. Results keep their score, wave, and time aligned with the
snapshot; no-player and all-players-down reasons require the matching roster
shape, while a host-ended result may retain any roster.

### `PlayerInput`

`PlayerInput` contains:

- `playerId`
- monotonic `sequence`
- movement vector
- aim vector
- fire state
- weapon-switch intent

Weapon-switch intent accepts `none`, `next`, `previous`, `sidearm`,
`scattergun`, `grenade`, `repeater`, `barricade`, `volatileDrum`,
`tripCharge`, `boltDriver`, `remoteCharge`, or `breachLauncher`.

Guests send input only for their own player. The host rejects stale sequences
and player/sender mismatch before queuing input. Each fighter may have at most
64 queued inputs; a full queue rejects the new sequence before updating the
last-received sequence.

### `GameplaySnapshot`

`GameplaySnapshot` contains:

- match ID, run seed, snapshot sequence, host tick, match phase, and last
  applied input sequences
- wave, score, and survival time
- Team Momentum `RunProgress`
- weapon definitions
- players, enemies, projectiles, pickups, and arena objects

Every player contains all ten inventory entries in canonical weapon/tool order.
An entry contains `weaponId`, `unlocked`, `ammoOrUses`, `capacity`, and
`cooldownTicksRemaining`; unlimited values are `null`. A downed player also
contains revive progress, the selected reviver player ID when present, and the
required tick count. Zero progress has no selected reviver; progress from one
through 179 requires the ID of another currently alive fighter.

Every arena object contains `orientationSteps`, local `halfExtents`, optional
Barricade `endpoints`, `solid`, `destructible`, current and maximum health,
`playerBuilt`, `ownerPlayerId`, and active or destroyed status. Orientation step
`0` faces east and each following step rotates 45 degrees counterclockwise.
Trip and Remote Charges additionally expose `chargeTrigger` and
`triggerRadius`; unrelated arena objects use `null`.

Every projectile contains `projectileKind`, optional `ownerPlayerId`, optional
`ownerEnemyId`, optional `weaponId`, position, velocity, damage, remaining
lifetime, optional remaining fuse, `penetratesEnemies`, and `stopped`. Player projectiles
have exactly one player owner and weapon. Spitter projectiles have exactly one
enemy owner and no weapon ID.

The host simulates at 60 Hz and publishes snapshots at 20 Hz. Snapshot
publication may be scheduled across peers to bound host-frame work, but every
snapshot remains complete host-authored state for its sequence.

### `GameplayEvent`

Event kinds are:

- weapon fire
- damage
- explosion
- pickup
- placement rejection
- structure destruction
- enemy defeat
- milestone unlock
- wave transition
- player down
- player revive
- match end

Reliable events use `bh-control-v1` and carry stable IDs plus the host tick so
each event is presented once.

Damage events include an optional attributable player ID in addition to their
immediate source stable ID. Explosion events include the source object's stable
ID, optional owner player ID, and sorted affected stable IDs. Pickup events name
the refilled weapon or tool when applicable. Player-revive events include the
35 restored health.

Weapon-fire events contain the firing player, equipment ID, and ordered stable
IDs spawned by the action. A successful placement reports its object ID; a
Remote Charge detonation reports the detonated charge IDs. An action that
creates no entity uses an empty list.

### Enums And Progress

- `EnemyKind`: `zombie`, `runner`, `brute`, `spitter`
- `ArenaObjectKind`: `staticWall`, `entrance`, `spawnMarker`, `crate`,
  `arenaDrum`, `barricade`, `volatileDrum`, `tripCharge`, `remoteCharge`
- `PlacementRejectedReason`: `outOfBounds`, `overlap`, `actorBlocked`,
  `spawnFootprint`, `buildLimit`
- `ConnectionOutcome` includes local-only `network-not-supported`
- `RunProgress` contains Momentum credits, chain count, last defeat tick, and
  unlocked milestone IDs

## Host And Guest Behavior

The host applies input, advances fixed ticks, resolves physics and gameplay,
emits events, and publishes snapshots. The host also presents those same
snapshots locally.

Guests interpolate host snapshots. A guest predicts its own movement, aim, and
fire-edge feedback in Bevy presentation only. It retains at most 64
unacknowledged inputs, removes sequences covered by the host snapshot, and
replays the remainder from the newest host position. Prediction never authors
damage, ammo consumption, cooldown completion, projectiles, pickups,
placements, enemies, structures, Momentum, score, waves, or match state.

## Admission And Disconnects

The signaling protocol has no online player cap. Eight real clients and one
hundred synthetic peers are release validation targets, not rejection
thresholds.

Guests join only in the lobby. There are no spectators, running joins, or
running rejoins. A lobby guest disconnect removes that guest. A running guest
disconnect removes the fighter and the match continues while another fighter
remains alive. Removing the final alive fighter ends the match with
`allPlayersDown` when downed fighters remain. Removing the final registered
fighter ends the match with `noPlayersRemaining`. Both outcomes resolve
immediately from running or paused state. A running host loss ends the room.

Gameplay liveness and latency checks use reliable DataChannel pings every 15
seconds. A peer with no inbound DataChannel activity for 45 seconds is retired.
Signaling WebSockets do not carry gameplay health traffic.
