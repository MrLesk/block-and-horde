import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '..')

describe('player lifecycle views', () => {
  it('keeps the canonical unsupported-network action and copy', async () => {
    const source = await projectFile('app/pages/network-not-supported.vue')
    expect(source).toContain("This network can't connect to the room")
    expect(source).toContain('Try another network, turn off a VPN, or play together on the same Wi-Fi.')
    expect(source).toContain('Try Again')
    expect(source).toContain('Back Home')
    expect(source).toContain('/^[a-zA-Z0-9_-]{6,64}$/')
    expect(source).toContain("query: { retry: '1' }")
    expect(source).not.toMatch(/WebRTC|ICE|STUN|Durable Object|signaling/)
  })

  it('presents HUD, pause, results, room-ended, and lobby actions in player language', async () => {
    const sources = await Promise.all([
      projectFile('app/components/game/ArenaHud.vue'),
      projectFile('app/components/game/PauseOverlay.vue'),
      projectFile('app/components/game/ResultsOverlay.vue'),
      projectFile('app/components/game/RoomLobbyView.vue'),
      projectFile('app/pages/room-ended.vue'),
    ]).then(files => files.join('\n'))

    for (const copy of [
      'Momentum',
      'Revive',
      'Resume Fight',
      'End Fight',
      'Fight Again',
      'Ready Room',
      'Copy Invite Link',
      'Start Fight',
      'The room has closed',
    ]) {
      expect(sources).toContain(copy)
    }
    expect(sources).not.toMatch(/WebRTC|ICE|STUN|Durable Object|signaling/)
  })

  it('keeps the Bevy canvas below Vue overlays and exposes touch pause', async () => {
    const [page, localGame, onlineGame, touch, app] = await Promise.all([
      projectFile('app/pages/game.vue'),
      projectFile('app/components/game/LocalGameView.vue'),
      projectFile('app/components/game/OnlineGameView.vue'),
      projectFile('app/components/game/TouchControls.vue'),
      projectFile('app/app.vue'),
    ])
    const gameViews = `${page}\n${localGame}\n${onlineGame}`
    expect(app).toContain('id="block-and-horde-canvas"')
    expect(gameViews).toContain('<ArenaHud')
    expect(gameViews).toContain('<PauseOverlay')
    expect(gameViews).toContain('<ResultsOverlay')
    expect(touch).toContain('aria-label="Pause fight"')
    expect(touch).toContain("pause: []")
  })
})

function projectFile(path: string): Promise<string> {
  return readFile(resolve(root, path), 'utf8')
}
