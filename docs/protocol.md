# Block & Horde Multiplayer Protocol

This document defines the canonical multiplayer protocol for Block & Horde.
Gameplay rules remain authoritative in [docs/gameplay.md](gameplay.md), and
stack boundaries remain authoritative in [docs/stack.md](stack.md).

## Authority Boundary

The browser that owns the active game authority owns all gameplay-relevant
state. For online rooms, that authority runs in the host browser. The authority
is the Rust/WASM Bevy gameplay runtime: it runs the fixed-step simulation,
applies player inputs, owns gameplay-relevant collision, enemy AI, waves,
pickups, damage, scoring, match lifecycle, and emits snapshots and gameplay
events.

Guests send input for their own player and render host state. A guest never sends
authoritative position, health, score, pickup, enemy, projectile, wave, or match
state.

Offline local play uses the same authority contract without WebRTC. The local UI
sends input commands to the local authority and renders the returned snapshots
and events. Online host UI uses that same local authority contract, then
publishes host-authored snapshots and events to connected guests.

Cloudflare Workers and Durable Objects host the website, coordinate WebSocket
signaling, relay WebRTC setup messages, and track short-lived room membership.
They do not run simulation ticks, resolve physics, spawn enemies, apply damage,
score points, pause gameplay, or decide match results.

LAN and online rooms use the same WebRTC flow. LAN play is not a separate room
mode; it is the same protocol using STUN-discovered direct browser ICE
candidates when the network allows them.

## Identifiers

| Identifier | Owner | Format | Meaning |
| --- | --- | --- | --- |
| `roomId` | Signaling Durable Object | URL-safe random string, at least 16 characters | Public invite identifier while the lobby room is open. |
| `browserSessionId` | Browser client | UUID stored for the browser storage partition | Detects duplicate joins from the same browser session. It is not authentication. |
| `peerId` | Signaling Durable Object | UUID generated when a signaling socket is accepted | Identifies one active signaling peer in a room. |
| `playerId` | Signaling Durable Object for invited fighters, host runtime for host-computer fighters | `online-N` for invited fighters; `player1` through `player16` for host-computer fighters | Identifies a fighter in simulation, input, snapshots, and lobby lists. |
| `matchId` | Host browser | UUID generated for a run | Identifies one run inside a room. |
| `messageId` | Sender | UUID per protocol message | Supports validation, diagnostics, and idempotent reliable-event handling. |

The host signaling peer may have `sender.playerId: null` because the host
computer can open a room with zero fighters. Starting a match still requires at
least one active fighter. Host-computer fighters use `player1` through
`player16` ids and do not create signaling peers. Each invited client receives
a generated `online-N` player id when signaling accepts the join. That id
becomes an active fighter only after the client chooses a supported input in the
lobby.

## Room Model

Rooms use one model across lobby, runtime snapshots, and tests:

- A connected client is one browser connected to the room. There is one host
  client and zero or more invited clients.
- Available local inputs are supported keyboard, mouse, touchscreen, and
  gamepad controls on a connected client. They are choices a client can make;
  they are not fighters until selected.
- Active fighters are the ordered roster for the room. Each fighter has a
  `playerId`, a zero-based `rosterIndex`, and a player-facing P-number derived
  from that roster index.
- Host authority is the Bevy gameplay authority in the host browser. It owns
  match state for every active fighter after start.

Runtime-facing room snapshots expose active fighters as `fighters`. The array
is ordered by roster admission. A fighter keeps the same `rosterIndex` while
they remain in the room; when a fighter leaves, later fighters shift forward.

## Envelope

Signaling messages and control-channel DataChannel messages are JSON objects
with this envelope. Browser room gameplay state uses binary Lightyear raw-link
packets on the state channel.

```json
{
  "protocolVersion": 1,
  "type": "namespace.message-name",
  "messageId": "uuid",
  "roomId": "room id or null before room assignment",
  "sender": {
    "role": "host | guest | signaling",
    "peerId": "peer id or null before peer assignment",
    "playerId": "player id or null"
  },
  "body": {}
}
```

Unknown message types, missing fields, unknown top-level fields, invalid enum
values, and invalid body fields are rejected before side effects.

## Signaling

Signaling runs over WebSockets to the Cloudflare Worker. Each active room is
coordinated by one Durable Object. The Durable Object stores only room
membership and room phase:

- `roomId`
- host peer id and browser session id
- accepted guest peer ids, browser session ids, and generated player ids
- next invited fighter number
- room phase: `lobby`, `locked`, or `closing`

The Durable Object does not store snapshots, input commands, gameplay events,
health, positions, waves, scores, random seeds, or match results.

### Signaling Messages

