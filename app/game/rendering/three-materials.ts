import {
  AdditiveBlending,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
} from 'three'

export type TintableMaterial = MeshBasicMaterial | MeshStandardMaterial

export const baseMaterials = {
  concrete: standardMaterial(0x293638, 0.95, 0.05),
  wall: standardMaterial(0x4b585c, 0.82, 0.08),
  wallDark: standardMaterial(0x263136, 0.9, 0.04),
  crate: standardMaterial(0x9b6334, 0.82, 0.06),
  crateTrim: standardMaterial(0xd19350, 0.78, 0.08),
  barrel: standardMaterial(0xa51f2b, 0.55, 0.22),
  barrelBand: standardMaterial(0x262c30, 0.62, 0.32),
  debris: standardMaterial(0x8d633c, 0.86, 0.05),
  pickupBase: standardMaterial(0x20272a, 0.74, 0.16),
  pickupBaseTrim: standardMaterial(0x526066, 0.66, 0.14),
  weaponWood: standardMaterial(0xb56533, 0.76, 0.08),
  hazardYellow: standardMaterial(0xf4c95d, 0.48, 0.18, 0xc58a22, 0.1),
  grenadeBand: standardMaterial(0x1d2924, 0.78, 0.12),
  skin: standardMaterial(0xe0b995, 0.72, 0.02),
  weapon: standardMaterial(0x1a2024, 0.58, 0.42),
  weaponLight: standardMaterial(0xdbe7e8, 0.35, 0.2),
  zombie: standardMaterial(0x5f9f4d, 0.88, 0.04),
  zombieDark: standardMaterial(0x2d4427, 0.94, 0.02),
  zombieSkin: standardMaterial(0xb7c49b, 0.88, 0.03),
  zombieSkinDark: standardMaterial(0x6f805d, 0.92, 0.03),
  zombieCloth: standardMaterial(0x2c3138, 0.82, 0.08),
  zombiePants: standardMaterial(0x5b332c, 0.86, 0.04),
  zombieBoot: standardMaterial(0x27262c, 0.72, 0.12),
  zombiePatch: standardMaterial(0x7c352d, 0.86, 0.04),
  zombieBone: standardMaterial(0xd8d4aa, 0.72, 0.02),
  brute: standardMaterial(0x5c7b61, 0.88, 0.04),
  runner: standardMaterial(0xff9b35, 0.62, 0.08),
  hostileGlow: standardMaterial(0xff675c, 0.38, 0.1, 0xb3302e, 0.65),
  pickupHealth: standardMaterial(0xe7f4ef, 0.58, 0.03),
  pickupAmmo: standardMaterial(0xe6bd5d, 0.62, 0.1),
  pickupShotgun: standardMaterial(0x91a4a8, 0.68, 0.16),
  pickupGrenade: standardMaterial(0x7cac60, 0.7, 0.08),
  projectile: standardMaterial(0xf0ce77, 0.42, 0.26, 0xffca55, 0.2),
  grenade: standardMaterial(0x33473d, 0.82, 0.08),
  markerBlue: basicMaterial(0x67d8ff, 0.78),
  markerOrange: basicMaterial(0xffb45c, 0.72),
  markerRed: basicMaterial(0xff6674, 0.76),
  markerGreen: basicMaterial(0x9fffd0, 0.72),
  healthBarBack: basicMaterial(0x111718, 0.82),
  healthBarEmpty: basicMaterial(0x311b1f, 0.9),
  healthBarFill: basicMaterial(0x44e060, 0.96),
  spark: basicMaterial(0xfff0a4, 0.9),
  explosion: basicMaterial(0xff8f3c, 0.78),
}

export function standardMaterial(
  color: number,
  roughness: number,
  metalness: number,
  emissive = 0x000000,
  emissiveIntensity = 0,
): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity,
    flatShading: true,
    metalness,
    roughness,
  })

  material.userData.baseColor = color
  material.userData.baseOpacity = 1

  return material
}

export function basicMaterial(color: number, opacity: number): MeshBasicMaterial {
  const material = new MeshBasicMaterial({
    blending: opacity < 1 ? AdditiveBlending : undefined,
    color,
    depthWrite: opacity >= 1,
    opacity,
    side: DoubleSide,
    transparent: opacity < 1,
  })

  material.userData.baseColor = color
  material.userData.baseOpacity = opacity

  return material
}

export function cloneMaterial(material: TintableMaterial): TintableMaterial {
  const clone = material.clone()

  clone.userData.baseColor = material.userData.baseColor
  clone.userData.baseOpacity = material.userData.baseOpacity

  return clone
}

export function collectTintableMaterials(object: Object3D): TintableMaterial[] {
  const materials: TintableMaterial[] = []

  object.traverse((child) => {
    if (!(child instanceof Mesh)) {
      return
    }

    const materialList = Array.isArray(child.material) ? child.material : [child.material]

    for (const material of materialList) {
      if (material instanceof MeshStandardMaterial || material instanceof MeshBasicMaterial) {
        materials.push(material)
      }
    }
  })

  return materials
}

export function disposeObject(object: Object3D): void {
  object.traverse((child) => {
    if (!(child instanceof Mesh)) {
      return
    }

    child.geometry.dispose()

    const materials = Array.isArray(child.material) ? child.material : [child.material]
    materials.forEach(material => material.dispose())
  })
}

export function configureShadow(object: Object3D): void {
  object.traverse((child) => {
    if (child instanceof Mesh) {
      child.castShadow = true
      child.receiveShadow = true
    }
  })
}
