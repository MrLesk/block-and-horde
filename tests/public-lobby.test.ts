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
    expect(page).toContain('to="/lobby/host?new=1"')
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
    expect(hostPage).toContain('@leave="leaveRoom"')
    expect(invitePage).toContain('@leave="leaveRoom"')
    expect(hostPage).toContain('nextLocalLobbyPlayerId')
    expect(hostPage).toContain('initialHostRoomSnapshot')
    expect(hostPage).toContain('clearCurrentHostRoomId')
    expect(hostPage).toContain('OnlineHostRuntimeShell')
    expect(hostPage).toContain("room.status === 'started'")
    expect(invitePage).toContain('createGuestRoomClient')
    expect(invitePage).toContain('canInputDeviceJoinLocalSeat')
    expect(invitePage).toContain('setLobbyControl')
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

  it('renders one room roster with confirmed P-number badges, removal controls, and input hints', async () => {
    const shell = await readProjectFile('app/components/lobby/LobbyShell.vue')

    expect(shell).toContain('Room Fighters')
    expect(shell).toContain('rosterCards')
    expect(shell).toContain('localSeats')
    expect(shell).toContain('indexedFighters')
    expect(shell).toContain('activePlayerCards')
    expect(shell).toContain('hostInputCards')
    expect(shell).toContain('collapseHostAvailableControlSeats')
    expect(shell).toContain('gamepadOpenSeatShown')
    expect(shell).toContain('currentGuestFighter')
    expect(shell).toContain('guestInputCards')
    expect(shell).toContain('showHostComputerFighterIcon')
    expect(shell).toContain('showCurrentGuestInputIcon')
    expect(shell).toContain('rosterCardPrimaryLabel')
    expect(shell).toContain('simulationPlayerIds.map')
    expect(shell).toContain("label: player ? `P${(indexedFighter?.fighterIndex ?? index) + 1}` : ''")
    expect(shell).toContain('...activePlayerCards.value')
    expect(shell).toContain('...(isHost.value ? hostInputCards.value : guestInputCards.value)')
    expect(shell).toContain('v-if="card.label"')
    expect(shell).toContain('WASD + L Shift')
    expect(shell).toContain('Arrows + R Shift')
    expect(shell).toContain('Mouse + Space')
    expect(shell).toContain('Gamepad')
    expect(shell).toContain('Press a control')
    expect(shell).toContain('Open fighter slot')
    expect(shell).toContain('canRemoveLocalSeat')
    expect(shell).toContain('removeLocalPlayer')
    expect(shell).toContain(':aria-label="`Remove ${card.label}`"')
    expect(shell).toContain('<Mouse')
    expect(shell).toContain('<Gamepad2')
    expect(shell).toContain('<UserRound')
    expect(shell).toContain('<Trash2')
    expect(shell).toContain('<ArrowUp')
    expect(shell).toContain('<ArrowLeft')
    expect(shell).toContain('<ArrowDown')
    expect(shell).toContain('<ArrowRight')
    expect(shell).toContain('localSeatControlClass')
    expect(shell).not.toContain('seat.spritePath')
  })

  it('renders invite players in the same scrollable roster without search or filters', async () => {
    const shell = await readProjectFile('app/components/lobby/LobbyShell.vue')

    expect(shell).toContain("kind: 'invite-player'")
    expect(shell).toContain('indexedFighters.value.map')
    expect(shell).toContain("label: `P${fighterIndex + 1}`")
    expect(shell).toContain("card.controlKind !== selectedControlKind || card.controlKind === 'joystick'")
    expect(shell).toContain('invitePlayerStatus')
    expect(shell).toContain('overflow-auto')
    expect(shell).toContain('auto-rows-[8.75rem]')
    expect(shell).toContain('In room')
    expect(shell).toContain('Joining')
    expect(shell).toContain('<Globe2')
    expect(shell).not.toContain('remoteRosterSearch')
    expect(shell).not.toContain('Search players')
    expect(shell).not.toContain('remoteRosterFilter')
    expect(shell).not.toContain('visiblePlayers: group.players.slice(0, 36)')
    expect(shell).not.toContain('overflowCount')
    expect(shell).not.toContain('<SlidersHorizontal')
    expect(shell).not.toContain('<Search')
    expect(shell).not.toContain('remotePlayerSpritePath')
    expect(shell).not.toContain("padStart(2, '0')}.png")
    expect(shell).not.toContain('card.index + 1')
  })

  it('keeps host-only start and player-facing room controls', async () => {
    const shell = await readProjectFile('app/components/lobby/LobbyShell.vue')
    const css = await readProjectFile('app/assets/css/main.css')

    expect(shell).toContain('Room Code')
    expect(shell).toContain('Host Lobby')
    expect(shell).toContain('Guest Lobby')
    expect(shell).toContain('Press a control to join as a fighter.')
    expect(shell).toContain('Invite')
    expect(shell).toContain('Copy Invite Link')
    expect(shell).toContain('/assets/game/v1/ui/block-and-horde-logo.png')
    expect(shell).toContain('alt="Block & Horde"')
    expect(shell).toContain('Invite Link Copied')
    expect(shell).toContain('Copy Failed')
    expect(shell).toContain('visibleInviteLabel')
    expect(shell).toContain('border-primary/70')
    expect(shell).toContain('text-primary')
    expect(shell).toContain('text-danger')
    expect(css).toContain('--color-primary: #f65b4a')
    expect(css).toContain('--color-danger:')
    expect(shell).toContain('copyTextWithSelection')
    expect(shell).toContain('motion-safe:animate-ping')
    expect(shell).toContain('<Check')
    expect(shell).not.toContain('Mode')
    expect(shell).not.toContain('Survival')
    expect(shell).not.toContain('Warehouse')
    expect(shell).not.toContain('Difficulty')
    expect(shell).not.toContain('Normal')
    expect(shell).not.toContain('Host Room')
    expect(shell).not.toContain('Room Lobby')
    expect(shell).toContain('Leave Room')
    expect(shell).toContain("leave: []")
    expect(shell).toContain("@click=\"emit('leave')\"")
    expect(shell).toContain('v-if="isHost"')
    expect(shell).toContain('Start Match')
    expect(shell).toContain('Waiting for the host')
  })

  it('provides a dense fixture with 16 host-computer seats and more than 100 invited fighters', () => {
    const hostFixture = createDenseLobbySnapshot('host')
    const guestFixture = createDenseLobbySnapshot('guest')
    const localPlayers = hostFixture.fighters.filter(player => player.controlKind !== null)
    const invitedFighters = hostFixture.fighters.filter(player => player.controlKind === null)
    const guestHostPlayers = guestFixture.fighters.filter(player => player.playerId.startsWith('player'))

    expect(hostFixture.actor).toBe('host')
    expect(hostFixture.canStart).toBe(true)
    expect(guestFixture.actor).toBe('guest')
    expect(guestFixture.canStart).toBe(false)
    expect(localPlayers).toHaveLength(16)
    expect(localPlayers.map(player => player.title)).toEqual(Array.from({ length: 16 }, (_, index) => `P${index + 1}`))
    expect(localPlayers.slice(0, 5).map(player => player.controlKind)).toEqual(['wasd', 'arrows', 'mouse', 'joystick', 'joystick'])
    expect(localPlayers.slice(0, 5).map(player => player.detail)).toEqual(['WASD + L Shift', 'Arrows + R Shift', 'Mouse + Space', 'Gamepad 1', 'Gamepad 2'])
    expect(guestHostPlayers).toHaveLength(16)
    expect(guestHostPlayers.map(player => player.controlKind)).toEqual(Array.from({ length: 16 }, () => null))
    expect(guestHostPlayers.map(player => player.badge)).toEqual(Array.from({ length: 16 }, () => 'Host'))
    expect(invitedFighters.length).toBeGreaterThan(100)
    expect(invitedFighters.some(player => player.connected)).toBe(true)
    expect(invitedFighters.some(player => !player.connected)).toBe(true)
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
      'Unified Lobby',
      'Local Squad',
      'Online Players',
      'Couch co-op on this computer',
      'Up to 16 local fighters can share keyboard, mouse, and gamepads.',
      'Online players join from their own computers.',
      'More waves. Better loot. Last team standing.',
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
      expect(content.includes('min-h-screen') || content.includes('h-screen')).toBe(true)
      expect(content).toContain('sm:')
      expect(content).toContain('lg:')
      expect(content).toContain('grid')
    }
  })
})
