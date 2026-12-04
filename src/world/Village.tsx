import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DodecahedronGeometry, DoubleSide,
  ExtrudeGeometry, Float32BufferAttribute, Group, InstancedMesh, MathUtils, Mesh,
  MeshStandardMaterial, Object3D, PointLight, Quaternion, Shape, Vector3,
} from 'three'
import type { Material } from 'three'
import type { EnvironmentRef } from '../simulation/environment'
import type { Quality } from '../simulation/store'
import type { Island } from './island'

type Waypoint = { x: number; z: number }
type Place = { x: number; y: number; z: number; angle: number }
type Part = { position: Vector3; size: Vector3; rotation: Quaternion; color: Color }
type Piece = (x: number, y: number, z: number, w: number, h: number, d: number, color: string, rx?: number, ry?: number, rz?: number) => void

type Layout = {
  timber: Part[]; stone: Part[]; posts: Part[]; windows: Part[]; gables: Part[]; shingles: Part[]
  paths: BufferGeometry; cabinDoors: Waypoint[]; villageRoute: Waypoint[]; riverRoute: Waypoint[]
  boats: Place[]; fire: Place; smoke: Vector3[]; lantern: Vector3[]
  bridge: { left: number; right: number; z: number; deck: (t: number) => number }
}

const wood = ['#68402c', '#794f35', '#83583e', '#8a5c3e', '#986641', '#a67549', '#76543a']
const trim = '#49342c'
const slate = ['#324246', '#3c4e50', '#405251', '#48585a', '#526063', '#526566']
const moss = ['#3e4b3d', '#475541', '#515d45', '#596348', '#59694b', '#586147']
const clay = ['#66382d', '#784236', '#834c3d', '#935645', '#864b39', '#a06049']
const stoneColors = ['#64615a', '#777167', '#8c8170', '#9b8d78', '#505452']

