export type RapierPhysicsModule = typeof import('@dimforge/rapier2d-compat')

let rapierPromise: Promise<RapierPhysicsModule> | null = null

export async function loadRapierPhysics(): Promise<RapierPhysicsModule> {
  rapierPromise ??= import('@dimforge/rapier2d-compat').then(async (module) => {
    await module.init()

    return module
  })

  return rapierPromise
}
