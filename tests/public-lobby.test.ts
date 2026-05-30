import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'

import { createDenseLobbySnapshot } from '../app/components/lobby/lobby-fixtures'

const readProjectFile = (path: string) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

const publicSurfacePaths = [
  'app/pages/index.vue',
  'app/pages/lobby/host.vue',
  'app/pages/invite/[roomCode].vue',
  'app/components/lobby/LobbyShell.vue',
]

describe('public site and lobby shell', () => {
  it('gives players quick play, host, and invite paths from the public page', async () => {
    const page = await readProjectFile('app/pages/index.vue')

    expect(page).toContain('/assets/game/v1/ui/block-and-horde-logo.png')
    expect(page).toContain('alt="Block & Horde"')
    expect(page).toContain('Quick Play')
    expect(page).toContain('to="/game"')
    expect(page).toContain('Host a Room')
    expect(page).toContain('to="/lobby/host"')
    expect(page).toContain('Join an Invite')
    expect(page).toContain('Room code or link')
    expect(page).toContain('How rooms work')
    expect(page).toContain('survive the horde together')
    expect(page).not.toContain('/invite/ember-27')
  })

  it('keeps host and guest lobby routes on the same lobby component model', async () => {
    const hostPage = await readProjectFile('app/pages/lobby/host.vue')
    const invitePage = await readProjectFile('app/pages/invite/[roomCode].vue')

    expect(hostPage).toContain('<LobbyShell')
    expect(invitePage).toContain('<LobbyShell')
    expect(hostPage).toContain('createHostRoomClient')
    expect(hostPage).toContain('createGameRuntime')
    expect(hostPage).toContain('setLocalPlayers')
    expect(hostPage).toContain('removeLocalPlayer')
    expect(hostPage).toContain('@remove-local-player="removeLocalPlayer"')
    expect(hostPage).toContain('nextLocalLobbyPlayerId')
    expect(hostPage).toContain('initialHostRoomSnapshot')
    expect(hostPage).toContain('OnlineHostRuntimeShell')
    expect(hostPage).toContain("room.status === 'started'")
    expect(invitePage).toContain('createGuestRoomClient')
    expect(invitePage).toContain('OnlineGuestRuntimeShell')
    expect(invitePage).toContain('route.params.roomCode')
    expect(invitePage).not.toContain('toUpperCase')
  })

  it('guards dense lobby route plumbing behind an exact dev-only fixture query', async () => {
    const hostPage = await readProjectFile('app/pages/lobby/host.vue')
    const invitePage = await readProjectFile('app/pages/invite/[roomCode].vue')
    const fixtures = await readProjectFile('app/components/lobby/lobby-fixtures.ts')

    expect(hostPage).toContain('isDenseLobbyFixtureQuery(route.query)')
    expect(invitePage).toContain('isDenseLobbyFixtureQuery(route.query)')
    expect(fixtures).toContain('import.meta.dev')
    expect(fixtures).toContain("query.fixture === 'dense-lobby'")
    expect(fixtures).toContain('createDenseLobbySnapshot')
  })

  it('renders local P1-P16 seats with removal controls and input hints', async () => {
    const shell = await readProjectFile('app/components/lobby/LobbyShell.vue')

    expect(shell).toContain('Local Squad')
    expect(shell).toContain('localSeats')
    expect(shell).toContain('simulationPlayerIds.map')
    expect(shell).toContain("label: `P${index + 1}`")
    expect(shell).toContain('WASD + L Shift')
    expect(shell).toContain('Arrows + R Shift')
    expect(shell).toContain('Mouse + Space')
    expect(shell).toContain('Gamepad')
    expect(shell).toContain('Press a control')
    expect(shell).toContain('Open local slot')
    expect(shell).toContain('canRemoveLocalSeat')
    expect(shell).toContain('removeLocalPlayer')
    expect(shell).toContain(':aria-label="`Remove ${seat.label}`"')
    expect(shell).toContain('<Keyboard')
    expect(shell).toContain('<Mouse')
    expect(shell).toContain('<Gamepad2')
    expect(shell).toContain('<Trash2')
    expect(shell).toContain('<ArrowUp')
    expect(shell).toContain('<ArrowLeft')
    expect(shell).toContain('<ArrowDown')
    expect(shell).toContain('<ArrowRight')
    expect(shell).toContain('localSeatControlClass')
    expect(shell).not.toContain('seat.spritePath')
  })

  it('renders a scalable online roster with search, filters, groups, and overflow counts', async () => {
    const shell = await readProjectFile('app/components/lobby/LobbyShell.vue')

    expect(shell).toContain('Online Players')
    expect(shell).toContain('These are players from other computers.')
    expect(shell).toContain('remoteRosterSearch')
    expect(shell).toContain('Search players')
    expect(shell).toContain('remoteRosterFilter')
    expect(shell).toContain('In Room')
    expect(shell).toContain('Joining')
    expect(shell).toContain('visiblePlayers: group.players.slice(0, 36)')
    expect(shell).toContain('overflowCount')
    expect(shell).toContain('+{{ group.overflowCount }} more')
    expect(shell).toContain('<SlidersHorizontal')
    expect(shell).toContain('<Search')
    expect(shell).toContain('<Globe2')
    expect(shell).toContain("}-east.png")
    expect(shell).not.toContain("padStart(2, '0')}.png")
  })

  it('keeps host-only start and player-facing room controls', async () => {
    const shell = await readProjectFile('app/components/lobby/LobbyShell.vue')

    expect(shell).toContain('Room Code')
    expect(shell).toContain('Invite')
    expect(shell).toContain('Mode')
    expect(shell).toContain('Survival')
    expect(shell).toContain('Map')
    expect(shell).toContain('Warehouse')
    expect(shell).toContain('Difficulty')
    expect(shell).toContain('Normal')
    expect(shell).toContain('Leave Lobby')
    expect(shell).toContain('v-if="isHost"')
    expect(shell).toContain('Start Game')
    expect(shell).toContain('The host starts the game')
  })

  it('provides a dense fixture with 16 local seats and more than 100 online players', () => {
    const hostFixture = createDenseLobbySnapshot('host')
    const guestFixture = createDenseLobbySnapshot('guest')
    const localPlayers = hostFixture.players.filter(player => player.controlKind !== null)
    const onlinePlayers = hostFixture.players.filter(player => player.controlKind === null)

    expect(hostFixture.actor).toBe('host')
    expect(hostFixture.canStart).toBe(true)
    expect(guestFixture.actor).toBe('guest')
    expect(guestFixture.canStart).toBe(false)
    expect(localPlayers).toHaveLength(16)
    expect(localPlayers.map(player => player.title)).toEqual(Array.from({ length: 16 }, (_, index) => `P${index + 1}`))
    expect(localPlayers.slice(0, 5).map(player => player.controlKind)).toEqual(['wasd', 'arrows', 'mouse', 'joystick', 'joystick'])
    expect(localPlayers.slice(0, 5).map(player => player.detail)).toEqual(['WASD + L Shift', 'Arrows + R Shift', 'Mouse + Space', 'Gamepad 1', 'Gamepad 2'])
    expect(onlinePlayers.length).toBeGreaterThan(100)
    expect(onlinePlayers.some(player => player.connected)).toBe(true)
    expect(onlinePlayers.some(player => !player.connected)).toBe(true)
  })

  it('does not include ready/not-ready lobby UI', async () => {
    for (const path of publicSurfacePaths) {
      const content = await readProjectFile(path)

      expect(content).not.toMatch(/ready[\s-]?up/i)
      expect(content).not.toMatch(/not[\s-]?ready/i)
      expect(content).not.toMatch(/mark[\s-]?as[\s-]?ready/i)
      expect(content).not.toMatch(/waiting[\s-]?for[\s-]?ready/i)
    }
  })

  it('does not expose networking or backend terminology on player-facing surfaces', async () => {
    const forbiddenTerms = [
      'WebRTC',
      'ICE',
      'TURN',
      'Durable Object',
      'signaling',
      'backend',
      'protocol',
      'authority',
    ]

    for (const path of publicSurfacePaths) {
      const content = await readProjectFile(path)
      for (const term of forbiddenTerms) {
        expect(content).not.toContain(term)
      }
    }
  })

  it('uses responsive layout classes on the public and lobby surfaces', async () => {
    const indexPage = await readProjectFile('app/pages/index.vue')
    const lobbyShell = await readProjectFile('app/components/lobby/LobbyShell.vue')

    for (const content of [indexPage, lobbyShell]) {
      expect(content).toContain('min-h-screen')
      expect(content).toContain('sm:')
      expect(content).toContain('lg:')
      expect(content).toContain('grid')
    }
  })
})