function rng(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function buildLayout(island: Island): Layout {
  const random = rng(island.seed ^ 0xaff432e)
  const choose = (palette: string[]) => palette[Math.floor(random() * palette.length)]
  const timber: Part[] = []
  const stone: Part[] = []
  const posts: Part[] = []
  const windows: Part[] = []
  const gables: Part[] = []
  const shingles: Part[] = []
  const cabinDoors: Waypoint[] = []
  const boats: Place[] = []
  const smoke: Vector3[] = []
  const lantern: Vector3[] = []
  const placement = new Object3D()

  function piece(batch: Part[], place: Place): Piece {
    const parent = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), place.angle)
    return (x, y, z, w, h, d, color, rx = 0, ry = 0, rz = 0) => {
      placement.rotation.set(rx, ry, rz)
      batch.push({
        position: new Vector3(x, y, z).applyQuaternion(parent).add(new Vector3(place.x, place.y, place.z)),
        size: new Vector3(w, h, d),
        rotation: parent.clone().multiply(placement.quaternion),
        color: new Color(color),
      })
    }
  }

  const addTimber = piece(timber, { x: 0, y: 0, z: 0, angle: 0 })
  const addStone = piece(stone, { x: 0, y: 0, z: 0, angle: 0 })
  const addPost = piece(posts, { x: 0, y: 0, z: 0, angle: 0 })
  const addWindow = piece(windows, { x: 0, y: 0, z: 0, angle: 0 })

  const center = island.village
  const cabinSpecs = [
    { dx: 0.6, dz: -1.5, w: 6.1, d: 5.6, angle: -.21, roof: clay },
    { dx: 7.5, dz: 3.4, w: 4.7, d: 4.3, angle: -.46, roof: slate },
    { dx: -6.7, dz: 3.1, w: 4.6, d: 4.4, angle: .18, roof: moss },
    { dx: 6.9, dz: -5.1, w: 4.4, d: 4.2, angle: -.4, roof: moss },
    { dx: -5.7, dz: -6.4, w: 4.0, d: 4.1, angle: .35, roof: slate },
  ]

  for (const [index, cabin] of cabinSpecs.entries()) {
    const { w, d, angle, roof } = cabin
    const x = center.x + cabin.dx
    const z = center.z + cabin.dz
    const foot = [ [-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2] ]
    const measured = foot.map(([u, v]) => island.height(x + Math.cos(angle) * u + Math.sin(angle) * v, z - Math.sin(angle) * u + Math.cos(angle) * v))
    const y = Math.max(...measured, island.height(x, z)) + .27
    const place = { x, z, y, angle }
    const box = piece(timber, place)
    const masonry = piece(stone, place)
    const glass = piece(windows, place)
    const gable = piece(gables, place)
    const tile = piece(shingles, place)
    const wall = index === 0 ? 3.02 : 2.56
    const peak = index === 0 ? 1.96 : 1.58
    const lean = Math.atan2(peak, w * .5)
    const eave = .34
    const eaveLength = Math.hypot(w * .5 + eave, (w * .5 + eave) * Math.tan(lean))
    const panelCenter = (w * .5 + eave) * .5

    for (const [corner, [u, v]] of foot.entries()) {
      const lift = y - measured[corner]
      masonry(u * .88, -.54 * lift, v * .84, .77, lift * 1.24, .73, choose(stoneColors), 0, random() * 5)
      box(u * .98, wall * .5, v * .98, .18, wall + .07, .18, trim)
    }
    box(0, -.07, 0, w + .07, .24, d + .09, trim)
    box(0, wall * .5, 0, w - .09, wall, d - .09, '#6f472f')
    for (let j = .17; j < wall; j += .245) {
      box(0, j, d * .5, w, .216, .12, choose(wood))
      box(0, j, -d * .5, w, .216, .12, choose(wood))
      box(w * .5, j, 0, .12, .216, d, choose(wood))
      box(-w * .5, j, 0, .12, .216, d, choose(wood))
    }
    gable(0, wall - .02, 0, w + .02, peak, d + .13, '#865b3e')
    for (const face of [-1, 1]) {
      const front = face * (d * .5 + .075)
      for (let j = .29; j < peak - .12; j += .241) {
        box(0, wall + j, front, w * (1 - j / peak) - .07, .199, .085, choose(wood))
      }
      box(0, wall + .03, front * 1.011, w + .08, .12, .14, trim)
      box(0, wall + .56, front * 1.012, .63, .55, .08, '#4b382d')
      glass(0, wall + .56, front * 1.023, .41, .34, .045, '#f0a357')
      box(0, wall + .56, front * 1.029, .041, .35, .055, '#e5bc82')
    }

    for (const side of [-1, 1]) {
      const tilt = -side * lean
      const panels = 6
      box(side * panelCenter, wall + peak - panelCenter * Math.tan(lean) + .05, 0, eaveLength, .13, d + .77, roof[0], 0, 0, tilt)
      for (let row = 0; row < panels; row++) {
        const run = (row + .51) * (w * .5 + eave) / panels
        const columns = Math.ceil((d + .7) / .46)
        const step = (d + .7) / columns
        for (let j = 0; j < columns; j++) {
          const offset = (row % 2 ? .205 : 0) * (j > 0 && j < columns - 1 ? 1 : 0)
          const local = (j - (columns - 1) * .5) * step + offset
          tile(side * run, wall + peak - run * Math.tan(lean) + .132, local, eaveLength / panels * 1.09, .09, step * .9, choose(roof), 0, 0, tilt)
        }
      }
      for (const v of [-1, 1]) {
        box(side * panelCenter, wall + peak - panelCenter * Math.tan(lean) + .065, v * (d * .5 + .39), eaveLength + .09, .19, .105, '#302e27', 0, 0, tilt)
      }
      box(side * (w * .5 + eave), wall - eave * Math.tan(lean) + .04, 0, .105, .19, d + .84, '#363329')
    }
    tile(0, wall + peak + .145, 0, .225, .166, d + .87, roof[0])

    const frontZ = d * .5 + .075
    box(0, 1.027, frontZ, 1.01, 2.05, .13, '#4a3325')
    box(0, .997, frontZ + .08, .81, 1.9, .075, '#a56946')
    for (const offset of [-.25, -.09, .07, .23]) box(offset, .99, frontZ + .123, .018, 1.79, .016, '#654932')
    box(0, 1.47, frontZ + .134, .425, .423, .037, trim)
    glass(0, 1.47, frontZ + .16, .319, .32, .037, '#ffd194')
    box(.28, .994, frontZ + .146, .08, .08, .095, '#cf9958')

    function framedWindow(u: number, v: number, turn: number, size: number, h: number) {
      const normalX = Math.sin(turn)
      const normalZ = Math.cos(turn)
      box(u, h, v, size + .16, size + .16, .09, '#453427', 0, turn)
      glass(u + normalX * .067, h, v + normalZ * .067, size, size, .047, '#ffc081', 0, turn)
      box(u + normalX * .108, h, v + normalZ * .108, size * .05, size, .061, '#dcae76', 0, turn)
      box(u + normalX * .11, h, v + normalZ * .11, size, size * .05, .061, '#dcae76', 0, turn)
      box(u + normalX * .05, h - .5 * size - .072, v + normalZ * .05, size + .32, .12, .25, '#ab8961', 0, turn)
    }

    framedWindow(-w * .27, frontZ + .027, 0, .81, 1.56)
    framedWindow(w * .27, frontZ + .027, 0, .81, 1.56)
    framedWindow(w * .5 + .105, .43, Math.PI * .5, .79, 1.6)
    framedWindow(-w * .5 - .105, -.3, -Math.PI * .5, .79, 1.6)
    framedWindow(w * .18, -frontZ - .027, Math.PI, .73, 1.58)

    const porchWidth = index === 0 ? w * .88 : w * .62
    for (let u = -porchWidth * .5; u <= porchWidth * .5; u += .18) {
      box(u, -.05, frontZ + .59, .167, .13, 1.43, choose(wood))
    }
    for (const side of [-1, 1]) {
      box(side * porchWidth * .49, -.4, frontZ + 1.02, .18, .82, .16, trim)
      if (index === 0) {
        box(side * porchWidth * .49, 1.16, frontZ + 1.12, .16, 2.35, .17, trim)
        box(side * porchWidth * .49, .66, frontZ + .6, .1, .1, 1.25, choose(wood))
      }
      box(side * 1.11, 2.16, frontZ + .22, .105, .17, .18, '#382c24')
      glass(side * 1.11, 2.02, frontZ + .298, .115, .18, .13, '#ffc27f')
      box(side * 1.11, 1.906, frontZ + .298, .15, .05, .155, '#382c24')
    }
    if (index === 0) {
      for (let u = -porchWidth * .53; u <= porchWidth * .54; u += .25) {
        tile(u, 2.42, frontZ + .61, .245, .12, 1.49, choose(roof), .16)
      }
      box(0, 2.305, frontZ + 1.22, porchWidth * 1.09, .157, .137, trim)
    }
    for (let step = 0; step < 3; step++) {
      box(0, -.17 - step * .155, frontZ + 1.29 + step * .236, index === 0 ? 2.4 : 1.34, .17, .4, choose(wood))
    }
    const doorLocal = frontZ + 2
    cabinDoors.push({ x: x + Math.sin(angle) * doorLocal, z: z + Math.cos(angle) * doorLocal })

    if (index === 0 || index === 1 || index === 3) {
      const chimneyX = w * .31
      const chimneyZ = -d * .21
      box(chimneyX, wall + peak * .86, chimneyZ, .69, 1.75, .76, '#6c6255')
      for (let layer = 0; layer < 7; layer++) {
        box(chimneyX, wall + peak * .63 + layer * .173, chimneyZ, .718, .137, .787, choose(stoneColors))
      }
      box(chimneyX, wall + peak * .86 + .861, chimneyZ, .88, .16, .94, '#79756d')
      if (index === 0 || index === 1) smoke.push(new Vector3(
        x + Math.cos(angle) * chimneyX + Math.sin(angle) * chimneyZ,
        y + wall + peak * .86 + .95,
        z + Math.cos(angle) * chimneyZ - Math.sin(angle) * chimneyX,
      ))
    }
  }

  const fire = { x: center.x + .9, z: center.z + 6.58, y: 0, angle: -.3 }
  fire.y = island.height(fire.x, fire.z) + .035
  for (let i = 0; i < 13; i++) {
    const turn = i / 13 * Math.PI * 2
    const x = fire.x + Math.sin(turn) * .82
    const z = fire.z + Math.cos(turn) * .84
    const size = .32 + random() * .17
    addStone(x, island.height(x, z) + .124, z, size, .26, size, choose(stoneColors), .26, random() * 5, .1)
  }
  for (let i = 0; i < 5; i++) {
    const turn = i / 5 * Math.PI * 2
    addPost(fire.x, fire.y + .16, fire.z, .16, 1.03, .16, choose(wood), Math.PI * .5, 0, turn)
  }
  smoke.push(new Vector3(fire.x, fire.y + .45, fire.z))
  for (const side of [-1, 1]) {
    const x = fire.x + side * 2.38
    const z = fire.z + .67
    const y = island.height(x, z)
    addTimber(x, y + .48, z, .39, .17, 1.52, '#8e6346', 0, -.2 * side)
    for (const end of [-1, 1]) addTimber(x, y + .23, z + end * .56, .24, .48, .22, '#5a422e')
  }

  function lamp(x: number, z: number, scale = 1) {
    const y = island.height(x, z)
    addPost(x, y + scale * 1.22, z, .16 * scale, 2.46 * scale, .16 * scale, '#49372d')
    addTimber(x, y + scale * 2.39, z + scale * .155, .13 * scale, .105 * scale, .4 * scale, '#463832')
    addPost(x, y + scale * 2.185, z + scale * .32, .27 * scale, .08 * scale, .27 * scale, '#49413a')
    addWindow(x, y + scale * 1.999, z + scale * .32, .18 * scale, .29 * scale, .18 * scale, '#f5b96c')
    addPost(x, y + scale * 1.821, z + scale * .32, .24 * scale, .08 * scale, .24 * scale, '#463832')
    lantern.push(new Vector3(x, y + scale * 1.999, z + scale * .32))
  }

  const bridgeZ = center.z - 4.1
  const river = island.riverAt(bridgeZ)
  const bridgeWidth = 1.9
  const bridgeSpan = Math.max(6.4, river.width * 2 + 4.8)
  const bridgeLeft = river.x - bridgeSpan * .5
  const bridgeRight = river.x + bridgeSpan * .5
  const leftLevel = island.height(bridgeLeft, bridgeZ) + .13
  const rightLevel = island.height(bridgeRight, bridgeZ) + .13
  const riverDeck = river.y + .96
  const bridgeDeck = (s: number) => {
    const bank = MathUtils.lerp(leftLevel, rightLevel, s)
    return bank + Math.sin(s * Math.PI) * Math.max(.41, riverDeck + .41 - (leftLevel + rightLevel) * .5)
  }

  const segmentCount = Math.ceil(bridgeSpan / .21)
  const stride = bridgeSpan / segmentCount
  for (let j = 0; j < segmentCount; j++) {
    const s = (j + .5) / segmentCount
    const y = bridgeDeck(s)
    addTimber(bridgeLeft + (j + .5) * stride, y - .062, bridgeZ, stride * .94, .16, bridgeWidth + .04, choose(wood))
    for (const side of [-1, 1]) {
      if (j % 6 === 2) {
        addTimber(bridgeLeft + (j + .5) * stride, y + .55, bridgeZ + side * bridgeWidth * .49, .132, 1.16, .134, trim)
        addTimber(bridgeLeft + (j + .5) * stride, y + 1.15, bridgeZ + side * bridgeWidth * .49, .188, .092, .188, choose(wood))
      }
    }
  }
  for (let segment = 0; segment < 12; segment++) {
    const s0 = segment / 12
    const s1 = (segment + 1) / 12
    const y0 = bridgeDeck(s0)
    const y1 = bridgeDeck(s1)
    const span = bridgeSpan / 12
    const pitch = Math.atan2(y1 - y0, span)
    for (const side of [-1, 1]) {
      const x = bridgeLeft + ((s0 + s1) * .5) * bridgeSpan
      const z = bridgeZ + side * bridgeWidth * .49
      const y = (y0 + y1) * .5
      addTimber(x, y + 1.023, z, Math.hypot(span, y1 - y0) + .022, .113, .107, '#80583e', 0, 0, pitch)
      addTimber(x, y + .55, z, Math.hypot(span, y1 - y0) + .022, .069, .087, '#77563e', 0, 0, pitch)
      addTimber(x, y - .237, z, Math.hypot(span, y1 - y0) + .022, .26, .16, trim, 0, 0, pitch)
    }
  }
  lamp(bridgeRight + .51, bridgeZ + .86)
  lamp(bridgeLeft - .65, bridgeZ - .59, .93)
  lamp(center.x - 2.6, center.z + 5.2)

  const dockCenter = island.dock
  const deckHeight = 1.12
  let dockStart = dockCenter.z - 1.8
  while (dockStart > dockCenter.z - 9 && island.height(dockCenter.x, dockStart) < deckHeight - .15) dockStart -= .4
  const dockEnd = dockCenter.z + 6.9
  const dockRamp = (z: number) => Math.max(deckHeight, island.height(dockCenter.x, z) + .173)
  const dockWide = 2.45
  for (let z = dockStart; z <= dockEnd; z += .22) {
    const y = dockRamp(z)
    addTimber(dockCenter.x, y - .07, z, dockWide, .145, .2, choose(wood))
    for (const side of [-1, 1]) {
      if (Math.round((z - dockStart) / .22) % 10 === 0) {
        const x = dockCenter.x + side * dockWide * .45
        const floor = Math.min(island.height(x, z) - .2, y - .34)
        const depth = y - floor + .3
        addPost(x, y + .3 - depth * .5, z, .214, depth, .225, '#5d4735')
        addPost(x, y + .27, z, .255, .064, .255, '#9c7956')
      }
      addTimber(dockCenter.x + side * dockWide * .42, y - .218, z, .18, .25, .234, trim)
    }
  }
  for (let x = -2.5; x <= 2.5; x += .21) addTimber(dockCenter.x + x, deckHeight - .074, dockEnd - .43, .19, .15, 1.86, choose(wood))
  boats.push({ x: dockCenter.x - 2.85, y: .12, z: dockEnd - .92, angle: -.36 })
  boats.push({ x: dockCenter.x + 2.77, y: .11, z: dockEnd - 1.9, angle: .17 })
  const jettyLamp = new Vector3(dockCenter.x + .92, deckHeight + 1.45, dockEnd - .48)
  addTimber(jettyLamp.x, deckHeight + .68, jettyLamp.z, .13, 1.55, .14, trim)
  addWindow(jettyLamp.x, jettyLamp.y, jettyLamp.z, .17, .25, .17, '#ffd08e')
  addTimber(jettyLamp.x, jettyLamp.y + .15, jettyLamp.z, .23, .07, .23, trim)
  lantern.push(jettyLamp)

  const hub = { x: center.x - .55, z: center.z + 4.15 }
  const bridgeNear = { x: bridgeRight + .69, z: bridgeZ }
  const bridgeFar = { x: bridgeLeft - .51, z: bridgeZ }
  const meadow = { x: bridgeFar.x - 4.9, z: bridgeZ - 3.2 }
  const beachPath = { x: MathUtils.lerp(center.x, dockCenter.x, .64) + 2, z: MathUtils.lerp(center.z, dockStart, .61) }
  const dockEntry = { x: dockCenter.x, z: dockStart - .24 }
  const paths: { points: Waypoint[]; width: number }[] = [
    { points: [bridgeNear, { x: center.x - 7.3, z: center.z - .9 }, hub, { x: center.x + 2.37, z: center.z + 9.67 }, beachPath, dockEntry], width: .93 },
    { points: [bridgeFar, { x: bridgeFar.x - 2.5, z: bridgeZ - 1.03 }, meadow], width: .65 },
  ]
  for (const door of cabinDoors) {
    if (Math.hypot(door.x - hub.x, door.z - hub.z) < 1.3) continue
    paths.push({ points: [hub, { x: MathUtils.lerp(hub.x, door.x, .63), z: MathUtils.lerp(hub.z, door.z, .62) + .25 }, door], width: .58 })
  }
  for (let i = 0; i < 38; i++) {
    const angle = random() * Math.PI * 2
    const radius = 1.3 + random() * 3.7
    const x = fire.x + Math.sin(angle) * radius
    const z = fire.z + Math.cos(angle) * radius
    const size = .08 + random() * .13
    addStone(x, island.height(x, z) + .022, z, size, size * .46, size * 1.3, choose(stoneColors), 0, angle)
  }
  return {
    timber, stone, posts, windows, gables, shingles, paths: makePath(island, paths, random, fire),
    cabinDoors, villageRoute: [...cabinDoors.flatMap((door) => [hub, door]), hub, { x: center.x - 1.6, z: center.z + 8.55 }],
    riverRoute: [hub, bridgeNear, { x: river.x, z: bridgeZ }, bridgeFar, meadow, bridgeFar, bridgeNear, hub, beachPath, dockEntry],
    bridge: { left: bridgeLeft, right: bridgeRight, z: bridgeZ, deck: bridgeDeck },
    boats, fire, smoke, lantern,
  }
}

