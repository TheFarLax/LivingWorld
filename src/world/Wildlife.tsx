import { useEffect, useMemo, useRef } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import {
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Object3D,
  Quaternion,
  Sphere,
  SphereGeometry,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { EnvironmentRef } from '../simulation/environment'
import type { Quality } from '../simulation/store'
import { seededRandom, type Island } from './island'

export type WildlifeNote = {
  title: string
  species: string
  description: string
}

type WildlifeProps = {
  island: Island
  env: EnvironmentRef
  quality: Quality
  onDiscover: (animal: WildlifeNote) => void
}

type Point = [number, number, number]

const deerNotes: WildlifeNote[] = [
  {
    title: 'The stag',
    species: 'Red deer',
    description: 'The stag moves between the forest edge and open grass to feed. His branching antlers regrow each year.',
  },
  {
    title: 'The hind',
    species: 'Red deer',
    description: 'This doe grazes close to cover, pausing to lift her head and listen between mouthfuls.',
  },
  {
    title: 'The yearling',
    species: 'Red deer',
    description: 'The youngest deer keeps to the grassy fringes, where fresh shoots grow between the trees.',
  },
]

const gullNote: WildlifeNote = {
  title: 'A visiting gull',
  species: 'Coastal gull',
  description: 'The flock circles on the air rising above the island, then glides along the river toward the sea.',
}

const butterflyNote: WildlifeNote = {
  title: 'The meadow visitor',
  species: 'Painted lady',
  description: 'Warm, open ground draws these butterflies to the island’s meadows. Watch for a flash of orange as they bank.',
}

function ellipsoid(center: Point, size: Point, rotation = 0, segments = 10) {
  const geometry = new SphereGeometry(1, segments, Math.max(5, Math.floor(segments * 0.65)))
  geometry.scale(...size)
  geometry.rotateX(rotation)
  geometry.translate(...center)
  return geometry
}

function taperedSegment(from: Point, to: Point, bottom: number, top: number, sides = 7) {
  const origin = new Vector3(...from)
  const end = new Vector3(...to)
  const direction = end.clone().sub(origin)
  const orientation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.clone().normalize())
  const geometry = new CylinderGeometry(top, bottom, direction.length(), sides, 1)
  geometry.applyQuaternion(orientation)
  geometry.translate(...origin.add(end).multiplyScalar(0.5).toArray())
  return geometry
}

function combine(parts: BufferGeometry[]) {
  const geometry = mergeGeometries(parts)
  parts.forEach(part => part.dispose())
  return geometry
}

