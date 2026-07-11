import { spawnSync } from 'node:child_process'
import { readFileSync, rmSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const wasmTarget = 'wasm32-unknown-unknown'
const root = fileURLToPath(new URL('../', import.meta.url))
const outputDirectory = fileURLToPath(new URL('../public/game-runtime', import.meta.url))
const wasmInput = fileURLToPath(new URL(
  '../game-bevy/target/wasm32-unknown-unknown/release/block_and_horde_game_bevy.wasm',
  import.meta.url,
))
const browserModule = `${outputDirectory}/block_and_horde_game.js`
const browserWasm = `${outputDirectory}/block_and_horde_game_bg.wasm`
const cloudflareAssetLimitBytes = 25 * 1024 * 1024

run('rustup', ['target', 'list', '--installed'], (output) => {
  if (!output.split(/\r?\n/).includes(wasmTarget)) {
    throw new Error(`Missing Rust target ${wasmTarget}. Run: rustup target add ${wasmTarget}`)
  }
})
run('wasm-bindgen', ['--version'], (output) => {
  if (!output.includes('0.2.121')) {
    throw new Error('Block & Horde requires wasm-bindgen-cli 0.2.121.')
  }
})

run('cargo', [
  'build',
  '--manifest-path',
  'game-bevy/Cargo.toml',
  '--target',
  wasmTarget,
  '--release',
])

rmSync(outputDirectory, { force: true, recursive: true })
run('wasm-bindgen', [
  wasmInput,
  '--target',
  'web',
  '--out-dir',
  outputDirectory,
  '--out-name',
  'block_and_horde_game',
  '--no-typescript',
])

const generated = await import(`${pathToFileURL(browserModule).href}?build=${Date.now()}`)
generated.initSync({ module: readFileSync(browserWasm) })
const presentation = JSON.parse(generated.presentationContract())
if (presentation.canvasSelector !== '#block-and-horde-canvas') {
  throw new Error('The generated game package has an unexpected canvas contract.')
}
const diagnostics = JSON.parse(generated.presentationDiagnostics())
if (diagnostics.focusedPlayerCount !== 0 || diagnostics.presentedPlayerCount !== 0) {
  throw new Error('The generated game package has unexpected initial presentation state.')
}
const wasmBytes = statSync(browserWasm).size
if (wasmBytes >= cloudflareAssetLimitBytes) {
  throw new Error(`The generated WASM is ${wasmBytes} bytes; Cloudflare assets must stay below ${cloudflareAssetLimitBytes} bytes.`)
}

function run(command, args, validate) {
  const result = spawnSync(command, args, {
    cwd: root,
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

  validate?.(output)

  if (output.trim()) {
    process.stdout.write(output)
  }
}