function makePath(island: Island, paths: { points: Waypoint[]; width: number }[], random: () => number, fire: Place) {
  const position: number[] = []
  const color: number[] = []
  const indices: number[] = []
  const pathColor = new Color()
  const shades = ['#b39b73', '#a99470', '#ad9871', '#bba782', '#ab9270', '#bdab8a']
  const appendVertex = (x: number, z: number, alpha: number) => {
    position.push(x, island.height(x, z) + .058, z)
    pathColor.set(shades[Math.floor(random() * shades.length)])
    color.push(pathColor.r, pathColor.g, pathColor.b, alpha)
  }

  for (const { points, width } of paths) {
    let previousRow = -1
    for (let segment = 0; segment < points.length - 1; segment++) {
      const from = points[segment]
      const to = points[segment + 1]
      const length = Math.hypot(to.x - from.x, to.z - from.z)
      const count = Math.max(2, Math.ceil(length / .36))
      const nX = (to.z - from.z) / length
      const nZ = (from.x - to.x) / length
      for (let step = 0; step <= count; step++) {
        const progress = step / count
        const x = MathUtils.lerp(from.x, to.x, progress) + nX * Math.sin(progress * Math.PI * 2.7) * .2
        const z = MathUtils.lerp(from.z, to.z, progress) + nZ * Math.sin(progress * Math.PI * 2.7) * .2
        if (island.height(x, z) < .15) { previousRow = -1; continue }
        const row = position.length / 3
        for (const offset of [-1, -.67, -.32, 0, .32, .67, 1]) {
          const edge = offset * width * (0.88 + random() * .24)
          appendVertex(x + nX * edge, z + nZ * edge, 1 - Math.pow(Math.abs(offset), 2.8))
        }
        if (previousRow >= 0) {
          for (let i = 0; i < 6; i++) indices.push(previousRow + i, row + i, previousRow + i + 1, previousRow + i + 1, row + i, row + i + 1)
        }
        previousRow = row
      }
    }
  }

  const patioStart = position.length / 3
  appendVertex(fire.x, fire.z, .64)
  const rings = 4
  const slices = 32
  for (let ring = 1; ring <= rings; ring++) {
    for (let slice = 0; slice < slices; slice++) {
      const theta = slice / slices * Math.PI * 2
      const radius = ring / rings * (2.87 + Math.sin(theta * 5) * .15)
      appendVertex(fire.x + Math.cos(theta) * radius, fire.z + Math.sin(theta) * radius, ring === rings ? 0 : .67)
      const here = patioStart + 1 + (ring - 1) * slices + slice
      const next = here - slice + (slice + 1) % slices
      if (ring === 1) indices.push(patioStart, next, here)
      else indices.push(here - slices, next - slices, here, next - slices, next, here)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(color, 4))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function Instances({ geometry, material, parts, shadows = true }: {
  geometry: BufferGeometry; material: Material; parts: Part[]; shadows?: boolean
}) {
  const mesh = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const transforms = mesh.current
    if (!transforms) return
    const matrix = new Object3D()
    for (const [index, part] of parts.entries()) {
      matrix.position.copy(part.position)
      matrix.quaternion.copy(part.rotation)
      matrix.scale.copy(part.size)
      matrix.updateMatrix()
      transforms.setMatrixAt(index, matrix.matrix)
      transforms.setColorAt(index, part.color)
    }
    transforms.instanceMatrix.needsUpdate = true
    if (transforms.instanceColor) transforms.instanceColor.needsUpdate = true
    transforms.computeBoundingSphere()
  }, [parts])
  return <instancedMesh ref={mesh} args={[geometry, material, parts.length]} castShadow={shadows} receiveShadow />
}

