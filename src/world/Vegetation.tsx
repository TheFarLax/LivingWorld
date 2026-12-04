import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import {
  BufferGeometry,
  Color,
  DoubleSide,
  FrontSide,
  Group,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedMesh,
  MeshDepthMaterial,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  RGBADepthPacking,
  Vector3,
} from 'three'
import type { EnvironmentRef } from '../simulation/environment'
import type { Quality } from '../simulation/store'
import { seededRandom } from './island'
import type { Island } from './island'
import { findPastures } from './Wildlife'

type Point = readonly [number, number, number]
type Form = 'fir' | 'pine' | 'larch' | 'birch' | 'grass' | 'flowers' | 'rock'
type Plant = {
  x: number
  y: number
  z: number
  sx: number
  sy: number
  sz: number
  yaw: number
  tilt: number
  tint: number
  ground?: Point
}
type Batch = { key: string; form: Form; plants: Plant[] }
type PlantUniforms = {
  foliageTime: { value: number }
  foliageWind: { value: number }
  foliageSnow: { value: number }
  foliageWet: { value: number }
}
type Shader = Parameters<MeshStandardMaterial['onBeforeCompile']>[0]

function clamp(value: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, value))
}

function ellipse(x: number, z: number, cx: number, cz: number, rx: number, rz: number) {
  return ((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2
}

function pathDistance(x: number, z: number, a: { x: number; z: number }, b: { x: number; z: number }) {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / Math.max(0.001, dx * dx + dz * dz))
  return Math.hypot(x - a.x - t * dx, z - a.z - t * dz)
}

class GeometryBuilder {
  private positions: number[] = []
  private colors: number[] = []

  triangle(a: Point, b: Point, c: Point, colorA: Color, colorB = colorA, colorC = colorA) {
    this.positions.push(...a, ...b, ...c)
    this.colors.push(colorA.r, colorA.g, colorA.b, colorB.r, colorB.g, colorB.b, colorC.r, colorC.g, colorC.b)
  }

  finish(normalBlend = 0) {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()

    if (normalBlend > 0) {
      const normal = geometry.getAttribute('normal')
      const sums = new Map<string, Vector3>()
      const keyAt = (i: number) => this.positions.slice(i * 3, i * 3 + 3).map((value) => Math.round(value * 5000)).join(',')
      const face = new Vector3()
      const keys = []
      for (let i = 0; i < normal.count; i++) {
        const key = keyAt(i)
        const sum = sums.get(key) ?? new Vector3()
        sum.add(face.fromBufferAttribute(normal, i))
        sums.set(key, sum)
        keys.push(key)
      }
      for (const sum of sums.values()) sum.normalize()
      for (let i = 0; i < normal.count; i++) {
        const shared = sums.get(keys[i])
        if (!shared) continue
        face.fromBufferAttribute(normal, i).lerp(shared, normalBlend).normalize()
        normal.setXYZ(i, face.x, face.y, face.z)
      }
    }

    return geometry
  }
}

function taperedBranch(
  builder: GeometryBuilder,
  base: Point,
  tip: Point,
  radius: number,
  tipRadius: number,
  sides: number,
  color: Color,
) {
  const direction = new Vector3(tip[0] - base[0], tip[1] - base[1], tip[2] - base[2]).normalize()
  const right = new Vector3(0, 0, 1).cross(direction).normalize()
  const forward = right.clone().cross(direction).normalize()
  const ringPoint = (center: Point, t: number, r: number): Point => [
    center[0] + r * (right.x * Math.cos(t) + forward.x * Math.sin(t)),
    center[1] + r * (right.y * Math.cos(t) + forward.y * Math.sin(t)),
    center[2] + r * (right.z * Math.cos(t) + forward.z * Math.sin(t)),
  ]

  for (let i = 0; i < sides; i++) {
    const a = i * Math.PI * 2 / sides
    const b = (i + 1) * Math.PI * 2 / sides
    const baseA = ringPoint(base, a, radius)
    const baseB = ringPoint(base, b, radius)
    const tipA = ringPoint(tip, a, tipRadius)
    const tipB = ringPoint(tip, b, tipRadius)
    const bark = color.clone().multiplyScalar(0.68 + (i % 3) * 0.17)
    builder.triangle(baseA, tipA, baseB, bark)
    builder.triangle(baseB, tipA, tipB, bark)
  }
}

function conifer(form: 'fir' | 'pine' | 'larch', quality: Quality) {
  const builder = new GeometryBuilder()
  const random = seededRandom({ fir: 3211, pine: 765011, larch: 39613 }[form])
  const detail = quality === 'high' ? 13 : quality === 'medium' ? 10 : 7
  const layers = form === 'pine' ? 5 : quality === 'low' ? 5 : 7
  const base = new Color({ fir: '#264f32', pine: '#254e43', larch: '#4e7031' }[form])
  const tip = new Color({ fir: '#6f943e', pine: '#5f9172', larch: '#a3a64a' }[form])
  const shadow = new Color({ fir: '#203b2b', pine: '#19382f', larch: '#40522a' }[form])
  const bark = new Color('#775339')
  const leanX = (random() - 0.5) * 0.44
  const leanZ = (random() - 0.5) * 0.37
  const bottom = form === 'pine' ? 1.27 : 0.64

  taperedBranch(builder, [0, -0.06, 0], [leanX, 5.5, leanZ], 0.14, 0.035, 7, bark)
  if (quality !== 'low') {
    for (let i = 0; i < 4; i++) {
      const azimuth = i * 2.4
      taperedBranch(
        builder,
        [0, 0.19, 0],
        [Math.cos(azimuth) * 0.39, -0.055, Math.sin(azimuth) * 0.39],
        0.075,
        0.023,
        4,
        bark,
      )
    }
  }

  for (let layer = 0; layer < layers; layer++) {
    const progress = layer / layers
    const radius = (form === 'pine' ? 1.53 : 1.5) * (1 - progress) ** (form === 'larch' ? 0.63 : 0.88)
    const height = bottom + progress * (form === 'pine' ? 3.76 : 4.43)
    const crownHeight = 0.98 + progress * 0.12
    const phase = random() * Math.PI * 2
    const centerX = leanX * progress
    const centerZ = leanZ * progress
    const ring = []
    const shoulder = []
    const underside: Point = [centerX, height - 0.16, centerZ]
    for (let side = 0; side < detail; side++) {
      const angle = phase + (side / detail) * Math.PI * 2 + (random() - 0.5) * 0.18
      const bough = 0.72 + random() * 0.36 + (side % 2) * 0.2
      const localRadius = radius * bough
      const x = Math.cos(angle)
      const z = Math.sin(angle)
      const drop = radius * (random() * 0.31 - 0.16)
      ring.push([centerX + x * localRadius, height + drop, centerZ + z * localRadius] as Point)
      shoulder.push([
        centerX + x * localRadius * 0.55,
        height + crownHeight * (0.44 + random() * 0.32),
        centerZ + z * localRadius * 0.55,
      ] as Point)
    }
    const peak: Point = [centerX + leanX * 0.09, height + crownHeight, centerZ + leanZ * 0.09]
    for (let side = 0; side < detail; side++) {
      const next = (side + 1) % detail
      const shade = base.clone().lerp(tip, 0.1 + random() * 0.34)
      const shoot = tip.clone().multiplyScalar(0.76 + random() * 0.42)
      builder.triangle(underside, ring[side], ring[next], shadow, shade, shadow)
      builder.triangle(ring[side], shoulder[side], ring[next], shade, shade, shoot)
      builder.triangle(ring[next], shoulder[side], shoulder[next], shoot, shade, shoot)
      builder.triangle(shoulder[side], peak, shoulder[next], shoot, shade, shade)
      if (quality === 'high' && side % 2 === 0 && layer < layers - 1) {
        const a = ring[side]
        const b = shoulder[side]
        const angle = phase + (side / detail) * Math.PI * 2 + 0.56
        const outward: Point = [a[0] + Math.cos(angle) * radius * 0.26, a[1] + 0.1, a[2] + Math.sin(angle) * radius * 0.26]
        builder.triangle(a, b, outward, shade, shoot, shoot)
      }
    }
  }
  return builder.finish()
}

function roundedCluster(
  builder: GeometryBuilder,
  source: BufferGeometry,
  center: Point,
  radii: Point,
  phase: number,
  color: Color,
  treatment: 'leaves' | 'stone',
) {
  const position = source.getAttribute('position')
  const point = (i: number): Point => {
    const x = position.getX(i)
    const y = position.getY(i)
    const z = position.getZ(i)
    const roughness = treatment === 'leaves' ? 0.14 : 0.25
    const amplitude = 1 + Math.sin(x * 19 + y * 12 - z * 9 + phase) * roughness
    return [
      center[0] + (x * Math.cos(phase) - z * Math.sin(phase)) * radii[0] * amplitude,
      center[1] + y * radii[1] * amplitude,
      center[2] + (x * Math.sin(phase) + z * Math.cos(phase)) * radii[2] * amplitude,
    ]
  }
  for (let i = 0; i < position.count; i += 3) {
    const y = (position.getY(i) + position.getY(i + 1) + position.getY(i + 2)) / 3
    const variation = Math.sin(position.getX(i) * 7.9 + position.getZ(i) * 3.16 + phase) * 0.16
    const shade = color.clone().multiplyScalar(0.94 + y * 0.34 + variation)
    builder.triangle(point(i), point(i + 1), point(i + 2), shade)
  }
}

function birch(quality: Quality) {
  const builder = new GeometryBuilder()
  const random = seededRandom(4368)
  const bark = new Color('#b19a72')
  const leaves = new Color('#769548')
  const source = new IcosahedronGeometry(1, quality === 'high' ? 1 : 0)
  taperedBranch(builder, [0, -0.08, 0], [-0.19, 4.25, 0.15], 0.13, 0.034, 6, bark)
  const branches = quality === 'low' ? 5 : 8
  for (let i = 0; i < branches; i++) {
    const angle = i * 2.399 + 0.13
    const reach = (1 - i / branches) * 1.36 + 0.23
    const altitude = 3.35 + i * 0.22 + random() * 0.52
    const center: Point = [Math.cos(angle) * reach, altitude, Math.sin(angle) * reach]
    taperedBranch(builder, [-0.11, altitude - 1.58, 0.07], center, 0.061, 0.015, 5, bark)
    const shade = leaves.clone().lerp(new Color('#a2a44a'), random() * 0.34).multiplyScalar(0.78 + random() * 0.42)
    roundedCluster(builder, source, center, [0.83 + random() * 0.34, 0.75 + random() * 0.51, 0.77 + random() * 0.43], angle, shade, 'leaves')
  }

  source.dispose()
  return builder.finish(0.73)
}

function grass(quality: Quality) {
  const builder = new GeometryBuilder()
  const random = seededRandom(64261)
  const base = new Color('#496739')
  const middle = new Color('#6f8e3b')
  const light = new Color('#9cad53')
  const blades = quality === 'high' ? 7 : quality === 'medium' ? 5 : 4
  for (let i = 0; i < blades; i++) {
    const angle = i * 2.399
    const x = Math.cos(angle)
    const z = Math.sin(angle)
    const start = 0.07 + random() * 0.17
    const width = 0.046 + random() * 0.047
    const height = 0.27 + random() * 0.66
    const bend = 0.14 + random() * 0.33
    const left: Point = [x * start - z * width, -0.055, z * start + x * width]
    const right: Point = [x * start + z * width, -0.055, z * start - x * width]
    const midLeft: Point = [x * (start + bend * 0.37) - z * width * 0.57, height * 0.54, z * (start + bend * 0.37) + x * width * 0.57]
    const midRight: Point = [x * (start + bend * 0.37) + z * width * 0.57, height * 0.54, z * (start + bend * 0.37) - x * width * 0.57]
    const tip: Point = [x * (start + bend), height, z * (start + bend)]
    builder.triangle(left, right, midLeft, base, base, middle)
    builder.triangle(midLeft, right, midRight, middle, base, middle)
    builder.triangle(midLeft, midRight, tip, middle, middle, light)
  }
  return builder.finish()
}

function flowers() {
  const builder = new GeometryBuilder()
  const random = seededRandom(5412)
  const stem = new Color('#70864b')
  const petals = [new Color('#f4d988'), new Color('#f4e4bd'), new Color('#b6a5cc'), new Color('#e8bb57')]
  const centerColor = new Color('#c98a31')
  for (let i = 0; i < 6; i++) {
    const angle = i * 2.399
    const spread = 0.15 + random() * 0.3
    const x = Math.sin(angle) * spread
    const z = Math.cos(angle) * spread
    const y = 0.31 + random() * 0.55
    const flower: Point = [x, y, z]
    const petalColor = petals[i % petals.length]
    taperedBranch(builder, [x * 0.46, -0.06, z * 0.46], flower, 0.016, 0.008, 3, stem)
    for (let j = 0; j < 5; j++) {
      const azimuth = j * Math.PI * 2 / 5 + angle
      const px = Math.cos(azimuth)
      const pz = Math.sin(azimuth)
      const radius = 0.095 + random() * 0.04
      const a: Point = [x + px * 0.04 - pz * 0.029, y + 0.015, z + pz * 0.04 + px * 0.029]
      const b: Point = [x + px * 0.04 + pz * 0.029, y + 0.015, z + pz * 0.04 - px * 0.029]
      const tip: Point = [x + px * radius, y + 0.035, z + pz * radius]
      builder.triangle(flower, a, b, centerColor, petalColor, petalColor)
      builder.triangle(a, tip, b, petalColor)
    }
  }
  return builder.finish()
}

function rock(quality: Quality) {
  const builder = new GeometryBuilder()
  const source = new IcosahedronGeometry(1, quality === 'high' ? 2 : quality === 'medium' ? 1 : 0)
  const chip = new IcosahedronGeometry(1, quality === 'high' ? 1 : 0)
  roundedCluster(builder, source, [0, -0.19, 0], [1.1, 0.82, 0.85], 2.71, new Color('#7e7d6e'), 'stone')
  roundedCluster(builder, chip, [0.43, -0.39, 0.24], [0.57, 0.54, 0.49], 1.07, new Color('#6c7767'), 'stone')
  source.dispose()
  chip.dispose()
  return builder.finish()
}

function createBatches(island: Island, quality: Quality) {
  const random = seededRandom(island.seed ^ 0x51d3fae)
  const batches = new Map<string, Batch>()
  const medium = quality !== 'low'
  const high = quality === 'high'
  const village = island.village
  const dockPathStart = { x: village.x + 2.37, z: village.z + 9.67 }
  const dockPathBend = {
    x: village.x + (island.dock.x - village.x) * 0.64 + 2,
    z: village.z + (island.dock.z - 4 - village.z) * 0.61,
  }
  const dockPathEnd = { x: island.dock.x, z: island.dock.z - 4 }
  const distanceFromDockTrail = (x: number, z: number) => Math.min(
    pathDistance(x, z, dockPathStart, dockPathBend),
    pathDistance(x, z, dockPathBend, dockPathEnd),
  )
  const seedPhase = random() * 30
  const pastures = findPastures(island).slice(0, high ? 9 : medium ? 6 : 3)
  const clearings = pastures.slice(0, 3)

  const enqueue = (form: Form, x: number, y: number, z: number, sx: number, sy: number, sz: number, ground?: Point) => {
    const cellSize = form === 'grass' || form === 'flowers' ? 32 : 43
    const key = `${form}:${Math.floor((x + 80) / cellSize)}:${Math.floor((z + 80) / cellSize)}`
    const existing = batches.get(key)
    const plant = {
      x, y, z, sx, sy, sz,
      yaw: random() * Math.PI * 2,
      tilt: (random() - 0.5) * (form === 'rock' ? 0.36 : 0.1),
      tint: 0.77 + random() * 0.34,
      ground,
    }
    if (existing) existing.plants.push(plant)
    else batches.set(key, { key, form, plants: [plant] })
  }

  const riverDistance = (x: number, z: number) => {
    if (z < -39 || z > 58) return Infinity
    const river = island.riverAt(z)
    return Math.abs(x - river.x) - river.width
  }

  const trees = seededRandom(island.seed ^ 0x239beef)
  for (let iz = -56; iz <= 51; iz += 1.64) {
    for (let ix = -70; ix <= 69; ix += 1.64) {
      const x = ix + (trees() - 0.5) * 1.95
      const z = iz + (trees() - 0.5) * 1.95
      const height = island.height(x, z)
      const chance = trees()
      const aspect = trees()
      const size = trees()
      const leave = trees()
      if (height < 1.9 || height > 35 || island.slope(x, z) > 1.13) continue
      if (ellipse(x, z, village.x, village.z, 14, 11) < 1) continue
      if (ellipse(x, z, island.dock.x, island.dock.z, 6, 6) < 1 || distanceFromDockTrail(x, z) < 1.23) continue
      const river = riverDistance(x, z)
      if (river < 1.65 || clearings.some((pasture) => (x - pasture.x) ** 2 + (z - pasture.z) ** 2 < 2.25)) continue

      const woodsA = 1 - ellipse(x, z, -31, 1, 35, 37)
      const woodsB = 1 - ellipse(x, z, 31, -13, 26, 39)
      const coastPines = 1 - ellipse(x, z, 34, 29, 23, 16)
      const frontMeadow = ellipse(x, z, -15, 31, 22, 14)
      const layeredNoise = 0.13 * Math.sin(x * 0.27 + z * 0.17 + seedPhase)
        + 0.12 * Math.cos(z * 0.43 - x * 0.13 - seedPhase)
        + 0.09 * Math.sin(x * 0.78) * Math.cos(z * 0.42 + seedPhase)
      const shelter = Math.max(woodsA, woodsB, coastPines * 0.95, 0)
      const isBirch = medium && aspect > 0.72 && height < 15 && z > -15
      const elevation = clamp((37 - height) / 11)
      const meadows = clamp(0.17 + frontMeadow * 0.8)
      const density = clamp(0.105 + shelter * 1.12 + layeredNoise) * elevation * meadows
      if (chance > density * (high ? 0.97 : medium ? 0.83 : 0.59)) continue
      if (leave < 0.1 && river < 3.5) continue

      const kind = isBirch ? 'birch' : aspect < 0.47 ? 'fir' : aspect < 0.83 ? 'pine' : 'larch'
      const maturity = 0.39 + size ** 1.1 * 0.5 + Math.max(0, shelter) * 0.32
      const spread = maturity * (0.78 + aspect * 0.44)
      enqueue(kind, x, height - 0.07, z, spread, maturity * (1.09 - (1 - elevation) * 0.36), spread * 0.91)
    }
  }

  const grassRandom = seededRandom(island.seed ^ 0x3a45214)
  const grassCount = high ? 14300 : medium ? 7100 : 2650
  for (let i = 0; i < grassCount; i++) {
    const sampleX = (grassRandom() - 0.5) * 129
    const sampleZ = (grassRandom() - 0.5) * 97
    const x = i % 3 === 0 ? sampleX * 0.47 - 4 : sampleX
    const z = i % 3 === 0 ? sampleZ * 0.37 + 23 : sampleZ
    const y = island.height(x, z)
    if (y < 1.38 || y > 28 || island.slope(x, z) > 0.65 || riverDistance(x, z) < 0.19) continue
    const villageDistance = ellipse(x, z, village.x, village.z, 10, 8)
    if (villageDistance < 0.53 || ellipse(x, z, island.dock.x, island.dock.z, 5, 4) < 1 || distanceFromDockTrail(x, z) < 0.63) continue
    const patch = Math.sin(x * 0.73 + seedPhase) * Math.sin(z * 0.49)
    const fine = Math.cos(z * 1.07 + x * 1.05 - seedPhase)
    if (patch * 0.49 + fine * 0.24 + grassRandom() * 0.62 < 0.12) continue
    const tall = grassRandom()
    const bright = z > 11 && y < 16 && grassRandom() < (patch > 0.46 ? 0.095 : 0.015)
    const scale = 0.58 + tall * 0.83
    enqueue(bright ? 'flowers' : 'grass', x, y - 0.032, z, scale, scale * 0.87, scale)
  }

  for (const pasture of pastures) {
    const numberOfBunches = 4 + Math.floor(grassRandom() * 3)
    for (let i = 0; i < numberOfBunches; i++) {
      const angle = 2.399 * i + grassRandom() * 0.3
      const radius = 0.42 + grassRandom() * 0.86
      const x = pasture.x + Math.cos(angle) * radius
      const z = pasture.z + Math.sin(angle) * radius
      const y = island.height(x, z)
      if (y < 1.2 || riverDistance(x, z) < 0.16) continue
      const scale = 0.65 + grassRandom() * 0.53
      enqueue('flowers', x, y - 0.035, z, scale, scale, scale)
    }
  }

  const stones = seededRandom(island.seed ^ 0xc29120)
  const rockCount = high ? 720 : medium ? 390 : 280
  for (let i = 0; i < rockCount; i++) {
    const x = (stones() - 0.5) * 130
    const z = (stones() - 0.5) * 104
    const y = island.height(x, z)
    const size = stones()
    const chance = stones()
    if (y < -0.29 || y > 38 || riverDistance(x, z) < 0.45 + size * 0.6) continue
    if (ellipse(x, z, village.x, village.z, 12, 9) < 1 || ellipse(x, z, island.dock.x, island.dock.z, 5, 5) < 1) continue
    const slope = island.slope(x, z)
    const coast = y < 2.1
    if (!coast && chance > 0.11 + Math.min(0.24, slope * 0.23)) continue
    const scale = 0.39 + size ** 2.5 * (coast ? 2.27 : 1.78)
    const halfStep = 0.62
    const ground: Point = [
      island.height(x - halfStep, z) - island.height(x + halfStep, z),
      2 * halfStep,
      island.height(x, z - halfStep) - island.height(x, z + halfStep),
    ]
    const inset = scale * (0.14 + clamp(slope * 0.12, 0, 0.23))
    enqueue('rock', x, y - inset, z, scale * 1.25, scale * 0.88, scale, ground)
  }

  return Array.from(batches.values())
}

function deform(shader: Shader, uniforms: PlantUniforms, flexibility: number) {
  Object.assign(shader.uniforms, uniforms)
  shader.vertexShader = `
    uniform float foliageTime;
    uniform float foliageWind;
    varying vec3 vFoliagePoint;
  ` + shader.vertexShader
  shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    vFoliagePoint = position;
    #ifdef USE_INSTANCING
      vec3 plantOrigin = instanceMatrix[3].xyz;
      float broadGust = sin(plantOrigin.x * 0.13 + plantOrigin.z * 0.17 - foliageTime * 1.19);
      float flicker = sin(plantOrigin.z * 0.48 - plantOrigin.x * 0.42 + foliageTime * 2.25 + position.y);
      float weight = pow(max(position.y, 0.0), 1.41) * ${flexibility.toFixed(4)};
      float wind = foliageWind * weight;
      transformed.x += wind * (0.52 + broadGust * 0.43 + flicker * 0.15);
      transformed.z += wind * (broadGust * 0.22 - 0.21 + flicker * 0.11);
    #endif
  `)
}

function plantMaterial(form: Form, uniforms: PlantUniforms) {
  const blade = form === 'grass' || form === 'flowers'
  const stone = form === 'rock'
  const flexibility = blade ? 0.37 : stone ? 0 : 0.029
  const material = new MeshStandardMaterial({
    vertexColors: true,
    roughness: stone ? 0.96 : 0.86,
    side: blade ? DoubleSide : FrontSide,
  })
  material.customProgramCacheKey = () => `vegetation-${blade}-${stone}`
  material.onBeforeCompile = (shader) => {
    deform(shader, uniforms, flexibility)
    shader.fragmentShader = `
      uniform float foliageSnow;
      uniform float foliageWet;
      varying vec3 vFoliagePoint;
    ` + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float heightMask = smoothstep(${blade ? '0.36, 0.79' : stone ? '-0.19, 0.34' : '0.8, 4.3'}, vFoliagePoint.y);
      float flakeMask = 0.7 + 0.3 * sin(vFoliagePoint.x * 11.0 + vFoliagePoint.y * 13.0 - vFoliagePoint.z * 16.0);
      diffuseColor.rgb *= 1.0 - foliageWet * 0.2;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.8, 0.83), foliageSnow * heightMask * flakeMask * 0.91);
    `)
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor *= 1.0 - foliageWet * 0.29;
    `)
  }

  const depthMaterial = blade ? undefined : new MeshDepthMaterial({ depthPacking: RGBADepthPacking })
  if (depthMaterial) {
    depthMaterial.customProgramCacheKey = () => `vegetation-depth-${stone}`
    depthMaterial.onBeforeCompile = (shader) => deform(shader, uniforms, flexibility)
  }

  return { material, depthMaterial }
}

function PlantBatch({
  batch,
  geometry,
  material,
  depthMaterial,
  quality,
}: {
  batch: Batch
  geometry: BufferGeometry
  material: MeshStandardMaterial
  depthMaterial?: MeshDepthMaterial
  quality: Quality
}) {
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const transform = new Object3D()
    const shade = new Color()
    const alignment = new Quaternion()
    const up = new Vector3(0, 1, 0)
    const normal = new Vector3()
    batch.plants.forEach((plant, i) => {
      transform.position.set(plant.x, plant.y, plant.z)
      transform.scale.set(plant.sx, plant.sy, plant.sz)
      transform.rotation.set(plant.tilt, plant.yaw, plant.tilt * 0.27)
      if (plant.ground) {
        normal.set(...plant.ground).normalize()
        alignment.setFromUnitVectors(up, normal)
        transform.quaternion.premultiply(alignment)
      }
      transform.updateMatrix()
      mesh.setMatrixAt(i, transform.matrix)
      shade.setRGB(plant.tint * 1.03, plant.tint, plant.tint * 0.94)
      mesh.setColorAt(i, shade)
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
    if (mesh.boundingSphere) mesh.boundingSphere.radius += 1.5
  }, [batch])

  const castsShadow = quality !== 'low' && batch.form !== 'grass' && batch.form !== 'flowers'
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, batch.plants.length]}
      userData={{ form: batch.form }}
      receiveShadow={quality !== 'low'}
      castShadow={castsShadow}
      customDepthMaterial={depthMaterial}
    />
  )
}

function plantGeometries(quality: Quality) {
  return {
    fir: conifer('fir', quality),
    pine: conifer('pine', quality),
    larch: conifer('larch', quality),
    birch: birch(quality),
    grass: grass(quality),
    flowers: flowers(),
    rock: rock(quality),
  }
}

export function Vegetation({ island, quality, env }: { island: Island; quality: Quality; env: EnvironmentRef }) {
  const group = useRef<Group>(null)
  const lodElapsed = useRef(0.4)
  const uniforms = useMemo<PlantUniforms>(() => ({
    foliageTime: { value: 0 },
    foliageWind: { value: 0.3 },
    foliageSnow: { value: 0 },
    foliageWet: { value: 0 },
  }), [])

  const materials = useMemo(() => ({
    fir: plantMaterial('fir', uniforms),
    pine: plantMaterial('pine', uniforms),
    larch: plantMaterial('larch', uniforms),
    birch: plantMaterial('birch', uniforms),
    grass: plantMaterial('grass', uniforms),
    flowers: plantMaterial('flowers', uniforms),
    rock: plantMaterial('rock', uniforms),
  }), [uniforms])

  const geometries = useMemo(() => plantGeometries(quality), [quality])
  const distant = useMemo(() => quality === 'low' ? null : plantGeometries('low'), [quality])

  const batches = useMemo(() => createBatches(island, quality), [island, quality])

  useLayoutEffect(() => () => {
    Object.values(geometries).forEach((geometry) => geometry.dispose())
    if (distant) Object.values(distant).forEach((geometry) => geometry.dispose())
  }, [geometries, distant])

  useLayoutEffect(() => () => {
    Object.values(materials).forEach(({ material, depthMaterial }) => {
      material.dispose()
      depthMaterial?.dispose()
    })
  }, [materials])

  useFrame(({ camera }, delta) => {
    const { elapsed, wind, snow, wet } = env.current
    uniforms.foliageTime.value = elapsed
    uniforms.foliageWind.value = 0.1 + wind * 0.9
    uniforms.foliageSnow.value = snow
    uniforms.foliageWet.value = wet

    if (!distant || !group.current) return
    lodElapsed.current += delta
    if (lodElapsed.current < 0.33) return
    lodElapsed.current = 0
    const switchDistance = quality === 'high' ? 193 : 132
    for (const child of group.current.children as InstancedMesh[]) {
      const form: Form = child.userData.form
      const center = child.boundingSphere?.center
      if (!center || form === 'flowers') continue
      const distance = camera.position.distanceTo(center)
      const isDistant = child.geometry === distant[form]
      if (isDistant && distance < switchDistance - 8) child.geometry = geometries[form]
      if (!isDistant && distance > switchDistance + 8) child.geometry = distant[form]
    }
  })

  return (
    <group ref={group}>
      {batches.map((batch) => (
        <PlantBatch
          key={batch.key}
          batch={batch}
          geometry={geometries[batch.form]}
          quality={quality}
          {...materials[batch.form]}
        />
      ))}
    </group>
  )
}
