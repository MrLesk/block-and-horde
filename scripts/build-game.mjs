import { spawnSync } from 'node:child_process'

const wasmTarget = 'wasm32-unknown-unknown'

run('rustup', ['target', 'list', '--installed'], (output) => {
  if (!output.split(/\r?\n/).includes(wasmTarget)) {
    throw new Error(`Missing Rust target ${wasmTarget}. Run: rustup target add ${wasmTarget}`)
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

function run(command, args, validate) {
  const result = spawnSync(command, args, {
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
