import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  FogExp2,
  LinearFilter,
  PlaneGeometry,
  RGBAFormat,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  Vector3,
} from 'three'
import type { EnvironmentRef } from '../simulation/environment'
import type { Quality } from '../simulation/store'
import { type Island, seededRandom, TERRAIN_RADIUS } from './island'

const heightOffset = 28
const heightRange = 108
const bathymetryExtent = TERRAIN_RADIUS + 28

const waterUniforms = () => ({
  uElapsed: { value: 0 },
  uDay: { value: 1 },
  uWind: { value: 0.35 },
  uCloud: { value: 0 },
  uRain: { value: 0 },
  uFogDensity: { value: 0.00135 },
  uLightning: { value: 0 },
  uSun: { value: new Vector3(0.5, 0.7, 0.5) },
  uSunColor: { value: new Color('#ffe4ab') },
  uSkyTop: { value: new Color('#548fae') },
  uSkyHorizon: { value: new Color('#efe0ba') },
  uFog: { value: new Color('#a2bec8') },
})

const atmosphere = /* glsl */ `
  uniform float uElapsed;
  uniform float uDay;
  uniform float uWind;
  uniform float uCloud;
  uniform float uRain;
  uniform float uFogDensity;
  uniform float uLightning;
  uniform vec3 uSun;
  uniform vec3 uSunColor;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyHorizon;
  uniform vec3 uFog;

  float hash21(vec2 p) {
    p = fract(p * vec2(.1031, .11369));
    p += dot(p, p.yx + 19.19);
    return fract((p.x + p.y) * p.x);
  }

  float waterNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1., 0.)), u.x),
               mix(hash21(i + vec2(0., 1.)), hash21(i + vec2(1., 1.)), u.x), u.y);
  }

  vec3 throughAir(vec3 color, float distanceFromCamera) {
    float opticalDepth = distanceFromCamera * uFogDensity;
    float haze = 1. - exp(-opticalDepth * opticalDepth - distanceFromCamera * .00045);
    return mix(color, uFog, clamp(haze, 0., 1.));
  }

  vec3 lightWater(vec3 color) {
    return color * mix(vec3(.16, .24, .37), vec3(1., 1., 1.), uDay)
      * mix(1., .72, uCloud) + uLightning * vec3(.18, .24, .32);
  }
`