function createDeerGeometry() {
  const fur = combine([
    ellipsoid([0, 0.98, -0.10], [0.272, 0.305, 0.66], 0.04, 16),
    ellipsoid([0, 0.99, 0.36], [0.258, 0.33, 0.36], -0.14, 14),
    ellipsoid([0, 1.01, -0.56], [0.235, 0.267, 0.30], -0.13, 14),
    ellipsoid([0, 1.02, -0.88], [0.085, 0.092, 0.217], 0.5),
  ])
  const rump = combine([
    ellipsoid([0, 0.96, -0.735], [0.205, 0.198, 0.123], -0.14),
    ellipsoid([0, 0.86, 0.05], [0.208, 0.199, 0.44], 0.11),
  ])
  const head = combine([
    ellipsoid([0, 0.231, 0.109], [0.185, 0.329, 0.151], 0.42, 14),
    ellipsoid([0, 0.49, 0.213], [0.143, 0.167, 0.195], 0.24, 14),
    ellipsoid([0, 0.439, 0.393], [0.093, 0.097, 0.187], 0.30, 12),
    ...[-1, 1].map(side => {
      const ear = ellipsoid([0, 0, 0], [0.064, 0.166, 0.041], -0.43, 9)
      ear.rotateZ(-side * 0.74)
      ear.translate(side * 0.176, 0.588, 0.132)
      return ear
    }),
  ])
  const markings = combine([
    ellipsoid([0, 0.421, 0.420], [0.088, 0.065, 0.128], 0.33),
    ...[-1, 1].map(side => {
      const innerEar = ellipsoid([0, 0, 0], [0.042, 0.12, 0.020], -0.44, 8)
      innerEar.rotateZ(-side * 0.74)
      innerEar.translate(side * 0.186, 0.599, 0.158)
      return innerEar
    }),
  ])
  const features = combine([
    ellipsoid([0, 0.446, 0.542], [0.071, 0.047, 0.037], -0.34),
    ellipsoid([-0.124, 0.512, 0.322], [0.024, 0.029, 0.024]),
    ellipsoid([0.124, 0.512, 0.322], [0.024, 0.029, 0.024]),
  ])
  const antlers = combine([-1, 1].flatMap(side => {
    const basis: Point = [side * 0.085, 0.606, 0.154]
    const fork: Point = [side * 0.205, 0.829, 0.099]
    const spool: Point = [side * 0.284, 0.969, 0.004]
    return [
      taperedSegment(basis, fork, 0.036, 0.023),
      taperedSegment(fork, spool, 0.023, 0.015),
      taperedSegment(spool, [side * 0.341, 1.141, -0.039], 0.015, 0.005),
      taperedSegment(spool, [side * 0.428, 1.079, -0.038], 0.014, 0.004),
      taperedSegment(fork, [side * 0.225, 0.956, 0.243], 0.019, 0.006),
    ]
  }))
  const front = combine([
    taperedSegment([0, 0.03, 0], [0, -0.432, 0], 0.077, 0.038),
    ellipsoid([0, -0.11, 0], [0.081, 0.177, 0.084]),
  ])
  const rear = combine([
    taperedSegment([0, 0.058, 0.034], [0, -0.435, 0.08], 0.087, 0.043),
    ellipsoid([0, -0.055, 0.034], [0.11, 0.194, 0.133], -0.35),
  ])
  const shin = combine([
    taperedSegment([0, 0.01, 0], [0, -0.361, 0], 0.041, 0.028),
    ellipsoid([0, -0.365, 0.025], [0.041, 0.034, 0.056]),
  ])
  return { fur, rump, head, markings, features, antlers, front, rear, shin }
}

function canGraze(island: Island, x: number, z: number) {
  const ground = island.height(x, z)
  const river = island.riverAt(z)
  return ground > 1.2 && ground < 13 && island.slope(x, z) < 0.6
    && Math.abs(x - river.x) > river.width + 2.7
    && Math.hypot(x - island.village.x, z - island.village.z) > 6
}

export function findPastures(island: Island) {
  const random = seededRandom(island.seed + 49180)
  const pastures: Vector3[] = []
  for (let attempt = 0; attempt < 650 && pastures.length < 10; attempt += 1) {
    const x = (random() - 0.5) * 83
    const z = 11 + random() * 32
    if (canGraze(island, x, z) && pastures.every(point => Math.hypot(x - point.x, z - point.z) > 4.35)) {
      pastures.push(new Vector3(x, island.height(x, z), z))
    }
  }
  pastures.sort((a, b) => Math.hypot(a.x - 8, a.z - 29) - Math.hypot(b.x - 8, b.z - 29))
  return pastures
}

function grazingRoute(island: Island, pasture: Vector3, index: number) {
  for (const radius of [4.7, 3.4, 2.3, 1.2, 0.55]) {
    const points = Array.from({ length: 7 }, (_, point) => {
      const angle = point / 7 * Math.PI * 2 + index
      const x = pasture.x + Math.cos(angle) * radius
      const z = pasture.z + Math.sin(angle) * radius * 0.75
      return new Vector3(x, 0, z)
    })
    const path = new CatmullRomCurve3(points, true, 'centripetal')
    if (path.getPoints(42).every(point => canGraze(island, point.x, point.z)) || radius === 0.55) return path
  }
  return new CatmullRomCurve3([pasture, pasture.clone().addScalar(0.3)], true)
}

