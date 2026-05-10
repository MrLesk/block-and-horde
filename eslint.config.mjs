import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt({
  ignores: [
    '.nuxt/**',
    '.output/**',
    '.wrangler/**',
    'app/game/core/generated/**',
    'game-core/target/**',
    'node_modules/**',
  ],
})
