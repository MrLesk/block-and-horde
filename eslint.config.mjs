import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt({
  ignores: [
    '.nuxt/**',
    '.output/**',
    '.wrangler/**',
    'game-bevy/target/**',
    'node_modules/**',
  ],
})
