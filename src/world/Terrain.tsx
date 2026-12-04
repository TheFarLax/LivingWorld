import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { MeshStandardMaterial, PlaneGeometry } from 'three'
import type { EnvironmentRef } from '../simulation/environment'
import { TERRAIN_RADIUS, type Island } from './island'

const terrainFragment = `
varying vec3 vIslandPosition;
varying vec3 vIslandNormal;
uniform float uIslandSnow;
uniform float uIslandWet;

float terrainHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float terrainNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(terrainHash(i), terrainHash(i + vec2(1.0, 0.0)), f.x),
             mix(terrainHash(i + vec2(0.0, 1.0)), terrainHash(i + 1.0), f.x), f.y);
}

float terrainDetailNoise(vec2 p) {
  float pixels = max(length(dFdx(p)), length(dFdy(p)));
  return mix(terrainNoise(p), 0.5, smoothstep(0.4, 1.45, pixels));
}

vec3 terrainColor(vec3 p, vec3 normal) {
  float elevation = p.y;
  vec2 coord = p.xz;
  float slope = 1.0 - abs(normal.y);
  float broad = terrainNoise(coord * 0.087 + 31.0);
  float patches = terrainNoise(coord * 0.245 + vec2(7.2, 9.8));
  float grit = terrainDetailNoise(coord * 2.65);
  float grain = terrainDetailNoise(coord * 15.0);

  vec3 heath = vec3(0.108, 0.193, 0.042);
  vec3 meadow = vec3(0.217, 0.318, 0.071);
  vec3 moss = vec3(0.041, 0.112, 0.045);
  vec3 ochre = vec3(0.305, 0.293, 0.088);
  vec3 grass = mix(heath, meadow, smoothstep(0.16, 0.84, broad * 0.7 + patches * 0.3));
  grass = mix(grass, ochre, smoothstep(0.48, 0.87, broad) * (1.0 - smoothstep(6.0, 15.0, elevation)) * 0.55);
  grass = mix(grass, moss, smoothstep(0.37, 0.84, patches) * (0.26 + smoothstep(11.0, 24.0, elevation) * 0.24));
  grass *= 0.84 + grit * 0.25 + grain * 0.09;

  vec3 wetSand = vec3(0.282, 0.208, 0.110);
  vec3 drySand = vec3(0.613, 0.463, 0.254);
  vec3 sand = mix(wetSand, drySand, smoothstep(-0.43, 1.22, elevation + (patches - 0.5) * 0.33));
  sand *= 0.79 + grit * 0.24 + grain * 0.16;
  float beach = 1.0 - smoothstep(1.02, 3.1, elevation + (broad - 0.5) * 1.8 + patches * 0.36);
  grass = mix(grass, sand, beach);

  float sediment = terrainNoise(vec2(p.x * 0.102 + p.z * 0.078, p.y * 0.41 + p.x * 0.21));
  float erosion = terrainNoise(coord * 0.46 + p.y * 0.38);
  vec2 rockFace = vec2(p.x * 0.58 + p.z * 0.45, p.y * 1.02 + p.x * 0.32 - p.z * 0.08);
  float split = terrainDetailNoise(rockFace + vec2(broad * 3.2, erosion * 0.8));
  float fragments = terrainDetailNoise(rockFace * 3.3 + sediment);
  float mineral = smoothstep(0.62, 0.88, split * 0.62 + sediment * 0.16 + fragments * 0.28);
  vec3 basalt = vec3(0.085, 0.109, 0.114);
  vec3 shale = vec3(0.254, 0.252, 0.217);
  vec3 ochreStone = vec3(0.291, 0.246, 0.165);
  vec3 stone = mix(basalt, shale, clamp(sediment * 0.58 + broad * 0.32 + patches * 0.15, 0.0, 1.0));
  stone = mix(stone, ochreStone, (1.0 - smoothstep(0.0, 18.0, elevation)) * broad * 0.63);
  stone *= 0.66 + erosion * 0.17 + split * 0.17 + fragments * 0.11 + grit * 0.14 + grain * 0.1;
  stone += vec3(0.081, 0.074, 0.06) * mineral;
  float cliff = smoothstep(0.133, 0.595, slope + (patches - 0.5) * 0.11);
  float summit = smoothstep(23.0, 37.0, elevation + (broad - 0.5) * 8.0 + patches * 3.0);
  float rocky = max(cliff, summit * 0.92);
  vec3 ground = mix(grass, stone, rocky);

  float dusting = smoothstep(40.2, 50.5, elevation + (broad - 0.5) * 7.0 + patches * 3.2) * (1.0 - cliff * 0.78);
  float snowline = mix(49.0, -2.0, uIslandSnow);
  float snow = smoothstep(snowline - 1.8, snowline + 3.5, elevation + (patches - 0.5) * 5.0);
  snow *= (1.0 - cliff * 0.73) * smoothstep(0.6, 2.5, elevation);
  vec3 powder = mix(vec3(0.54, 0.67, 0.72), vec3(0.78, 0.86, 0.87), grit * 0.55 + broad * 0.32);
  ground = mix(ground, powder, max(dusting, snow));
  return ground * mix(1.0, 0.66 + beach * 0.13 + snow * 0.21, uIslandWet);
}
`

function createTerrainGeometry(island: Island, detail: number) {
  const geometry = new PlaneGeometry(TERRAIN_RADIUS * 2, TERRAIN_RADIUS * 2, detail, detail)
  geometry.rotateX(-Math.PI / 2)
  const positions = geometry.attributes.position
  for (let i = 0; i < positions.count; i += 1) {
    const nx = positions.getX(i) / TERRAIN_RADIUS
    const nz = positions.getZ(i) / TERRAIN_RADIUS
    const x = nx * TERRAIN_RADIUS * (0.67 + 0.33 * nx ** 4)
    const z = nz * TERRAIN_RADIUS * (0.67 + 0.33 * nz ** 4)
    positions.setXYZ(i, x, island.height(x, z), z)
  }
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}

interface TerrainProps {
  island: Island
  detail?: number
  env?: EnvironmentRef
  snow?: number
  wet?: number
}

export function Terrain({ island, detail = 244, env, snow = 0, wet = 0 }: TerrainProps) {
  const geometry = useMemo(() => createTerrainGeometry(island, Math.max(96, Math.floor(detail))), [island, detail])
  const weather = useRef({ snow: { value: snow }, wet: { value: wet } })

  useFrame(() => {
    weather.current.snow.value = env?.current.snow ?? snow
    weather.current.wet.value = env?.current.wet ?? wet
  })

  const material = useMemo(() => {
    const surface = new MeshStandardMaterial({ roughness: 0.94 })
    surface.onBeforeCompile = (shader) => {
      shader.uniforms.uIslandSnow = weather.current.snow
      shader.uniforms.uIslandWet = weather.current.wet
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vIslandPosition;\nvarying vec3 vIslandNormal;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvIslandPosition = position;\nvIslandNormal = normal;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + terrainFragment)
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= terrainColor(vIslandPosition, normalize(vIslandNormal));')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.94, 0.31, uIslandWet * 0.85);')
    }
    return surface
  }, [])

  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => material.dispose(), [material])

  return <mesh name="Island terrain" geometry={geometry} material={material} castShadow receiveShadow />
}
