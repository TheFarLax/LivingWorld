export const TERRAIN_RADIUS = 104

export interface RiverSample {
  x: number
  y: number
  z: number
  /** Half-width from the centerline to the bank. */
  width: number
}

export interface Island {
  seed: number
  height(x: number, z: number): number
  slope(x: number, z: number): number
  riverAt(z: number): RiverSample
  river: RiverSample[]
  waterfall: { top: RiverSample; bottom: RiverSample }
  village: { x: number; z: number }
  dock: { x: number; z: number }
  peaks: { x: number; y: number; z: number }[]
}

export function seededRandom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let bits = Math.imul(state ^ (state >>> 15), 1 | state)
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), 61 | bits)
    return ((bits ^ (bits >>> 14)) >>> 0) / 4294967296
  }
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (a: number, b: number, value: number) => {
  const t = Math.max(0, Math.min(1, (value - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function noiseForSeed(seed: number) {
  function hash(x: number, z: number) {
    let value = Math.imul(x, 501125321) ^ Math.imul(z, 1136930381) ^ seed
    value = Math.imul(value ^ (value >>> 19), 0x27d4eb2d)
    return (value >>> 0) / 2147483648 - 1
  }

  return (x: number, z: number) => {
    const ix = Math.floor(x)
    const iz = Math.floor(z)
    const u = smooth(0, 1, x - ix)
    const v = smooth(0, 1, z - iz)
    return mix(mix(hash(ix, iz), hash(ix + 1, iz), u), mix(hash(ix, iz + 1), hash(ix + 1, iz + 1), u), v)
  }
}

interface Massif {
  x: number
  z: number
  rise: number
  radiusX: number
  radiusZ: number
  power: number
  tilt: number
}

function massifAt({ x, z, rise, radiusX, radiusZ, power, tilt }: Massif, px: number, pz: number) {
  const dz = (pz - z) / radiusZ
  const dx = (px - x) / radiusX + dz * tilt
  const radial = Math.sqrt(dx * dx + dz * dz)
  return rise * Math.pow(Math.max(0, 1 - radial), power)
}

function profileAt(points: readonly (readonly [number, number])[], z: number) {
  for (let i = 1; i < points.length; i += 1) {
    const [end, high] = points[i]
    if (z <= end) {
      const [start, low] = points[i - 1]
      return mix(low, high, Math.max(0, (z - start) / (end - start)))
    }
  }
  return points[points.length - 1][1]
}

export function createIsland(seed: number): Island {
  const random = seededRandom(seed)
  const noise = noiseForSeed(seed)
  const offset = (radius: number) => (random() * 2 - 1) * radius
  const coastPhase = random() * Math.PI * 2
  const coastCurve = random() * Math.PI * 2
  const broadPhase = random() * Math.PI * 2
  const scaleX = 64 + offset(7)
  const scaleZ = 55 + offset(4)
  const riverPhase = offset(0.8)
  const riverShift = offset(2.3)
  const riverFall = offset(2.2)
  const village = { x: 13 + offset(2), z: 17.5 + offset(2) }
  const massifs: Massif[] = [
    { x: -31 + offset(6), z: -22 + offset(5), rise: 43 + offset(6), radiusX: 35, radiusZ: 34, power: 1.13, tilt: -0.24 },
    { x: -17 + offset(4), z: -32 + offset(3), rise: 39 + offset(4), radiusX: 33, radiusZ: 30, power: 1.16, tilt: -0.35 },
    { x: 10 + offset(4), z: -32 + offset(5), rise: 38 + offset(7), radiusX: 33, radiusZ: 33, power: 1.17, tilt: 0.18 },
    { x: 31 + offset(7), z: -15 + offset(4), rise: 23 + offset(8), radiusX: 30, radiusZ: 39, power: 1.28, tilt: -0.23 },
    { x: -42 + offset(4), z: 4 + offset(4), rise: 22 + offset(6), radiusX: 29, radiusZ: 37, power: 1.42, tilt: -0.18 },
    { x: -27 + offset(4), z: 18 + offset(4), rise: 9 + offset(4), radiusX: 25, radiusZ: 24, power: 1.5, tilt: 0.15 },
    { x: 38 + offset(4), z: 15 + offset(4), rise: 11 + offset(4), radiusX: 31, radiusZ: 29, power: 1.8, tilt: -0.2 },
  ]

  function centerOfRiver(z: number) {
    return -7.7 + riverShift + 2.6 * Math.sin(z * 0.112 + riverPhase) + 1.12 * Math.sin(z * 0.228 + 1.27) + 0.004 * (z + 12) ** 2 * smooth(10, 50, z)
  }

  function coastDistance(x: number, z: number) {
    const px = (x + 2.5 + 0.11 * z) / scaleX
    const pz = (z + 1.7) / scaleZ
    const angle = Math.atan2(pz, px)
    const contour = 1
      + Math.sin(angle * 2 + broadPhase) * 0.087
      + Math.sin(angle * 5 + coastPhase) * 0.064
      + Math.cos(angle * 8 - coastCurve) * 0.039
      + Math.sin(angle * 13 + coastPhase) * 0.018
      + noise(x * 0.053, z * 0.053) * 0.038
    return contour - Math.hypot(px, pz)
  }

  function geology(x: number, z: number) {
    const distance = coastDistance(x, z)
    if (distance < -0.12) return Math.max(-16, -1.092 + (distance + 0.12) * 22)

    const broad = noise(x * 0.041 + 35, z * 0.041 + 12)
    const weathered = noise(x * 0.119 - 12, z * 0.119 + 8)
    const gravel = noise(x * 0.265 + 2, z * 0.265 - 23)
    const nudgeX = x + broad * 3.25 + weathered * 1.55
    const nudgeZ = z + noise(x * 0.05 - 21, z * 0.05 - 1) * 3 + gravel * 0.78
    let summit = 0
    let foothills = 0
    for (const massif of massifs) {
      const rock = massifAt(massif, nudgeX, nudgeZ)
      summit = Math.max(summit, rock)
      foothills += rock
    }
    const mountains = summit * 0.8 + foothills * 0.27

    const shoreRoll = smooth(-0.03, 0.23, distance)
    const mountainMask = smooth(5.0, 24, mountains)
    const striation = 1 - Math.abs(noise(x * 0.20 - z * 0.041 + broad * 0.7, z * 0.082 + x * 0.027))
    const fracture = 1 - Math.abs(noise(x * 0.335 + z * 0.046 + broad * 2.3, z * 0.204 - x * 0.082))
    const summitRoughness = smooth(15, 36, mountains)
    const ravines = (striation ** 3 - 0.33) * 4.7 + weathered * 2.3
      + gravel * (0.79 + summitRoughness * 1.56) + (fracture ** 3 - 0.42) * summitRoughness * 2.05
    const coastalCrag = smooth(0.025, 0.25, distance) * smooth(25, 58, Math.abs(x))
      * (4.8 + smooth(-20, 28, -z) * 2.6 + weathered * 1.12)
    let y = distance * 9.1 + shoreRoll * (1.55 + broad * 1.95 + weathered * 0.73 + gravel * 0.23)
    y += (mountains + ravines * mountainMask + coastalCrag) * smooth(0.005, 0.26, distance)

    const villageDistance = Math.hypot((x - village.x) / 15.5, (z - village.z) / 11.8)
    const villageSlope = 4.2 + (village.z - z) * 0.087 + (x - village.x) * 0.029
    y = mix(y, villageSlope + broad * 0.32 + weathered * 0.12, 1 - smooth(0.63, 1.32, villageDistance))

    return y
  }

  const fallStart = -7.5
  const fallEnd = -2.5
  let mouthZ = 38
  while (mouthZ < 64 && coastDistance(centerOfRiver(mouthZ), mouthZ) > -0.005) mouthZ += 0.5
  const outletZ = mouthZ + 7
  const sourceZ = -38
  const riverElevation = [
    [sourceZ, 23.0 + riverFall], [-31, 21.1 + riverFall], [-23, 19.2 + riverFall], [-13, 17.7 + riverFall],
    [fallStart, 16.4 + riverFall], [fallStart + 0.7, 15.7 + riverFall], [fallEnd - 0.7, 7.2],
    [fallEnd, 6.3], [4, 5.1], [13, 3.78], [21, 2.92], [29, 2.08],
    [mouthZ - 8, 1.05], [mouthZ - 4, 0.49], [mouthZ, 0.045], [outletZ, 0.025],
  ] as const
  const riverWidths = [
    [sourceZ, 1.34], [-30, 1.0], [-23, 1.36], [-14, 1.44], [fallStart, 2.28],
    [fallEnd, 2.65], [2, 3.8], [10, 2.3], [21, 2.6], [31, 2.5],
    [mouthZ - 4, 3.35], [mouthZ, 4.4], [outletZ, 5.5],
  ] as const

  function riverAt(z: number): RiverSample {
    return { x: centerOfRiver(z), y: profileAt(riverElevation, z), z, width: profileAt(riverWidths, z) }
  }

  function height(x: number, z: number) {
    const original = geology(x, z)
    if (z < sourceZ - 4 || z > outletZ) return original
    const center = centerOfRiver(z)
    const width = profileAt(riverWidths, z)
    const distance = Math.abs(x - center)
    const bankReach = width + (z > fallEnd ? 6.0 : 8.0)
    if (distance >= bankReach) return original

    const level = profileAt(riverElevation, z)
    const bank = smooth(0.69, 1.29, distance / width)
    const bedDepth = 0.62 + smooth(-3, 14, z) * 0.31 + smooth(34, outletZ, z) * 0.16
    let carved = level - bedDepth + bank * (1.05 + bedDepth)
    carved += noise(x * 0.43, z * 0.43) * 0.39 * bank
    const foundation = 1 - smooth(mouthZ - 10, mouthZ + 2, z)
    const raisedBank = Math.max(carved, mix(carved, original, 0.54 * bank))
    const naturalBank = Math.min(carved, original)
    carved = mix(naturalBank, raisedBank, foundation)
    const mouthMask = 1 - smooth(mouthZ + 1, outletZ, z)
    const sourceMask = smooth(sourceZ - 4, sourceZ, z)
    return mix(original, carved, (1 - smooth(width, bankReach, distance)) * mouthMask * sourceMask)
  }

  function slope(x: number, z: number) {
    const radius = 0.35
    return Math.hypot(height(x + radius, z) - height(x - radius, z), height(x, z + radius) - height(x, z - radius)) / (2 * radius)
  }

  const dockX = village.x + 8.1
  let dockZ = 34.0
  while (dockZ < 65 && height(dockX, dockZ) > 0.12) dockZ += 0.5
  const river: RiverSample[] = []
  for (let z = sourceZ; z < outletZ; z += 0.25) river.push(riverAt(z))
  river.push(riverAt(outletZ))

  return {
    seed,
    height,
    slope,
    riverAt,
    river,
    waterfall: { top: riverAt(fallStart), bottom: riverAt(fallEnd) },
    village,
    dock: { x: dockX, z: dockZ },
    peaks: massifs.slice(0, 4).map(({ x, z }) => ({ x, z, y: height(x, z) })).sort((a, b) => b.y - a.y),
  }
}