| Type | Sender | Purpose |
| --- | --- | --- |
| `signaling.create-room` | Host | Request a new room. |
| `signaling.room-created` | Signaling | Confirm room creation and return room and host peer identifiers. |
| `signaling.join-room` | Guest | Request to join an open room. |
| `signaling.join-accepted` | Signaling | Confirm guest membership and return the generated `playerId`. |
| `signaling.peer-joined` | Signaling | Notify the host that a guest joined and can receive an offer. |
| `signaling.join-rejected` | Signaling | Reject a join attempt with a canonical reason. |
| `signaling.host-promoted` | Signaling | Tell the first guest that intentional host leave made their browser the new host. |
| `signaling.host-changed` | Signaling | Tell remaining guests to reconnect to the promoted host peer. |
| `signaling.room-locked` | Host | Close the invite because the host is starting the match. |
| `signaling.room-opened` | Host | Return a completed room to the lobby. |
| `signaling.sdp-offer` | Host | Relay a host-created WebRTC SDP offer to a guest. |
| `signaling.sdp-answer` | Guest | Relay a guest-created WebRTC SDP answer to the host. |
| `signaling.ice-candidate` | Host or guest | Relay WebRTC ICE candidates to the target peer. |
| `signaling.leave-room` | Host or guest | Gracefully leave the room signaling session. |
| `signaling.peer-left` | Signaling | Notify the host that a guest left or disconnected. |
| `signaling.host-left` | Signaling | Notify guests that the host left and the room ended. |
| `signaling.error` | Signaling | Report protocol validation failure. |

`signaling.join-rejected.reason` is one of:

- `room-not-found`
- `match-started`
- `duplicate-join`
- `host-left`

Rooms do not reject additional invited joiners because a gameplay seat is full.
Duplicate joins are scoped to the same `browserSessionId`; the existing
connection remains authoritative. Late joins after `signaling.room-locked` are
rejected with `match-started`.

Host refresh and host handoff are explicit lobby states:

- A host page refresh, tab close, or other non-intentional host disconnect puts
  the room in `closing` phase without promoting a guest. Only the same
  `browserSessionId` that owned the host role can resume that room as host.
- A host `signaling.leave-room` with reason `left` during the lobby promotes the
  first connected guest browser to host. The previous host's host-computer
  fighters leave with that browser. Remaining guests reconnect to the promoted
  host peer.
- A host `signaling.leave-room` with reason `room-closed` closes the room.

`signaling.join-accepted` and `signaling.peer-joined` include the generated
guest `playerId`. `signaling.peer-left` includes the leaving guest `playerId` so
the host can remove that fighter from lobby and simulation state.

## WebRTC DataChannels

The host creates one RTCPeerConnection and one pair of DataChannels per online
guest. Guests connect only to the host. Signaling returns this STUN-only
configuration so browsers can discover public candidates while keeping game
traffic on a direct peer connection:

```json
[
  {
    "urls": "stun:stun.cloudflare.com:3478"
  }
]
```

No TURN server or gameplay relay is configured.

| Label | Reliability | Message types |
| --- | --- | --- |
| `bh-control-v1` | Ordered, reliable | `lobby.state`, `guest.lobby-control`, `match.start`, `host.event`, `match.pause-request`, `match.pause-state`, `session.leave`, `session.ping`, `session.pong`, `match.end` |
| `bh-state-v1` | Unordered, unreliable, `maxRetransmits: 0` | Binary Lightyear raw-link packets |

Browser-created rooms use the Bevy Lightyear path on the state channel.
DataChannel `ArrayBuffer`, typed-array, and `Blob` payloads are pumped into
Lightyear raw links, and outbound raw link packets are drained back to
DataChannels. Guests send Bevy `PlayerInput` messages to the host, and the
host sends Bevy `GameplaySnapshot` messages back to guests over the same
raw-link packet pump. Snapshot publication is bounded and round-robin across
connected peers in large rooms, so a single host frame does not queue every
peer's full gameplay snapshot at once. Browser-side Bevy Lightyear host and
guest session helpers bind those raw links to DataChannel-compatible
transports, queue guest input, flush raw packets, and drain host-authored Bevy
snapshots. Guests map drained Bevy snapshots into the presentation-facing
snapshot shape used by the browser game scene. JSON messages on `bh-state-v1`
are invalid gameplay traffic. Host room diagnostics record binary raw-link
flushes and byte sizes as outbound gameplay traffic.

### Unsupported Networks

If the connection reaches the failed state before the control and state
DataChannels open, the guest client produces a local `network-not-supported`
outcome. This is not a signaling rejection reason and does not add the guest to
the active fighter roster. The client closes the pending peer connection before
offering a fresh attempt.

The player-facing copy and actions for this outcome are defined in
[gameplay.md](gameplay.md). They describe what the player can try without
exposing WebRTC, ICE, STUN, signaling, candidate, or relay terminology.

### Guest Lobby Control

`guest.lobby-control` is sent by a guest after choosing a supported input in the
lobby:

```json
{
  "playerId": "online-1",
  "controlKind": "wasd",
  "deviceLabel": "WASD + L Shift"
}
```

The `playerId` in the body must match `sender.playerId`. `controlKind` is one of
`wasd`, `arrows`, `mouse`, or `joystick`. The host accepts this message only
while the room is still in the lobby. After accepting it, the host registers that
guest as an active fighter and includes the fighter in future lobby state.

### Lobby State

`lobby.state` is sent by the host:

```json
{
  "fighters": [
    {
      "playerId": "player1",
      "role": "host",
      "connected": true
    },
    {
      "playerId": "online-1",
      "role": "guest",
      "connected": true
    }
  ]
}
```

The lobby has no guest ready state. `lobby.state.fighters` contains active
fighters only: host-computer fighters and invited clients who have chosen an
input. Connected clients who have not chosen an input are omitted. The fighter
array is ordered by active fighter admission. Existing fighters keep their array
position until they leave; after a fighter leaves, later fighters shift forward
by one position. The host can start when the roster has at least one active
fighter from any connected client. Zero host-computer fighters is valid when at
least one invited fighter is active.

After start, the host browser advances its local game authority from render-loop
time, publishes the resulting snapshots and gameplay events to every connected
guest, and renders those same snapshots/events locally. Guests render host
snapshots and send input commands for their own fighter; they do not run
authoritative simulation.
Guest input is read only from the input device the guest chose in the lobby.
Other keyboard, mouse, and gamepad devices on that computer are ignored for that
fighter.

### Match Start

`match.start` is sent by the host:

```json
{
  "matchId": "uuid",
  "startTick": 0,
  "simulationTickRate": 60,
  "snapshotRate": 20,
  "activePlayerIds": ["player1", "online-1", "online-2"]
}
```

`activePlayerIds` contains at least one player id. It contains every active
fighter in roster order.

### Guest Input

Guest input is a Lightyear `PlayerInput` message carried inside binary
`bh-state-v1` raw-link packets. Each input sample contains the guest `playerId`,
an increasing input sequence, movement vector, aim vector, fire state, and
weapon switch intent. Weapon switch intent is one of `none`, `next`,
`previous`, `pistol`, `shotgun`, `grenade`, `wall`, or `barrel`. The host
applies only newer input sequences for that player. Because gameplay input
traffic is unreliable and self-contained, lost input messages are skipped
instead of retransmitted.

### Host Snapshots

The host authority runs at 60 ticks per second. Browser-created rooms send
host-authored Bevy `GameplaySnapshot` messages as binary Lightyear raw-link
packets on the state channel; guests map them into the presentation-facing host
snapshot shape. That presentation-facing shape is local TypeScript state, not a
JSON DataChannel message. It contains fields like these, with
`lastAppliedInputSeq` keyed by `playerId`:

```json
{
  "matchId": "uuid",
  "snapshotSeq": 1,
  "hostTick": 3,
  "lastAppliedInputSeq": {
    "online-1": 1
  },
  "phase": "playing",
  "wave": 1,
  "score": 0,
  "survivalTimeMs": 50,
  "weaponDefinitions": {},
  "entities": {
    "players": [],
    "enemies": [],
    "projectiles": [],
    "pickups": [],
    "arenaObjects": []
  }
}
```

Snapshots are authoritative host state. Renderers may interpolate between
snapshots. The host renderer may smooth host-owned Bevy snapshots between
fixed ticks from authoritative velocity and accumulator timing. Online guest
rendering presents remote host-authored players, enemies, projectiles, and
arena objects between the previous and current snapshot while waiting for the
next update. A guest locally predicts the current guest's fighter by replaying
a bounded window of unacknowledged inputs it has already sent. That
presentation replay updates the local fighter's movement intent, aim, selected
weapon, projectile-weapon ammo, projectile-weapon cooldown, firing state, and
temporary predicted projectiles while waiting for host acknowledgement.
Wall and barrel placement remains host-authored because placement validity
depends on authoritative arena occupancy.
Interpolation and prediction are presentation-only; they do not create gameplay
authority or let a guest author positions, health, pickups, projectiles,
enemies, arena objects, or match state.

## Disconnects

If the lobby host disconnects or loses the page without pressing Leave Room,
the room waits in `closing` phase for the same host browser session to resume.
No guest is promoted automatically.

If the lobby host presses Leave Room, signaling promotes the first connected
guest browser to host and asks remaining guests to reconnect to that promoted
host. If no guest is connected, the room ends. If the running-match host leaves
or closes the room, signaling sends connected guests `signaling.host-left` and
the room ends.

If a guest leaves in the lobby, signaling sends the host `signaling.peer-left`
and the host removes that fighter. If a guest leaves after the room is
locked, the host continues the match with the remaining active fighters.
Running-match rejoin is not supported.
