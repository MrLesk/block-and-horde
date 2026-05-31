import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt({
  ignores: [
    '.nuxt/**',
    '.output/**',
    '.wrangler/**',
    'app/game/bevy-core/generated/**',
    'app/game/core/generated/**',
    'game-bevy/target/**',
    'game-core/target/**',
    'node_modules/**',
  ],
})
