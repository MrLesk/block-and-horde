import { rmSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'

const crateManifest = resolve('game-bevy/Cargo.toml')
const wasmTarget = 'wasm32-unknown-unknown'
const wasmInput = resolve('game-bevy/target/wasm32-unknown-unknown/release/block_and_horde_game_bevy.wasm')
const outputDir = resolve('app/game/bevy-core/generated')
const wasmBindgenVersion = '0.2.121'

run('rustup', ['target', 'list', '--installed'], {
  quiet: true,
  validate(output) {
    if (!output.split(/\r?\n/).includes(wasmTarget)) {
      throw new Error(`Missing Rust target ${wasmTarget}. Run: rustup target add ${wasmTarget}`)
    }
  },
})

run('wasm-bindgen', ['--version'], {
  quiet: true,
  validate(output) {
    if (!output.includes(wasmBindgenVersion)) {
      throw new Error(
        `wasm-bindgen-cli ${wasmBindgenVersion} is required. Run: cargo install wasm-bindgen-cli --version ${wasmBindgenVersion} --locked`,
      )
    }
  },
})

run('cargo', [
  'build',
  '--manifest-path',
  crateManifest,
  '--target',
  wasmTarget,
  '--release',
])

rmSync(outputDir, { recursive: true, force: true })
mkdirSync(outputDir, { recursive: true })

run('wasm-bindgen', [
  wasmInput,
  '--target',
  'web',
  '--out-dir',
  outputDir,
  '--out-name',
  'block_and_horde_bevy',
])

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: resolve('.'),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const output = `${result.stdout}${result.stderr}`

  if (result.error) {
    throw result.error
  }

  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed:\n${output}`)
  }

  options.validate?.(output)

  if (!options.quiet && output.trim()) {
    process.stdout.write(output)
  }
}