function boatHull() {
  const vertices: number[] = []
  const indices: number[] = []
  const colors: number[] = []
  const levels = [
    { y: -.24, width: .38, shade: '#75533d' },
    { y: -.13, width: .72, shade: '#806950' },
    { y: .08, width: .94, shade: '#9a7750' },
    { y: .34, width: 1, shade: '#c39866' },
    { y: .39, width: 1.015, shade: '#d2a977' },
    { y: .36, width: .87, shade: '#af8459' },
    { y: .07, width: .58, shade: '#9a7750' },
    { y: -.03, width: .26, shade: '#886345' },
  ]
  const steps = 24
  for (const side of [-1, 1]) {
    for (const [level, { y, width, shade }] of levels.entries()) {
      const color = new Color(shade)
      for (let step = 0; step <= steps; step++) {
        const t = step / steps
        const profile = Math.pow(Math.max(.011, Math.sin(t * Math.PI)), t > .5 ? .79 : .6)
        const x = side * .61 * profile * width
        vertices.push(x, y + (Math.pow(Math.abs(2 * t - 1), 3) * .191), 3.43 * (t - .5))
        colors.push(color.r, color.g, color.b)
        if (level === 0 || step === 0) continue
        const here = vertices.length / 3 - 1
        const row = steps + 1
        if (side > 0) indices.push(here, here - 1, here - row, here - 1, here - row - 1, here - row)
        else indices.push(here, here - row, here - 1, here - 1, here - row, here - row - 1)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function Boats({ boats, env }: { boats: Place[]; env: EnvironmentRef }) {
  const vessels = useRef<(Group | null)[]>([])
  const hull = useMemo(boatHull, [])
  useLayoutEffect(() => () => hull.dispose(), [hull])
  useFrame(() => {
    const { elapsed, wind } = env.current
    for (const [i, vessel] of vessels.current.entries()) {
      if (!vessel) continue
      const phase = elapsed * 1.18 + i * 1.77
      vessel.position.y = boats[i].y + Math.sin(phase) * (.047 + wind * .06)
      vessel.rotation.x = Math.sin(phase * .76) * .043
      vessel.rotation.z = Math.cos(phase * 1.06) * (.026 + wind * .04)
      vessel.rotation.y = boats[i].angle + Math.sin(phase * .31) * .056
    }
  })
  return <>{boats.map((boat, i) => (
    <group key={i} ref={(value) => { vessels.current[i] = value }} position={[boat.x, boat.y, boat.z]} rotation-y={boat.angle}>
      <mesh geometry={hull} castShadow receiveShadow>
        <meshStandardMaterial vertexColors side={DoubleSide} roughness={.88} />
      </mesh>
      <mesh position={[0, .1, 0]}>
        <boxGeometry args={[.66, .09, 2.1]} />
        <meshStandardMaterial color="#8e6746" roughness={.91} />
      </mesh>
      {[-.66, .41].map((z) => (
        <mesh key={z} position={[0, .284, z]} castShadow>
          <boxGeometry args={[.98, .08, .255]} />
          <meshStandardMaterial color="#77543c" roughness={.91} />
        </mesh>
      ))}
      <mesh position={[.24, .37, .22]} rotation-y={.24}>
        <boxGeometry args={[.061, .045, 2.16]} />
        <meshStandardMaterial color="#aa8058" roughness={.91} />
      </mesh>
      <mesh position={[.46, .37, 1.15]} rotation-y={.24}>
        <boxGeometry args={[.18, .05, .42]} />
        <meshStandardMaterial color="#bb935f" roughness={.91} />
      </mesh>
    </group>
  ))}</>
}

const tunics = ['#8e4d37', '#63735b', '#bb844d', '#597778', '#79858c']
const hats = ['#a58050', '#604d40', '#916b40', '#654d40', '#98826a']
type Routine = 'village' | 'gather' | 'return' | 'rest'

function Villager({ index, layout, island, env }: {
  index: number; layout: Layout; island: Island; env: EnvironmentRef
}) {
  const character = useRef<Group>(null)
  const torso = useRef<Group>(null)
  const leftLeg = useRef<Group>(null)
  const rightLeg = useRef<Group>(null)
  const leftArm = useRef<Group>(null)
  const rightArm = useRef<Group>(null)
  const home = layout.cabinDoors[index]
  const progress = useRef({
    routine: 'rest' as Routine, path: [home], waypoint: 0, last: -1, waitUntil: 0, travelled: index * 5.5,
  })
  useFrame(() => {
    const person = character.current
    if (!person) return
    const { time, elapsed } = env.current
    const routine: Routine = time < 6.5 || time >= 21.4 ? 'rest' : time < 11.7 ? 'village' : time < 17.9 ? 'gather' : 'return'
    const walk = progress.current
    const delta = walk.last < 0 ? 0 : Math.min(Math.max(0, elapsed - walk.last), .1)
    walk.last = elapsed
    const { bridge } = layout
    if (routine !== walk.routine) {
      const returning = routine === 'rest' || routine === 'return'
      const [hub, bridgeNear, crossing, bridgeFar] = layout.riverRoute
      const riverApproach = person.position.x < bridge.left ? [bridgeFar, crossing, bridgeNear] :
        person.position.x < bridge.right ? [bridgeNear] : []
      if (!(routine === 'rest' && walk.routine === 'return')) {
        if (returning) walk.path = [...riverApproach, hub, home]
        else if (routine === 'village') {
          const start = index * 2
          walk.path = [...layout.villageRoute.slice(start), ...layout.villageRoute.slice(0, start)]
        } else walk.path = index % 2 ? [hub, ...layout.riverRoute.slice(8), ...layout.riverRoute.slice(8, 9), hub] : layout.riverRoute.slice(0, 8)
        walk.waypoint = 0
        walk.waitUntil = elapsed
      }
      walk.routine = routine
    }
    const target = walk.path[walk.waypoint]
    const dx = target.x - person.position.x
    const dz = target.z - person.position.z
    const distance = Math.hypot(dx, dz)
    const arrived = distance < .16
    const endingAtHome = (routine === 'rest' || routine === 'return') && walk.waypoint === walk.path.length - 1
    const moving = !arrived && elapsed >= walk.waitUntil
    person.visible = routine !== 'rest' || !endingAtHome || !arrived
    if (arrived && !endingAtHome && elapsed >= walk.waitUntil) {
      walk.waitUntil = elapsed + (routine === 'gather' ? 1.1 + Math.sin(elapsed + index * 1.17) * .7 : .4)
      walk.waypoint = (walk.waypoint + 1) % walk.path.length
    }

    if (moving) {
      const stride = Math.min(distance, delta * (1.08 + index * .075))
      person.position.x += dx / distance * stride
      person.position.z += dz / distance * stride
      const turn = Math.atan2(dx, dz)
      const change = Math.atan2(Math.sin(turn - person.rotation.y), Math.cos(turn - person.rotation.y))
      person.rotation.y += change * Math.min(1, delta * 7)
      walk.travelled += stride
    }
    const { x, z } = person.position
    const overBridge = x >= bridge.left && x <= bridge.right && Math.abs(z - bridge.z) < .94
    const elevation = overBridge ? bridge.deck((x - bridge.left) / (bridge.right - bridge.left)) : island.height(x, z)
    person.position.y = MathUtils.damp(person.position.y, elevation + .073, 11, delta)
    const stride = Math.sin(walk.travelled * 6.88) * (moving ? .52 : 0)
    if (leftLeg.current) leftLeg.current.rotation.x = stride
    if (rightLeg.current) rightLeg.current.rotation.x = -stride
    if (leftArm.current) leftArm.current.rotation.x = -stride * .65
    if (rightArm.current) rightArm.current.rotation.x = stride * .65
    if (torso.current) torso.current.position.y = .022 * Math.abs(stride * 1.8)
  })

  return (
    <group ref={character} position={[home.x, island.height(home.x, home.z) + .07, home.z]} scale={[.98, .98, .98]}>
      <group ref={torso}>
        <mesh position={[0, .9, 0]} castShadow>
          <capsuleGeometry args={[.165, .35, 4, 7]} />
          <meshStandardMaterial color={tunics[index]} roughness={.95} />
        </mesh>
        <mesh position={[0, 1.281, .02]} castShadow>
          <sphereGeometry args={[.143, 9, 7]} />
          <meshStandardMaterial color={index % 2 ? '#c9906d' : '#e2ac83'} />
        </mesh>
        <mesh position={[0, 1.409, .004]} castShadow>
          <cylinderGeometry args={[.144, .168, .13, 9]} />
          <meshStandardMaterial color={hats[index]} roughness={.89} />
        </mesh>
        <mesh position={[0, 1.362, .004]}>
          <cylinderGeometry args={[.222, .222, .047, 9]} />
          <meshStandardMaterial color={hats[index]} roughness={.89} />
        </mesh>
        <mesh position={[0, .969, -.152]} rotation-x={-.11}>
          <boxGeometry args={[.24, .31, .16]} />
          <meshStandardMaterial color="#695442" roughness={1} />
        </mesh>
      </group>
      {([-1, 1] as const).map((side) => (
        <group key={side} position={[side * .204, 1.059, .02]} rotation-z={side * .113} ref={side < 0 ? leftArm : rightArm}>
          <mesh position={[0, -.147, 0]}>
            <capsuleGeometry args={[.059, .198, 3, 6]} />
            <meshStandardMaterial color={tunics[index]} roughness={.96} />
          </mesh>
          <mesh position={[0, -.286, .01]}>
            <sphereGeometry args={[.06, 6, 5]} />
            <meshStandardMaterial color="#c99570" />
          </mesh>
        </group>
      ))}
      {([-1, 1] as const).map((side) => (
        <group key={side} position={[side * .084, .62, 0]} ref={side < 0 ? leftLeg : rightLeg}>
          <mesh position={[0, -.238, 0]} castShadow>
            <capsuleGeometry args={[.071, .398, 3, 6]} />
            <meshStandardMaterial color="#494a43" roughness={1} />
          </mesh>
          <mesh position={[0, -.515, .059]}>
            <boxGeometry args={[.141, .14, .222]} />
            <meshStandardMaterial color="#433529" roughness={1} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

function Smoke({ origins, env, quality }: { origins: Vector3[]; env: EnvironmentRef; quality: Quality }) {
  const count = quality === 'high' ? 13 : quality === 'medium' ? 10 : 6
  const smoke = useRef<InstancedMesh>(null)
  const puffs = useMemo(() => new Object3D(), [])
  useFrame(() => {
    const mesh = smoke.current
    if (!mesh) return
    const { elapsed, wind, rain } = env.current
    for (const [source, position] of origins.entries()) {
      for (let i = 0; i < count; i++) {
        const age = ((elapsed * .19 + (i / count) + source * .345) % 1)
        const width = (.14 + Math.sin(age * Math.PI) * .45) * (1 - Math.pow(age, 5)) * (1 - rain * .38)
        puffs.position.set(
          position.x + age * age * (1.3 + wind * 4.3) + Math.sin(i * 4.137 + elapsed * .61) * age * .39,
          position.y + age * (source === origins.length - 1 ? 3.3 : 5.15),
          position.z + age * age * (.9 + wind * .58) + Math.cos(i * 6.178 + elapsed * .57) * age * .32,
        )
        puffs.rotation.set(i * .7, elapsed * .19 + i, age * Math.PI)
        puffs.scale.set(width * 1.08, width * (.8 + age * .25), width)
        puffs.updateMatrix()
        mesh.setMatrixAt(source * count + i, puffs.matrix)
      }
    }
    mesh.instanceMatrix.needsUpdate = true
  })
  return (
    <instancedMesh ref={smoke} args={[undefined, undefined, origins.length * count]} frustumCulled={false}>
      <dodecahedronGeometry args={[1, 0]} />
      <meshStandardMaterial color="#ddd8c9" transparent opacity={.095} roughness={1} depthWrite={false} />
    </instancedMesh>
  )
}

function Fire({ place, env }: { place: Place; env: EnvironmentRef }) {
  const light = useRef<PointLight>(null)
  const embers = useRef<InstancedMesh>(null)
  const flame = useRef<(Mesh | null)[]>([])
  const spark = useMemo(() => new Object3D(), [])
  useFrame(() => {
    const { elapsed, day, wind, rain } = env.current
    const flicker = .7 + Math.sin(elapsed * 7.3) * .14 + Math.sin(elapsed * 19.1) * .12
    if (light.current) light.current.intensity = (1 - day * .9) * (1 - rain * .5) * (19 + flicker * 13)
    for (const [i, tongue] of flame.current.entries()) {
      if (!tongue) continue
      const ripple = Math.sin(elapsed * 7.5 + i * 2.18) * .22
      tongue.scale.set(1 + ripple * .23, (.86 + ripple + flicker * .3) * (1 - rain * .44), 1 - ripple * .17)
      tongue.rotation.z = -.08 - wind * .17 + ripple * .48
      tongue.rotation.y = elapsed * (i + 1) * .64
    }
    if (!embers.current) return
    for (let i = 0; i < 12; i++) {
      const age = ((elapsed * (.32 + i * .007) + i * .131) % 1)
      const a = 6.18 * i + elapsed * .58
      spark.position.set(.4 * age * Math.cos(a) + age * age * wind, .22 + age * (1.1 + i * .02), .43 * age * Math.sin(a))
      spark.scale.setScalar((1 - age) * .064 * (1 - rain * .22))
      spark.updateMatrix()
      embers.current.setMatrixAt(i, spark.matrix)
    }
    embers.current.instanceMatrix.needsUpdate = true
  })
  return (
    <group position={[place.x, place.y, place.z]}>
      <pointLight ref={light} position={[0, 1.34, 0]} color="#ff9e4c" intensity={6} distance={9} decay={2} />
      {['#ff591b', '#ff9c39', '#ffbe59', '#ffd48d', '#fff2bd'].map((color, i) => (
        <mesh key={color} ref={(value) => { flame.current[i] = value }} position={[(i - 1.65) * .125, .22 + i * .025, Math.sin(i * 2.39) * .18]} renderOrder={1}>
          <coneGeometry args={[.236 - i * .027, .73 - (i % 3) * .104, 5, 1]} />
          <meshBasicMaterial color={color} transparent opacity={.86 - i * .043} depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
      <instancedMesh ref={embers} args={[undefined, undefined, 12]} frustumCulled={false}>
        <dodecahedronGeometry args={[1, 0]} />
        <meshBasicMaterial color="#ffb85a" toneMapped={false} />
      </instancedMesh>
    </group>
  )
}

function gableGeometry() {
  const triangle = new Shape()
  triangle.moveTo(-.5, 0)
  triangle.lineTo(.5, 0)
  triangle.lineTo(0, 1)
  triangle.closePath()
  return new ExtrudeGeometry(triangle, { depth: 1, bevelEnabled: false }).translate(0, 0, -.5)
}

function createShingleMaterial() {
  const snow = { value: 0 }
  const roof = new MeshStandardMaterial({ color: '#ffffff', roughness: .92 })
  roof.onBeforeCompile = (shader) => {
    shader.uniforms.villageRoofSnow = snow
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vRoofExposure;')
      .replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
        vRoofExposure = max(0.0, inverseTransformDirection(normalize(transformedNormal), viewMatrix).y);
      `)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float villageRoofSnow;\nvarying float vRoofExposure;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float coverage = smoothstep(0.12, 0.86, villageRoofSnow) * smoothstep(0.15, 0.72, vRoofExposure);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.83, 0.88), 0.91 * coverage);
      `)
  }
  return { roof, snow }
}

export function Village({ island, quality, env }: { island: Island; quality: Quality; env: EnvironmentRef }) {
  const layout = useMemo(() => buildLayout(island), [island])
  const lantern = useRef<PointLight>(null)
  const porch = useRef<PointLight>(null)
  const assets = useMemo(() => ({
    box: new BoxGeometry(),
    post: new CylinderGeometry(.5, .5, 1, 7),
    stone: new DodecahedronGeometry(.55),
    gable: gableGeometry(),
    timber: new MeshStandardMaterial({ color: '#ffffff', roughness: .94 }),
    masonry: new MeshStandardMaterial({ color: '#ffffff', roughness: .96 }),
    shingles: createShingleMaterial(),
    glow: new MeshStandardMaterial({
      color: '#c78855', roughness: .4, emissive: '#ff983e', emissiveIntensity: .25,
    }),
    clearGlass: new Color('#706651'),
    warmGlass: new Color('#ffdaa0'),
  }), [])

  useLayoutEffect(() => () => layout.paths.dispose(), [layout])
  useLayoutEffect(() => () => {
    for (const asset of [assets.box, assets.post, assets.stone, assets.gable, assets.timber, assets.masonry, assets.shingles.roof, assets.glow]) asset.dispose()
  }, [assets])

  useFrame(() => {
    const { day, wet, snow } = env.current
    const evening = Math.pow(1 - MathUtils.clamp(day, 0, 1), 1.2)
    assets.glow.color.lerpColors(assets.clearGlass, assets.warmGlass, .21 + evening * .79)
    assets.glow.emissiveIntensity = .08 + evening * 1.8
    assets.timber.roughness = .93 - wet * .28
    assets.masonry.roughness = .96 - wet * .22
    assets.shingles.roof.roughness = .92 - wet * .32
    assets.shingles.snow.value = snow
    if (lantern.current) lantern.current.intensity = .15 + evening * 14
    if (porch.current) porch.current.intensity = .25 + evening * 19
  })

  const lodge = layout.cabinDoors[0]
  return (
    <group>
      <mesh geometry={layout.paths} receiveShadow>
        <meshStandardMaterial vertexColors transparent depthWrite={false} roughness={1} side={DoubleSide} polygonOffset polygonOffsetFactor={-1} />
      </mesh>
      <Instances geometry={assets.box} material={assets.timber} parts={layout.timber} />
      <Instances geometry={assets.stone} material={assets.masonry} parts={layout.stone} />
      <Instances geometry={assets.post} material={assets.timber} parts={layout.posts} />
      <Instances geometry={assets.gable} material={assets.timber} parts={layout.gables} />
      <Instances geometry={assets.box} material={assets.shingles.roof} parts={layout.shingles} />
      <Instances geometry={assets.box} material={assets.glow} parts={layout.windows} shadows={false} />
      <pointLight ref={lantern} position={layout.lantern[2]} color="#ffb66e" distance={6} decay={2} />
      <pointLight ref={porch} position={[lodge.x, island.height(lodge.x, lodge.z) + 2.13, lodge.z - .1]} color="#ffc381" distance={8} decay={2} />
      <Boats boats={layout.boats} env={env} />
      <Fire place={layout.fire} env={env} />
      <Smoke origins={layout.smoke} env={env} quality={quality} />
      {layout.cabinDoors.slice(0, quality === 'low' ? 3 : 5).map((_, index) => (
        <Villager key={island.seed + ":" + index} index={index} layout={layout} island={island} env={env} />
      ))}
    </group>
  )
}
