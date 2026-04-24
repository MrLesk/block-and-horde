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
    expect(page).toContain('to="/invite/ember-27"')
  })

  it('defines separate host and guest lobby routes', async () => {
    const hostPage = await readProjectFile('app/pages/lobby/host.vue')
    const invitePage = await readProjectFile('app/pages/invite/[roomCode].vue')

    expect(hostPage).toContain('actor="host"')
    expect(hostPage).toContain('room-code="EMBER-27"')
    expect(invitePage).toContain('actor="guest"')
    expect(invitePage).toContain('route.params.roomCode')
  })

  it('keeps the lobby shell player-centered and ready to hand off to the game route', async () => {
    const shell = await readProjectFile('app/components/lobby/LobbyShell.vue')

    expect(shell).toContain('Player 1')
    expect(shell).toContain('Player 2')
    expect(shell).toContain('to="/game"')
    expect(shell).toContain('Start match')
    expect(shell).toContain('Enter arena')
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
