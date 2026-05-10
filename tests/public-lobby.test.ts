import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'

const readProjectFile = (path: string) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

const publicSurfacePaths = [
  'app/pages/index.vue',
  'app/pages/lobby/host.vue',
  'app/pages/invite/[roomCode].vue',
  'app/components/lobby/LobbyShell.vue',
]

describe('public site and lobby shell', () => {
  it('gives players clear host and invite paths from the public page', async () => {
    const page = await readProjectFile('app/pages/index.vue')

    expect(page).toContain('Block & Horde')
    expect(page).toContain('Host a room')
    expect(page).toContain('Join an invite')
    expect(page).toContain('to="/lobby/host"')
    expect(page).toContain('Use the room link your host sends')
    expect(page).not.toContain('/invite/ember-27')
  })

  it('defines separate host and guest lobby routes', async () => {
    const hostPage = await readProjectFile('app/pages/lobby/host.vue')
    const invitePage = await readProjectFile('app/pages/invite/[roomCode].vue')

    expect(hostPage).toContain('createHostRoomClient')
    expect(hostPage).toContain('createGameRuntime')
    expect(hostPage).toContain('setLocalPlayers')
    expect(hostPage).toContain('initialHostRoomSnapshot')
    expect(hostPage).toContain('OnlineHostRuntimeShell')
    expect(hostPage).toContain("room.status === 'started'")
    expect(invitePage).toContain('createGuestRoomClient')
    expect(invitePage).toContain('OnlineGuestRuntimeShell')
    expect(invitePage).toContain('route.params.roomCode')
    expect(invitePage).not.toContain('toUpperCase')
  })

  it('keeps the lobby shell player-centered and ready to hand off to the game route', async () => {
    const shell = await readProjectFile('app/components/lobby/LobbyShell.vue')

    expect(shell).toContain('Players')
    expect(shell).toContain('WASD')
    expect(shell).toContain('L SHIFT')
    expect(shell).toContain('Arrows')
    expect(shell).toContain('R SHIFT')
    expect(shell).toContain('Mouse')
    expect(shell).toContain('SPACE')
    expect(shell).toContain('Joystick')
    expect(shell).toContain('Move: press WASD')
    expect(shell).toContain('Shoot: press L Shift')
    expect(shell).toContain('Move: press arrows')
    expect(shell).toContain('Shoot: press R Shift')
    expect(shell).toContain('Move: press left click')
    expect(shell).toContain('Shoot: press right/Space')
    expect(shell).toContain('Move: use stick')
    expect(shell).toContain('Shoot: press button')
    expect(shell).toContain("} from 'lucide-vue-next'")
    expect(shell).toContain('<Mouse')
    expect(shell).toContain('<Gamepad2')
    expect(shell).toContain('<Globe2')
    expect(shell).toContain('<ArrowUp')
    expect(shell).toContain('<ArrowLeft')
    expect(shell).toContain('<ArrowDown')
    expect(shell).toContain('<ArrowRight')
    expect(shell).toContain('Share the room.')
    expect(shell).toContain('room.players')
    expect(shell).toContain('player.title')
    expect(shell).toContain('Start Game')
    expect(shell).toContain('overflowCount')
    expect(shell).toContain('lg:grid-cols-8')
    expect(shell).toContain('min-h-[9.25rem]')
    expect(shell).not.toContain('Add a local player or share the invite')
    expect(shell).not.toContain('Host Computer')
    expect(shell).not.toContain('Ready up')
  })

  it('does not expose networking or backend terminology on player-facing surfaces', async () => {
    const forbiddenTerms = [
      'WebRTC',
      'ICE',
      'TURN',
      'Durable Object',
      'signaling',
      'backend',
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