function smooth(start: number, end: number, value: number) {
  const position = Math.max(0, Math.min(1, (value - start) / (end - start)))
  return position * position * (3 - 2 * position)
}

function Deer({ island, pasture, index, model, env, onDiscover }: {
  island: Island
  pasture: Vector3
  index: number
  model: ReturnType<typeof createDeerGeometry>
  env: EnvironmentRef
  onDiscover: (animal: WildlifeNote) => void
}) {
  const body = useRef<Group>(null)
  const head = useRef<Group>(null)
  const upperLegs = useRef<Array<Group | null>>([])
  const lowerLegs = useRef<Array<Group | null>>([])
  const path = useMemo(() => grazingRoute(island, pasture, index), [island, pasture, index])
  const vectors = useMemo(() => [new Vector3(), new Vector3()], [])
  const fur = ['#8b451f', '#ad6535', '#c17d46'][index]
  const scale = [1.25, 1.06, 0.83][index]

  useFrame(() => {
    if (!body.current || !head.current) return
    const time = env.current.elapsed + index * 5.13
    const cycle = Math.floor(time / 12)
    const phase = time % 12
    const stride = (cycle + smooth(0, 7.9, phase)) * 0.17
    const [position, tangent] = vectors
    path.getPointAt(stride % 1, position)
    path.getTangentAt(stride % 1, tangent)
    const motion = smooth(0, 1.8, phase) * (1 - smooth(6, 8, phase))
    const gait = time * 7.7
    const graze = smooth(7.8, 9, phase) * (1 - smooth(11.1, 12, phase))
    body.current.position.set(position.x, island.height(position.x, position.z) + Math.sin(gait * 2) * 0.035 * motion, position.z)
    body.current.rotation.y = Math.atan2(tangent.x, tangent.z)
    body.current.rotation.z = Math.sin(gait) * 0.041 * motion
    head.current.rotation.x = graze * (1.02 + 0.09 * Math.sin(time * 4.8)) + 0.027 * Math.sin(gait)
    head.current.rotation.y = Math.sin(time * 1.4) * (0.08 + graze * 0.13)

    for (let leg = 0; leg < 4; leg += 1) {
      const upper = upperLegs.current[leg]
      const lower = lowerLegs.current[leg]
      if (!upper || !lower) continue
      const step = Math.sin(gait + (leg === 0 || leg === 3 ? Math.PI : 0))
      upper.rotation.x = step * 0.39 * motion
      lower.rotation.x = Math.max(0, -step) * (leg >= 2 ? 0.68 : 0.43) * motion
    }
  })

  return (
    <group ref={body} scale={scale} position={pasture}>
      <mesh geometry={model.fur} castShadow>
        <meshStandardMaterial color={fur} roughness={0.94} />
      </mesh>
      <mesh geometry={model.rump}>
        <meshStandardMaterial color="#d2a878" roughness={0.94} />
      </mesh>
      <group ref={head} position={[0, 1.02, 0.54]}>
        <mesh geometry={model.head} castShadow>
          <meshStandardMaterial color={fur} roughness={0.92} />
        </mesh>
        <mesh geometry={model.markings}>
          <meshStandardMaterial color="#daae80" roughness={0.90} />
        </mesh>
        <mesh geometry={model.features}>
          <meshStandardMaterial color="#261914" roughness={0.76} />
        </mesh>
        {index === 0 && (
          <mesh geometry={model.antlers} castShadow>
            <meshStandardMaterial color="#c9b294" roughness={0.88} />
          </mesh>
        )}
      </group>
      {[-1, 1, -1, 1].map((side, leg) => (
        <group key={leg} ref={item => { upperLegs.current[leg] = item }} position={[side * 0.151, 0.797, leg < 2 ? 0.426 : -0.502]}>
          <mesh geometry={leg < 2 ? model.front : model.rear}>
            <meshStandardMaterial color={fur} roughness={0.94} />
          </mesh>
          <group ref={item => { lowerLegs.current[leg] = item }} position={[0, -0.432, leg < 2 ? 0 : 0.08]}>
            <mesh geometry={model.shin}>
              <meshStandardMaterial color="#613a26" roughness={0.93} />
            </mesh>
          </group>
        </group>
      ))}
      <mesh
        position={[0, 0.8, 0.13]}
        onClick={event => { event.stopPropagation(); onDiscover(deerNotes[index]) }}
        onPointerOver={event => { event.stopPropagation(); document.body.style.cursor = 'pointer' }}
        onPointerOut={() => { document.body.style.cursor = '' }}
      >
        <boxGeometry args={[0.95, 1.62, 2.69]} />
        <meshBasicMaterial transparent opacity={0} colorWrite={false} depthWrite={false} />
      </mesh>
    </group>
  )
}