const oceanVertex = /* glsl */ `
  uniform float uElapsed;
  uniform float uWind;
  uniform float uRain;
  varying vec3 vWorld;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.);
    vec2 p = world.xz;
    float amplitude = .09 + uWind * .17 + uRain * .10;
    world.y += amplitude * (.54 * sin(dot(p, vec2(.21, .27)) - uElapsed * .86)
      + .27 * sin(dot(p, vec2(-.34, .14)) - uElapsed * 1.11)
      + .19 * sin(dot(p, vec2(.16, -.49)) - uElapsed * 1.24));
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const oceanFragment = /* glsl */ `
  ${atmosphere}
  uniform sampler2D uHeight;
  uniform float uDetail;
  uniform vec3 uDeep;
  uniform vec3 uShelf;
  uniform vec3 uShallow;
  uniform vec3 uSand;
  uniform vec3 uForest;
  uniform vec3 uRock;
  uniform vec3 uFoam;

  varying vec3 vWorld;

  float terrainHeight(vec2 p) {
    vec2 uv = p / ${(bathymetryExtent * 2).toFixed(1)} + .5;
    float extent = max(abs(uv.x - .5), abs(uv.y - .5));
    if (extent > .498) return -21.;
    vec2 encoded = texture2D(uHeight, uv).rg;
    float height = dot(encoded, vec2(65280., 255.)) * ${heightRange.toFixed(1)} / 65535. - ${heightOffset.toFixed(1)};
    return mix(height, -21., smoothstep(.39, .498, extent));
  }

  vec2 slopeWave(vec2 p, vec2 direction, float frequency, float speed, float amplitude) {
    float phase = dot(p, direction) * frequency - uElapsed * speed;
    float crest = sin(phase) * .67 + sin(phase * 2. + .5) * .22;
    return direction * crest * amplitude;
  }

  vec2 rainSlope(vec2 p, float rate) {
    vec2 cell = floor(p);
    vec2 point = vec2(hash21(cell + 11.1), hash21(cell + 93.7)) * .44 + .28;
    vec2 fromDrop = (fract(p) - point);
    float radial = length(fromDrop);
    float age = fract(uElapsed * rate + hash21(cell + 24.5));
    float wave = radial - age * .49;
    float impulse = sin(wave * 48.) * smoothstep(-.13, 0., wave)
      * (1. - smoothstep(0., .073, wave)) * (1. - age);
    return fromDrop / max(radial, .045) * impulse;
  }

  void main() {
    vec2 p = vWorld.xz;
    float distanceFromCamera = distance(cameraPosition, vWorld);
    float horizon = 1. - smoothstep(385., 855., distanceFromCamera);
    if (horizon < .002) discard;
    float depth = max(-terrainHeight(p), 0.);
    float footprint = max(length(dFdx(p)), length(dFdy(p)));
    float rippleAmount = (1. - smoothstep(48., 180., distanceFromCamera)) * (1. - smoothstep(.14, .72, footprint));
    float distortion = sin(p.x * .042 + sin(p.y * .058)) * 2.4;
    vec2 wavePos = p + vec2(distortion, -distortion * .7);
    vec2 slope = slopeWave(wavePos, vec2(.63, .78), .29, .89, .125)
      + slopeWave(wavePos, vec2(-.92, .39), .42, 1.01, .075)
      + slopeWave(wavePos, vec2(.29, -.96), .76, 1.48, .052);
    if (rippleAmount > .008) {
      vec2 ripple = slopeWave(p, vec2(.75, .66), 1.52, 2.20, .092)
        + slopeWave(p, vec2(-.42, .91), 2.11, 2.49, .047);
      if (uDetail > .5) {
        ripple += slopeWave(p, vec2(.95, -.31), 3.15, 3.10, .039)
          + slopeWave(p, vec2(.20, .98), 5.6, 4.14, .044);
      }
      slope += ripple * rippleAmount;
    }
    slope *= (.56 + uWind * .79 + uRain * .54) * mix(.50, 1., smoothstep(0., 2.1, depth));
    slope *= 1. - smoothstep(92., 340., distanceFromCamera) * .83;
    if (uDetail > .5 && uRain > .08 && rippleAmount > .09) {
      slope += (rainSlope(p * 1.15, 1.32) + rainSlope(p * 1.24 + 22.2, 1.46))
        * uRain * rippleAmount * .12;
    }
    vec3 normal = normalize(vec3(slope.x, 1., slope.y));
    vec3 viewDir = normalize(cameraPosition - vWorld);
    vec3 reflection = reflect(-viewDir, normal);
    float fresnel = .03 + .71 * pow(1. - max(dot(normal, viewDir), 0.), 3.6);
    vec3 sky = mix(uSkyHorizon, uSkyTop, pow(clamp(reflection.y, 0., 1.), .54));
    if (uDetail > .5 && reflection.y > .05 && distanceFromCamera < 280.) {
      vec2 cloudFlow = uElapsed * (.014 + .048 * uWind) * vec2(.74, -.29);
      vec2 cloudPoint = reflection.xz / (.24 + reflection.y) * 12.
        + vec2(4.2, 19.4) + cameraPosition.xz * .022 + cloudFlow;
      float cloudShape = waterNoise(cloudPoint * .53) * .76 + waterNoise(cloudPoint * 1.12) * .24;
      float cloud = smoothstep(mix(.61, .35, uCloud), mix(.84, .62, uCloud), cloudShape);
      vec3 cloudColor = mix(uSkyHorizon * 1.15, uSkyHorizon * .48, uCloud) * mix(.58, 1., uDay);
      sky = mix(sky, cloudColor, cloud * .66 * (1. - smoothstep(190., 280., distanceFromCamera)));
    }

    vec3 body = mix(uDeep, uShelf, 1. - smoothstep(2.2, 13.6, depth));
    body = mix(body, uShallow, 1. - smoothstep(.15, 4.85, depth));
    if (depth < 4.9) {
      float floorRipple = waterNoise(p * .18 + slope * 9.) * .6 + waterNoise(p * .69 + slope * 4.) * .4;
      float causticA = sin(dot(p, vec2(1.15, .69)) + sin(p.y * 1.02 + uElapsed * .78));
      float causticB = sin(dot(p, vec2(-.82, 1.31)) + sin(p.x * .83 - uElapsed * .62));
      float caustic = pow(1. - abs(causticA * causticB), 10.);
      float sandBed = (1. - smoothstep(.12, 4.9, depth)) * (.24 + floorRipple * .28 + caustic * .14);
      body = mix(body, uSand, sandBed);
    }

    // The nearby reflection follows the real coastline and mountain height field.
    if (uDetail > .5 && depth < 9. && reflection.y < .76 && reflection.y > -.06) {
      float hit = 0.;
      float hitHeight = 0.;
      float reflectedHeight = max(reflection.y, .02);
      for (int i = 1; i <= 7; i++) {
        float stepSize = float(i);
        float travel = stepSize * stepSize * .68;
        float sampleHeight = terrainHeight(p + reflection.xz * travel);
        float collision = smoothstep(-.4, .85, sampleHeight - travel * reflectedHeight);
        hitHeight += sampleHeight * collision * (1. - hit);
        hit = max(hit, collision);
        if (hit > .96) break;
      }
      vec3 silhouette = mix(uForest, uRock, smoothstep(8., 31., hitHeight));
      sky = mix(sky, lightWater(silhouette), hit * .68 * (1. - smoothstep(6., 9., depth)));
      fresnel = max(fresnel, hit * .13);
    }

    vec3 filteredSky = sky * vec3(.58, .76, .90);
    vec3 water = mix(lightWater(body), filteredSky, fresnel * .59);
    float reflectedSun = max(dot(normalize(reflection), uSun), 0.);
    float sunVisible = smoothstep(-.06, .14, uSun.y) * (.09 + uDay * .91) * (1. - uCloud * .90);
    float broadGlint = pow(reflectedSun, 21.) * .20;
    float fineGlint = pow(reflectedSun, mix(105., 210., rippleAmount)) * .82;
    float sparkle = 0.;
    if (sunVisible > .035 && reflectedSun > .91 && rippleAmount > .02) {
      sparkle = smoothstep(.68, .91, waterNoise(p * 3.35 + slope * 13.));
    }
    water += uSunColor * sunVisible * (broadGlint + fineGlint * (.42 + sparkle * .64));
    if (uDay < .36) {
      vec3 moon = normalize(vec3(-uSun.x, max(.28, -uSun.y + .11), -uSun.z));
      float reflectedMoon = max(dot(reflection, moon), 0.);
      float moonGlint = pow(reflectedMoon, 24.) * .075 + pow(reflectedMoon, 112.) * .18;
      water += vec3(.33, .51, .86) * moonGlint * (1. - smoothstep(0., .36, uDay)) * (1. - uCloud * .80);
    }
    float silverRipple = smoothstep(.09, .18, slope.y - slope.x * .32) * .025;
    water += silverRipple * sky * (.18 + uDay * .82);

    // Shore break rolls inward over the shallows, including rocks and headlands.
    if (depth < 3.2) {
      float recess = waterNoise(p * .21);
      float surfPhase = depth * 2.65 + uElapsed * .89 + recess * 2.45;
      float surf = pow(.5 + .5 * sin(surfPhase), 14.);
      float bubble = waterNoise(p * 2.85 + vec2(uElapsed * .20, uElapsed * -.15));
      float foamChop = smoothstep(.34, .78, bubble * .78 + recess * .38);
      float offshore = surf * foamChop * (1. - smoothstep(.9, 3.2, depth));
      float edge = (1. - smoothstep(.06, .60, depth)) * (.28 + foamChop * .55);
      float foam = clamp((offshore * .81 + edge) * (.72 + uWind * .36), 0., .88);
      water = mix(water, lightWater(uFoam), foam);
    }
    float airDistance = distanceFromCamera * mix(.79, 1., smoothstep(.002, .008, uFogDensity));
    gl_FragColor = vec4(throughAir(water, airDistance), horizon);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

const riverVertex = /* glsl */ `
  attribute float aCascade;
  uniform float uElapsed;
  varying vec3 vWorld;
  varying vec3 vSurfaceNormal;
  varying vec2 vRiver;
  varying float vCascade;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.);
    world.y += sin(uv.y * 2.4 - uElapsed * 5.2 + uv.x * 9.) * .028;
    vWorld = world.xyz;
    vSurfaceNormal = normalize(mat3(modelMatrix) * normal);
    vRiver = uv;
    vCascade = aCascade;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const riverFragment = /* glsl */ `
  ${atmosphere}
  uniform vec3 uChannel;
  uniform vec3 uCurrent;
  uniform vec3 uWhite;
  uniform vec3 uPearl;
  uniform float uOutletZ;
  uniform vec2 uLanding;
  varying vec3 vWorld;
  varying vec3 vSurfaceNormal;
  varying vec2 vRiver;
  varying float vCascade;

  void main() {
    vec2 p = vRiver;
    float lip = (waterNoise(vWorld.xz * .55) - .5) * 1.25;
    float estuary = 1. - smoothstep(uOutletZ - 11.2, uOutletZ - 4.55, vWorld.z + lip);
    if (estuary < .002) discard;
    float distanceFromCamera = distance(cameraPosition, vWorld);
    vec3 viewDir = normalize(cameraPosition - vWorld);
    float f = pow(1. - max(dot(viewDir, normalize(vSurfaceNormal)), 0.), 2.7);
    float flowTime = uElapsed * (2.4 + .73 * uRain);
    float rapid = waterNoise(vec2(p.x * 9.4, p.y * .86 - flowTime));
    float streak = waterNoise(vec2(p.x * 17.3 + rapid * .4, p.y * .29 - flowTime * .55));
    float whiteFleck = smoothstep(.58, .83, rapid * .58 + streak * .42);
    vec3 river = mix(uChannel, uCurrent, rapid * .42 + streak * .27);
    float edge = smoothstep(.66, 1., abs(2. * p.x - 1.));
    float lowerChannel = smoothstep(uLanding.y + 3., uLanding.y + 17., vWorld.z);
    river = mix(lightWater(river), uSkyTop, f * .26);
    river = mix(river, lightWater(uWhite), whiteFleck * (.22 + edge * .31) * mix(1., .30, lowerChannel));
    river = mix(river, lightWater(uCurrent), edge * .23);

    float plunge = length((vWorld.xz - uLanding) * vec2(.64, .30));
    float bottomFoam = (1. - smoothstep(.45, 1.85, plunge))
      * (.25 + waterNoise(vec2(p.x * 12., p.y - flowTime))* .62);
    river = mix(river, lightWater(uWhite), bottomFoam * (1. - edge * .48));

    // Long filaments resolve into shorter bright streaks as the water breaks up.
    float sheet = waterNoise(vec2(p.x * 18.5, p.y * .27 - flowTime * 1.20));
    float filament = waterNoise(vec2(p.x * 37. - sheet * 1.25, p.y * .47 - flowTime * 1.78));
    float drops = waterNoise(vec2(p.x * 25. + sheet * 1.92, p.y * 1.37 - flowTime * 2.31));
    float strands = sin(p.x * 112. + sheet * 3. + sin(p.y * .37)) * .055;
    float brightness = sheet * .30 + filament * .47 + drops * .23 + strands;
    vec3 falling = mix(uCurrent, uWhite, smoothstep(.15, .76, brightness));
    falling = mix(falling, uPearl, smoothstep(.65, .84, filament) * .72);
    falling = mix(falling, uPearl, bottomFoam * .70);
    float tornEdge = smoothstep(.35, .77, filament + drops * .25);
    float cascadeStrength = vCascade * (1. - edge * (.53 - tornEdge * .38));
    river = mix(river, lightWater(falling), cascadeStrength);
    gl_FragColor = vec4(throughAir(river, distanceFromCamera), estuary);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

const mistVertex = /* glsl */ `
  uniform float uElapsed;
  uniform float uWind;
  uniform float uViewport;
  attribute vec4 aParticle;
  varying float vAlpha;
  varying float vSpray;
  varying float vNoise;

  void main() {
    float spray = step(.50, aParticle.w);
    float progress = fract(aParticle.x + uElapsed * mix(.22, .80, spray) * (.78 + aParticle.w * .57));
    float angle = aParticle.y * 6.2831853;
    vec3 drift = vec3(cos(angle), 0., sin(angle));
    vec3 point = position;
    point.xyz += drift * (.22 + aParticle.z * .96 + progress * mix(2.65, 3.65, spray));
    point.x += uWind * progress * 2.05;
    point.z += progress * 1.28;
    point.y += mix(.28 + progress * 2.55, .15 + sin(progress * 3.1415926) * (1.35 + aParticle.z * 1.04), spray);
    vec4 eye = modelViewMatrix * vec4(point, 1.);
    float size = mix((.71 + aParticle.z * 1.0 + progress * 2.7), (.095 + aParticle.z * .10), spray);
    gl_PointSize = clamp(size * uViewport / max(5., -eye.z), 1., 96.);
    gl_Position = projectionMatrix * eye;
    vAlpha = mix(.12, .4, spray) * smoothstep(0., .20, progress) * (1. - smoothstep(.40, 1., progress));
    vSpray = spray;
    vNoise = aParticle.z;
  }
`

const mistFragment = /* glsl */ `
  uniform float uDay;
  uniform vec3 uSkyHorizon;
  varying float vAlpha;
  varying float vSpray;
  varying float vNoise;

  void main() {
    vec2 p = gl_PointCoord * 2. - 1.;
    float radius = dot(p, p);
    if (radius > 1.) discard;
    float shape = 1. - smoothstep(.07, 1., radius);
    shape *= mix(.80 + .20 * sin(p.x * 8. + p.y * 3. + vNoise * 14.) * sin(p.y * 8.), 1., vSpray);
    vec3 color = mix(vec3(.14, .29, .42), vec3(.78, .97, 1.), uDay);
    gl_FragColor = vec4(mix(color, uSkyHorizon, .11), shape * vAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

function heightTexture(island: Island, size: number) {
  const data = new Uint8Array(size * size * 4)
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const x = ((column + .5) / size * 2 - 1) * bathymetryExtent
      const z = ((row + .5) / size * 2 - 1) * bathymetryExtent
      const mapped = Math.min(1, Math.max(0, (island.height(x, z) + heightOffset) / heightRange))
      const value = Math.round(mapped * 65535)
      const offset = (row * size + column) * 4
      data[offset] = value >> 8
      data[offset + 1] = value & 255
      data[offset + 3] = 255
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType)
  texture.magFilter = LinearFilter
  texture.minFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

function oceanGeometry(quality: Quality) {
  const segments = { low: 72, medium: 104, high: 136 }[quality]
  const geometry = new PlaneGeometry(2, 2, segments, segments).rotateX(-Math.PI / 2)
  const positions = geometry.getAttribute('position')
  const shoreExtent = 96
  const detail = 0.63
  const shoreScale = shoreExtent / detail
  const openOceanScale = (1050 - shoreScale) / ((1 - detail) ** 2)
  const spread = (value: number) => {
    const stretch = Math.max(0, Math.abs(value) - detail) ** 2 * openOceanScale
    return value * shoreScale + Math.sign(value) * stretch
  }

  for (let vertex = 0; vertex < positions.count; vertex++) {
    positions.setXYZ(vertex, spread(positions.getX(vertex)), 0, spread(positions.getZ(vertex)))
  }
  return geometry
}

function riverGeometry(island: Island) {
  const first = island.river[0]
  const last = island.river[island.river.length - 1]
  const fallTop = island.waterfall.top.z
  const fallBottom = island.waterfall.bottom.z
  const positions: number[] = []
  const coordinates: number[] = []
  const cascades: number[] = []
  const indices: number[] = []
  const columns = 8
  const rows = Math.ceil((last.z - first.z) / .36)
  let previous = first
  let distance = 0

  for (let row = 0; row <= rows; row++) {
    const z = first.z + (last.z - first.z) * row / rows
    const current = island.riverAt(z)
    const prior = island.riverAt(Math.max(first.z, z - .45))
    const next = island.riverAt(Math.min(last.z, z + .45))
    const dx = next.x - prior.x
    const dz = next.z - prior.z
    const length = Math.hypot(dx, dz) || 1
    distance += Math.hypot(current.x - previous.x, current.y - previous.y, current.z - previous.z)
    previous = current

    const entering = Math.min(1, Math.max(0, (z - fallTop + .22) / .7))
    const leaving = Math.min(1, Math.max(0, (fallBottom + .88 - z) / 1.17))
    const cascade = entering * leaving
    const widthDirectionX = dz / length * (1 - cascade) + cascade
    const widthDirectionZ = -dx / length * (1 - cascade)
    const outletDepth = Math.max(0, z - last.z + 5) / 5 * .54
    for (let column = 0; column <= columns; column++) {
      const u = column / columns
      const offset = (u * 2 - 1) * current.width * .95
      const ridge = Math.sin(u * Math.PI * 4.5 + z * .38) * cascade * .11
      positions.push(current.x + widthDirectionX * offset, current.y + .075 + ridge - outletDepth, z + widthDirectionZ * offset)
      coordinates.push(u, distance)
      cascades.push(cascade)

      if (column < columns && row < rows) {
        const a = row * (columns + 1) + column
        const b = a + 1
        const c = a + columns + 1
        const d = c + 1
        indices.push(a, c, b, b, c, d)
      }
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(coordinates), 2))
  geometry.setAttribute('aCascade', new BufferAttribute(new Float32Array(cascades), 1))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function mistGeometry(island: Island, count: number) {
  const positions = new Float32Array(count * 3)
  const particles = new Float32Array(count * 4)
  const { x, y, z } = island.waterfall.bottom
  const next = seededRandom(island.seed ^ 0x70293e21)

  for (let index = 0; index < count; index++) {
    positions.set([x, y + .10, z + .40], index * 3)
    particles.set([next(), next(), next(), next()], index * 4)
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('aParticle', new BufferAttribute(particles, 4))
  return geometry
}

export function Water({ island, quality, env }: { island: Island; quality: Quality; env: EnvironmentRef }) {
  const settings = useMemo(() => {
    const uniforms = waterUniforms()
    const coast = heightTexture(island, { low: 176, medium: 208, high: 280 }[quality])
    const ocean = oceanGeometry(quality)
    const river = riverGeometry(island)
    const mist = mistGeometry(island, quality === 'low' ? 26 : 57)
    const oceanMaterial = new ShaderMaterial({
      vertexShader: oceanVertex,
      fragmentShader: oceanFragment,
      transparent: true,
      uniforms: {
        ...uniforms,
        uHeight: { value: coast },
        uDetail: { value: quality === 'low' ? 0 : 1 },
        uDeep: { value: new Color('#123e5b') },
        uShelf: { value: new Color('#1c7583') },
        uShallow: { value: new Color('#4bbbaf') },
        uSand: { value: new Color('#a1d8bd') },
        uForest: { value: new Color('#244c45') },
        uRock: { value: new Color('#627675') },
        uFoam: { value: new Color('#d4f6ed') },
      },
    })
    const riverMaterial = new ShaderMaterial({
      vertexShader: riverVertex,
      fragmentShader: riverFragment,
      side: DoubleSide,
      transparent: true,
      forceSinglePass: true,
      uniforms: {
        ...uniforms,
        uLanding: { value: new Vector2(island.waterfall.bottom.x, island.waterfall.bottom.z) },
        uOutletZ: { value: island.river[island.river.length - 1].z },
        uChannel: { value: new Color('#215f68') },
        uCurrent: { value: new Color('#469e9b') },
        uWhite: { value: new Color('#daf9ee') },
        uPearl: { value: new Color('#f5fff7') },
      },
    })
    const mistMaterial = new ShaderMaterial({
      vertexShader: mistVertex,
      fragmentShader: mistFragment,
      transparent: true,
      depthWrite: false,
      uniforms: { ...uniforms, uViewport: { value: 750 } },
    })
    return { coast, ocean, river, mist, oceanMaterial, riverMaterial, mistMaterial, uniforms }
  }, [island, quality])

  useEffect(() => () => {
    settings.coast.dispose()
    settings.ocean.dispose()
    settings.river.dispose()
    settings.mist.dispose()
    settings.oceanMaterial.dispose()
    settings.riverMaterial.dispose()
    settings.mistMaterial.dispose()
  }, [settings])

  useFrame(({ gl, size, scene }) => {
    const frame = env.current
    const uniforms = settings.uniforms
    uniforms.uElapsed.value = frame.elapsed
    uniforms.uDay.value = frame.day
    uniforms.uWind.value = frame.wind
    uniforms.uCloud.value = frame.cloud
    uniforms.uRain.value = frame.rain
    if (scene.fog instanceof FogExp2) uniforms.uFogDensity.value = scene.fog.density
    uniforms.uLightning.value = frame.lightning
    uniforms.uSun.value.copy(frame.sun)
    uniforms.uSunColor.value.copy(frame.sunColor)
    uniforms.uSkyTop.value.copy(frame.skyTop)
    uniforms.uSkyHorizon.value.copy(frame.skyHorizon)
    uniforms.uFog.value.copy(frame.fog)
    settings.mistMaterial.uniforms.uViewport.value = size.height * gl.getPixelRatio() * 1.20
  })

  return (
    <group dispose={null}>
      <mesh geometry={settings.ocean} material={settings.oceanMaterial} renderOrder={1} />
      <mesh geometry={settings.river} material={settings.riverMaterial} renderOrder={2} />
      <points geometry={settings.mist} material={settings.mistMaterial} renderOrder={5} frustumCulled={false} />
    </group>
  )
}