function fanGeometry(outline: Array<{ point: Point; color: string }>, center: Point, centerColor: string, mirror = false) {
  const positions: number[] = []
  const colors: number[] = []
  const tint = new Color()
  const add = (point: Point, color: string) => {
    positions.push(mirror ? -point[0] : point[0], point[1], point[2])
    tint.set(color)
    colors.push(tint.r, tint.g, tint.b)
  }
  outline.forEach((point, index) => {
    const next = outline[(index + 1) % outline.length]
    add(center, centerColor)
    add(point.point, point.color)
    add(next.point, next.color)
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

function makeWing(mirror: boolean) {
  return fanGeometry([
    { point: [0.03, 0, 0.28], color: '#ede7dc' },
    { point: [0.59, 0.105, 0.30], color: '#dedbd1' },
    { point: [1.04, 0.12, 0.16], color: '#9d9f9b' },
    { point: [1.51, 0.03, -0.09], color: '#282d30' },
    { point: [1.32, -0.045, -0.25], color: '#494b4e' },
    { point: [1.22, -0.065, -0.29], color: '#333b3e' },
    { point: [1.09, -0.08, -0.325], color: '#555a5b' },
    { point: [0.75, -0.04, -0.29], color: '#aaada9' },
    { point: [0.32, -0.018, -0.24], color: '#e5ded1' },
    { point: [0.02, 0, -0.21], color: '#f5f2e7' },
  ], [0.53, 0.085, 0.02], '#e2dfd5', mirror)
}

function Seabirds({ island, env, count, onDiscover }: Pick<WildlifeProps, 'island' | 'env' | 'onDiscover'> & { count: number }) {
  const birds = useRef<InstancedMesh>(null)
  const left = useRef<InstancedMesh>(null)
  const right = useRef<InstancedMesh>(null)
  const asset = useMemo(() => ({
    body: combine([
      ellipsoid([0, 0.001, 0.03], [0.125, 0.11, 0.41], 0, 12),
      ellipsoid([0, 0.077, 0.319], [0.092, 0.073, 0.132], 0, 10),
      ellipsoid([0, -0.02, -0.323], [0.133, 0.031, 0.231], 0, 9),
    ]),
    left: makeWing(false),
    right: makeWing(true),
  }), [])
  const temporary = useMemo(() => [new Object3D(), new Object3D()], [])
  const flock = useMemo(() => {
    const random = seededRandom(island.seed + 18819)
    return Array.from({ length: count }, (_, index) => ({
      rank: Math.ceil(index / 2),
      offset: random() * 1.1 - 0.55,
      level: random() * 4,
      phase: random() * Math.PI * 2,
      scale: 0.58 + random() * 0.23,
    }))
  }, [count, island.seed])

  useEffect(() => () => Object.values(asset).forEach(geometry => geometry.dispose()), [asset])

  useFrame(() => {
    if (!birds.current || !left.current || !right.current) return
    const { elapsed: time, rain, day } = env.current
    const [bird, wing] = temporary
    const angle = time * 0.092 - 0.8
    const forwardX = -Math.sin(angle)
    const forwardZ = Math.cos(angle)
    const centerX = Math.cos(angle) * 35 - 10
    const centerZ = Math.sin(angle) * 30 + 18
    const heading = Math.atan2(forwardX * 35, forwardZ * 30)

    for (let index = 0; index < count; index += 1) {
      const { rank, offset, level, phase, scale } = flock[index]
      const lateral = rank * (index % 2 === 0 ? 1.75 : -1.75) + offset
      const drag = rank * 2.65 + Math.sin(time * 0.74 + phase) * 0.68
      const x = centerX - forwardX * drag - forwardZ * lateral
      const z = centerZ - forwardZ * drag + forwardX * lateral
      const height = 18 + 6 * Math.sin(angle + 1.2) + level
      const clearance = 4.5 + Math.max(island.height(x, z), island.height(x + forwardX * 3.5, z + forwardZ * 3.5))
      const margin = Math.max(0, 3 - Math.abs(height - clearance)) / 3
      const elevation = Math.max(height, clearance) + margin ** 2 * 0.75
      bird.position.set(x, elevation + Math.sin(time * 1.10 + phase) * 0.75, z)
      bird.rotation.set(0.06 * Math.sin(time * 0.82 + phase), heading, -0.27 + 0.095 * Math.sin(time * 0.67 + phase))
      bird.scale.setScalar(scale * (0.8 + 0.2 * day))
      bird.updateMatrix()
      birds.current.setMatrixAt(index, bird.matrix)

      const active = Math.pow(Math.max(0, Math.sin(time * 0.76 + phase)), 1.5) * (1 - rain * 0.25)
      const flap = 0.09 + Math.sin(time * 8.4 + phase) * 0.66 * active
      wing.rotation.set(0, 0, flap)
      wing.updateMatrix()
      wing.matrix.premultiply(bird.matrix)
      left.current.setMatrixAt(index, wing.matrix)
      wing.rotation.z = -flap
      wing.updateMatrix()
      wing.matrix.premultiply(bird.matrix)
      right.current.setMatrixAt(index, wing.matrix)
    }
    birds.current.instanceMatrix.needsUpdate = true
    left.current.instanceMatrix.needsUpdate = true
    right.current.instanceMatrix.needsUpdate = true
  })

  useEffect(() => {
    for (const mesh of [birds.current, left.current, right.current]) {
      if (!mesh) continue
      mesh.instanceMatrix.setUsage(DynamicDrawUsage)
      mesh.boundingSphere = new Sphere(new Vector3(-10, 25, 18), 68)
    }
  }, [])

  const discover = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    onDiscover(gullNote)
  }
  return (
    <group>
      <instancedMesh ref={birds} args={[asset.body, undefined, count]} onClick={discover}>
        <meshStandardMaterial color="#e7e2d5" roughness={0.87} />
      </instancedMesh>
      <instancedMesh ref={left} args={[asset.left, undefined, count]} onClick={discover}>
        <meshStandardMaterial vertexColors side={DoubleSide} roughness={0.93} />
      </instancedMesh>
      <instancedMesh ref={right} args={[asset.right, undefined, count]} onClick={discover}>
        <meshStandardMaterial vertexColors side={DoubleSide} roughness={0.93} />
      </instancedMesh>
    </group>
  )
}

function butterflyWing(mirror: boolean) {
  return fanGeometry([
    { point: [0, 0, 0.067], color: '#b76129' },
    { point: [0.13, 0, 0.18], color: '#da8237' },
    { point: [0.32, 0, 0.23], color: '#2f2522' },
    { point: [0.34, 0, 0.15], color: '#fbddb7' },
    { point: [0.3, 0, 0.027], color: '#462c27' },
    { point: [0.27, 0, -0.057], color: '#dc8b52' },
    { point: [0.28, 0, -0.12], color: '#412a22' },
    { point: [0.15, 0, -0.185], color: '#7c482f' },
    { point: [0.08, 0, -0.148], color: '#e9a04d' },
    { point: [0, 0, -0.105], color: '#7a462b' },
  ], [0.11, 0.017, -0.032], '#ef973f', mirror)
}

function Butterflies({ island, pastures, env, count, onDiscover }: Pick<WildlifeProps, 'island' | 'env' | 'onDiscover'> & { pastures: Vector3[]; count: number }) {
  const bodies = useRef<Array<Group | null>>([])
  const wings = useRef<Array<[Group | null, Group | null]>>([])
  const asset = useMemo(() => ({ left: butterflyWing(false), right: butterflyWing(true) }), [])
  const patterns = useMemo(() => {
    const random = seededRandom(island.seed + 52209)
    return pastures.slice(0, count).map(pasture => ({
      x: pasture.x,
      z: pasture.z,
      radius: 0.65 + random() * 1.75,
      speed: 0.70 + random() * 0.56,
      offset: random() * Math.PI * 2,
    }))
  }, [count, island.seed, pastures])
  useEffect(() => () => Object.values(asset).forEach(geometry => geometry.dispose()), [asset])

  useFrame(() => {
    const { elapsed: time, rain, day } = env.current
    patterns.forEach(({ x, z, radius, speed, offset }, index) => {
      const body = bodies.current[index]
      const pair = wings.current[index]
      if (!body || !pair) return
      const phase = time * speed + offset
      const activity = smooth(0.05, 0.4, day) * (1 - rain)
      const drift = radius * (0.72 + Math.sin(phase * 0.7) * 0.22) * activity
      const positionX = x + Math.sin(phase) * drift
      const positionZ = z + Math.cos(phase * 0.81) * drift
      const lift = 0.17 + (0.14 + Math.pow(Math.max(0, Math.sin(phase * 1.29)), 1.8) * 0.84) * activity
      body.position.set(positionX, island.height(positionX, positionZ) + lift + 0.06 * Math.cos(phase * 8.0), positionZ)
      body.rotation.set(Math.sin(phase * 2.1) * 0.19, Math.atan2(Math.cos(phase), -0.81 * Math.sin(phase * 0.81)), Math.cos(phase) * 0.29)
      const stroke = 1.3 - 1.06 * activity + 0.95 * Math.sin(time * 22 + offset) * (0.8 + 0.2 * Math.cos(phase * 1.61)) * activity
      if (pair[0]) pair[0].rotation.z = stroke
      if (pair[1]) pair[1].rotation.z = -stroke
    })
  })

  return patterns.map(({ x, z }, index) => (
    <group
      key={index}
      ref={group => { bodies.current[index] = group }}
      position={[x, island.height(x, z) + 1, z]}
      onClick={event => { event.stopPropagation(); onDiscover(butterflyNote) }}
    >
      {[asset.left, asset.right].map((geometry, side) => (
        <group key={side} ref={group => { (wings.current[index] ??= [null, null])[side] = group }}>
          <mesh geometry={geometry}>
            <meshStandardMaterial vertexColors side={DoubleSide} roughness={0.85} emissive="#5d301d" emissiveIntensity={0.28} />
          </mesh>
        </group>
      ))}
    </group>
  ))
}

export function Wildlife({ island, env, quality, onDiscover }: WildlifeProps) {
  const pastures = useMemo(() => findPastures(island), [island])
  const model = useMemo(createDeerGeometry, [])
  useEffect(() => () => {
    Object.values(model).forEach(geometry => geometry.dispose())
    document.body.style.cursor = ''
  }, [model])
  const amount = { low: [5, 3, 2], medium: [8, 6, 3], high: [10, 9, 3] }[quality]

  return (
    <group key={island.seed}>
      <Seabirds key={amount[0]} island={island} env={env} count={amount[0]} onDiscover={onDiscover} />
      <Butterflies island={island} pastures={pastures} env={env} count={amount[1]} onDiscover={onDiscover} />
      {pastures.slice(0, amount[2]).map((pasture, index) => (
        <Deer key={index} island={island} pasture={pasture} index={index} model={model} env={env} onDiscover={onDiscover} />
      ))}
    </group>
  )
}
