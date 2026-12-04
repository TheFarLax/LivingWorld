import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DynamicDrawUsage,
  LinearFilter,
  RepeatWrapping,
  RGBAFormat,
  ShaderMaterial,
  Vector3,
  type Mesh,
  type Points,
  type LineSegments,
} from 'three'
import type { EnvironmentRef } from '../simulation/environment'
import type { Quality } from '../simulation/store'

type AtmosphereProps = { quality: Quality; env: EnvironmentRef }

const skyVertex = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vDirection = world.xyz - cameraPosition;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const skyFragment = /* glsl */ `
  varying vec3 vDirection;
  uniform sampler2D uNoise;
  uniform float uElapsed, uDay, uCloud, uMist, uFlash, uWind, uQuality;
  uniform vec3 uSun, uSunColor, uTop, uHorizon;

  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  float softNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return texture2D(uNoise, (i + f + 0.5) / 256.0).r;
  }

  float cloudShape(vec2 p) {
    mat2 rotate = mat2(0.82, -0.57, 0.57, 0.82);
    float shape = softNoise(p * 0.43) * 0.55;
    p = rotate * p * 1.88 + vec2(19.3, 42.1);
    shape += softNoise(p * 0.55) * 0.25;
    p = rotate * p * 2.17 + vec2(6.8, -34.2);
    shape += softNoise(p * 0.58) * 0.14;
    if (uQuality > 0.5) shape += softNoise(rotate * p * 2.01) * 0.06;
    else shape += 0.03;
    return shape;
  }

  vec3 starField(vec3 ray, float solar) {
    vec2 uv = vec2(atan(ray.z, ray.x) * 118.0, asin(clamp(ray.y, -1.0, 1.0)) * 107.0);
    vec2 cell = floor(uv);
    float value = hash(cell);
    vec2 offset = 0.26 + 0.48 * vec2(hash(cell + 37.9), hash(cell - 18.6));
    float radius = mix(0.031, 0.097, pow(hash(cell + 10.4), 4.0));
    float core = 1.0 - smoothstep(radius * 0.16, radius + fwidth(uv.y) * 0.42, length(fract(uv) - offset));
    float glimmer = 0.86 + 0.14 * sin(uElapsed * 2.4 + value * 72.0);
    vec3 hue = mix(vec3(0.51, 0.67, 0.94), vec3(0.99, 0.85, 0.67), hash(cell - 11.4));
    return hue * core * glimmer * smoothstep(0.927, 0.999, value) * solar * 1.23;
  }

  void main() {
    vec3 ray = normalize(vDirection);
    float altitude = max(ray.y, 0.0);
    float towardSun = clamp(dot(ray, uSun), -1.0, 1.0);
    float solarAngle = sqrt(max(0.0, 2.0 * (1.0 - towardSun)));
    float blue = 1.0 - exp(-altitude * 17.0);
    float clear = 1.0 - smoothstep(0.25, 0.85, uCloud);
    vec3 azure = uTop * vec3(0.54, 1.12, 1.32);
    vec3 sky = mix(uHorizon, mix(uTop, azure, clear * uDay * 0.82), blue);
    float dusk = exp(-pow((uSun.y - 0.035) * 4.4, 2.0));
    float amber = dusk * smoothstep(-0.26, 0.04, uSun.y) * exp(-altitude * 7.0);
    vec3 warm = mix(vec3(0.97, 0.27, 0.116), uSunColor, 0.49);
    sky += warm * amber * (0.05 + 0.25 * pow(0.5 + 0.5 * towardSun, 3.3));
    sky += uSunColor * (0.07 * exp(-solarAngle * 4.0) + 0.29 * exp(-solarAngle * 13.0)) * smoothstep(-0.095, 0.028, uSun.y);
    float disk = 1.0 - smoothstep(0.016, 0.022, solarAngle);
    sky += mix(uSunColor, vec3(1.0, 0.98, 0.9), 0.48) * disk * 1.14 * smoothstep(-0.019, 0.003, ray.y);

    float starVisibility = (1.0 - smoothstep(0.0, 0.30, uDay)) * smoothstep(0.008, 0.175, altitude);
    if (starVisibility > 0.01) sky += starField(ray, starVisibility);

    vec3 moon = normalize(vec3(-uSun.x, max(0.28, -uSun.y + 0.11), -uSun.z));
    vec3 moonRight = normalize(cross(moon, vec3(0.0, 1.0, 0.0)));
    vec3 moonTop = normalize(cross(moonRight, moon));
    vec2 moonUV = vec2(dot(ray, moonRight), dot(ray, moonTop));
    if (dot(ray, moon) > 0.0) {
      float moonDisk = 1.0 - smoothstep(0.022, 0.024, length(moonUV));
      float crescent = smoothstep(0.019, 0.0215, length(moonUV - vec2(0.0105, 0.005)));
      float glow = exp(-length(moonUV) * 22.0) * 0.08;
      sky += vec3(0.68, 0.81, 1.0) * (moonDisk * crescent * 0.9 + glow) * (1.0 - smoothstep(0.0, 0.35, uDay));
    }

    if (ray.y > -0.016) {
      float layer = 0.34 + ray.y;
      vec2 flow = uElapsed * (0.014 + 0.048 * uWind) * vec2(0.74, -0.29);
      vec2 p = ray.xz / layer * 8.0 + vec2(4.2, 19.4) + cameraPosition.xz * 0.018 + flow;
      float bank = softNoise(p * 0.14 + vec2(12.4, 21.5));
      float shape = cloudShape(p) + (bank - 0.45) * 0.13;
      float stormCoverage = smoothstep(0.22, 0.95, uCloud);
      float threshold = mix(0.559, 0.296, pow(clamp(uCloud, 0.0, 1.0), 1.24));
      float horizonSoftening = mix(0.023, 0.0, smoothstep(0.0, 0.13, ray.y));
      float cloud = smoothstep(threshold - horizonSoftening, threshold + 0.078, shape);
      float cloudFade = smoothstep(-0.015, 0.045, ray.y);
      if (cloud > 0.002) {
        vec2 sunward = normalize(uSun.xz + vec2(0.0001));
        float neighbor = cloudShape(p + sunward * (0.56 + 0.82 * uCloud));
        float edgeLight = clamp((shape - neighbor) * 5.5 + 0.39, 0.0, 1.0);
        float densityShadow = smoothstep(threshold + 0.016, threshold + 0.23, shape);
        float heightGlint = softNoise(p * 1.28 + sunward * 0.68);
        float lit = clamp(edgeLight * 0.68 + (1.0 - densityShadow) * 0.44 + (heightGlint - 0.5) * 0.14, 0.0, 1.0);
        vec3 base = mix(vec3(0.17, 0.28, 0.39), vec3(0.075, 0.109, 0.158), stormCoverage);
        vec3 shade = mix(base, vec3(0.016, 0.026, 0.043), 1.0 - uDay);
        vec3 litCloud = mix(vec3(1.0, 0.93, 0.81), uSunColor, 0.31 + 0.38 * dusk);
        litCloud = mix(litCloud, vec3(0.26, 0.34, 0.39), stormCoverage * 0.83);
        litCloud *= mix(0.11, 1.0, uDay);
        vec3 cloudColor = mix(shade, litCloud, lit);
        cloudColor += uSunColor * exp(-solarAngle * 9.0) * (1.0 - densityShadow) * 0.6;
        cloudColor = mix(cloudColor, uHorizon, 0.52 * exp(-altitude * 19.0));
        sky = mix(sky, cloudColor, cloudFade * cloud * (0.95 + 0.05 * stormCoverage));
      }

      if (uQuality > 0.5) {
        vec2 highP = ray.xz / (0.56 + altitude) * 13.0 + vec2(13.7, -7.1) + flow * 0.49;
        float wisp = softNoise(vec2(highP.x * 0.45, highP.y * 2.82)) * 0.68;
        wisp += softNoise(vec2(highP.x * 0.9 + 11.1, highP.y * 4.7)) * 0.32;
        float veil = smoothstep(0.59, 0.87, wisp) * smoothstep(0.06, 0.37, altitude) * (1.0 - uCloud);
        sky = mix(sky, mix(uHorizon, uSunColor, 0.16) * 0.95, veil * 0.27 * uDay);
      }
    }

    float haze = exp(-abs(ray.y) * 6.7) * uMist;
    sky = mix(sky, uHorizon * 0.94, haze * 0.81);
    sky = mix(sky, vec3(0.58, 0.69, 0.89), uFlash * 0.55);
    sky += (hash(gl_FragCoord.xy) - 0.5) * 0.00125;
    gl_FragColor = vec4(max(sky, 0.0), 1.0);
    #include <colorspace_fragment>
  }
`

const rainVertex = /* glsl */ `
  attribute vec3 aOffset;
  attribute float aRandom;
  uniform float uElapsed, uWind, uIntensity, uDay;
  varying float vAlpha;
  varying float vTip;

  void main() {
    float speed = mix(22.0, 34.0, aRandom);
    vec2 slant = vec2(0.88, 0.46) * (0.82 + 6.9 * uWind);
    vec3 center = cameraPosition;
    vec3 pos = aOffset + mod(vec3(slant.x, -speed, slant.y) * uElapsed, vec3(132.0, 86.0, 132.0));
    pos = center + mod(pos - center + vec3(66.0, 38.0, 66.0), vec3(132.0, 86.0, 132.0)) - vec3(66.0, 38.0, 66.0);
    float distanceToEye = length(pos - center);
    float lengthFactor = mix(0.55, 1.68, aRandom) + 0.31 * uIntensity;
    vec3 trail = vec3(-slant.x / speed, 1.0, -slant.y / speed) * position.y * lengthFactor;
    vAlpha = smoothstep(1.1, 6.0, distanceToEye) * (1.0 - smoothstep(30.0, 69.0, distanceToEye));
    vAlpha *= smoothstep(0.0, 1.3, pos.y) * (0.33 + 0.67 * aRandom) * uIntensity;
    vAlpha *= smoothstep(0.0, 7.0, pos.y - center.y + 38.0) * smoothstep(0.0, 7.0, center.y + 48.0 - pos.y);
    vTip = position.y;
    gl_Position = projectionMatrix * viewMatrix * vec4(pos + trail, 1.0);
  }
`

const rainFragment = /* glsl */ `
  uniform float uDay, uFlash;
  varying float vAlpha, vTip;
  void main() {
    vec3 color = mix(vec3(0.25, 0.42, 0.56), vec3(0.65, 0.77, 0.81), uDay + uFlash);
    gl_FragColor = vec4(color, vAlpha * (1.0 - vTip * 0.79) * 0.65);
    #include <colorspace_fragment>
  }
`

const snowVertex = /* glsl */ `
  attribute float aRandom;
  uniform float uElapsed, uWind, uIntensity, uPixelRatio;
  varying float vAlpha, vRandom;

  void main() {
    float speed = mix(1.0, 3.5, aRandom);
    float drift = sin(uElapsed * (0.45 + aRandom * 0.63) + aRandom * 61.2);
    vec2 slant = vec2(0.86, 0.54) * (0.4 + 3.3 * uWind);
    vec3 center = cameraPosition;
    vec3 pos = position + mod(vec3(slant.x, -speed, slant.y) * uElapsed, vec3(108.0, 68.0, 108.0));
    pos.x += drift * (0.32 + 1.89 * aRandom);
    pos.z += cos(uElapsed * 0.42 + aRandom * 94.8) * 1.12;
    pos = center + mod(pos - center + vec3(54.0, 29.0, 54.0), vec3(108.0, 68.0, 108.0)) - vec3(54.0, 29.0, 54.0);
    vec4 view = viewMatrix * vec4(pos, 1.0);
    float depth = -view.z;
    float d = length(pos - center);
    vAlpha = uIntensity * smoothstep(0.9, 5.0, d) * (1.0 - smoothstep(34.0, 61.0, d));
    vAlpha *= smoothstep(-0.1, 0.7, pos.y) * (0.41 + aRandom * 0.59);
    vAlpha *= smoothstep(0.0, 5.0, pos.y - center.y + 29.0) * smoothstep(0.0, 5.0, center.y + 39.0 - pos.y);
    vRandom = aRandom;
    gl_PointSize = clamp((64.0 + aRandom * 79.0) / max(depth, 1.0) * uPixelRatio, 1.2, 9.2 * uPixelRatio);
    gl_Position = projectionMatrix * view;
  }
`

const snowFragment = /* glsl */ `
  uniform float uDay, uFlash;
  varying float vAlpha, vRandom;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float radius = length(p);
    float flake = (1.0 - smoothstep(0.10, 0.50, radius)) * 0.69;
    flake += (1.0 - smoothstep(0.019, 0.215, radius)) * 0.31;
    if (flake * vAlpha < 0.012) discard;
    vec3 color = mix(vec3(0.34, 0.46, 0.61), vec3(0.86, 0.93, 0.98), min(1.0, uDay + uFlash));
    gl_FragColor = vec4(color, flake * vAlpha * 0.92);
    #include <colorspace_fragment>
  }
`

const moteVertex = /* glsl */ `
  attribute float aRandom;
  uniform float uElapsed, uDay, uWind, uIntensity, uPixelRatio;
  varying float vAlpha, vRandom;
  void main() {
    float phase = uElapsed * (0.24 + aRandom * 0.34) + aRandom * 50.0;
    vec3 offset = vec3(sin(phase) * (0.45 + uWind * 1.8), cos(phase * 0.77) * 0.57, sin(phase * 0.83) * 0.34);
    vec4 view = modelViewMatrix * vec4(position + offset, 1.0);
    float depth = -view.z;
    float flicker = pow(0.5 + 0.5 * sin(uElapsed * (1.1 + aRandom * 0.5) + aRandom * 71.5), 3.0);
    vAlpha = smoothstep(1.6, 6.0, depth) * (1.0 - smoothstep(39.0, 78.0, depth));
    vAlpha *= flicker * uIntensity * mix(0.82, 0.22, uDay);
    vRandom = aRandom;
    gl_PointSize = clamp(mix(149.0, 72.0, uDay) / max(depth, 1.0), 1.12, 7.1) * uPixelRatio;
    gl_Position = projectionMatrix * view;
  }
`

const moteFragment = /* glsl */ `
  uniform float uDay;
  varying float vAlpha, vRandom;
  void main() {
    float i = 1.0 - smoothstep(0.01, 0.5, length(gl_PointCoord - 0.5));
    if (i * vAlpha < 0.009) discard;
    vec3 night = mix(vec3(0.64, 0.91, 0.24), vec3(1.0, 0.66, 0.20), vRandom);
    gl_FragColor = vec4(mix(night, vec3(1.0, 0.91, 0.54), uDay), i * vAlpha);
    #include <colorspace_fragment>
  }
`

const boltVertex = /* glsl */ `
  attribute float aStrength;
  varying float vStrength;
  void main() {
    vStrength = aStrength;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const boltFragment = /* glsl */ `
  uniform float uFlash;
  varying float vStrength;
  void main() {
    gl_FragColor = vec4(vec3(1.45, 2.58, 4.4), uFlash * vStrength);
    #include <colorspace_fragment>
  }
`

const dropCounts = { low: 2700, medium: 5400, high: 8700 }
const flakeCounts = { low: 820, medium: 1480, high: 2250 }
const moteCounts = { low: 140, medium: 300, high: 470 }

function randomNumber(index: number) {
  let value = Math.imul(index + 17, 0x85ebca6b)
  value = Math.imul(value ^ (value >>> 16), 0xc2b2ae35)
  return ((value ^ (value >>> 13)) >>> 0) / 4294967296
}

function makeCloudNoise() {
  const size = 256
  const pixels = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i += 1) {
    const value = Math.floor(randomNumber(i) * 256)
    pixels.fill(value, i * 4, i * 4 + 3)
    pixels[i * 4 + 3] = 255
  }
  const texture = new DataTexture(pixels, size, size, RGBAFormat)
  texture.minFilter = LinearFilter
  texture.magFilter = LinearFilter
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.needsUpdate = true
  return texture
}

function makeWeatherGeometry(kind: 'rain' | 'snow' | 'motes', count: number) {
  const rain = kind === 'rain'
  const motes = kind === 'motes'
  const stride = rain ? 2 : 1
  const geometry = new BufferGeometry()
  const positions = new Float32Array(count * stride * 3)
  const randomness = new Float32Array(count * stride)
  const offsets = rain ? new Float32Array(positions.length) : positions

  for (let i = 0; i < count; i += 1) {
    const rx = randomNumber(i * 4 + 2)
    const ry = randomNumber(i * 4 + 3)
    const rz = randomNumber(i * 4 + 4)
    const variation = randomNumber(i * 4 + 5)
    const x = rx * (rain ? 132 : 108) - 54
    const y = ry * (rain ? 86 : 68) - 22
    const z = rz * (rain ? 132 : 108) - 54

    for (let vertex = 0; vertex < stride; vertex += 1) {
      const index = i * stride + vertex
      offsets[index * 3] = motes ? (rx - 0.5) * 83 + 3 : x
      offsets[index * 3 + 1] = motes ? 2.6 + ry * ry * 29 : y
      offsets[index * 3 + 2] = motes ? (rz - 0.5) * 62 + 4 : z
      if (rain) positions[index * 3 + 1] = vertex
      randomness[index] = variation
    }
  }

  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('aRandom', new BufferAttribute(randomness, 1))
  if (rain) geometry.setAttribute('aOffset', new BufferAttribute(offsets, 3))
  return geometry
}

function makeBoltGeometry() {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(60 * 3), 3).setUsage(DynamicDrawUsage))
  geometry.setAttribute('aStrength', new BufferAttribute(new Float32Array(60), 1).setUsage(DynamicDrawUsage))
  geometry.setDrawRange(0, 0)
  return geometry
}

function placeBolt(geometry: BufferGeometry, seed: number) {
  const positions = geometry.getAttribute('position')
  const strengths = geometry.getAttribute('aStrength')
  let index = 0
  let randomIndex = seed * 79
  const next = () => randomNumber(randomIndex++)
  const originX = -81 + next() * 50
  const originZ = -142 + next() * 27
  const vertex = (point: Vector3, strength: number) => {
    positions.setXYZ(index, point.x, point.y, point.z)
    strengths.setX(index, strength)
    index += 1
  }

  const sections = 15
  let current = new Vector3(originX, 69, originZ)
  for (let i = 0; i < sections; i += 1) {
    const finish = current.clone().add(new Vector3((next() - 0.5) * 8.5, -(3.1 + next() * 2.8), (next() - 0.5) * 6.0))
    vertex(current, 0.95)
    vertex(finish, 0.95)
    if (i === 3 || i === 7 || i === 10) {
      let fork = finish
      const direction = next() < 0.5 ? -1 : 1
      for (let j = 0; j < 4; j += 1) {
        const end = fork.clone().add(new Vector3(direction * (0.8 + next() * 4.6), -(1.35 + next() * 2.6), (next() - 0.5) * 4.1))
        vertex(fork, 0.46 - j * 0.09)
        vertex(end, 0.36 - j * 0.085)
        fork = end
      }
    }
    current = finish
  }

  positions.needsUpdate = true
  strengths.needsUpdate = true
  geometry.setDrawRange(0, index)
}

export function Atmosphere({ quality, env }: AtmosphereProps) {
  const dome = useRef<Mesh>(null)
  const rain = useRef<LineSegments>(null)
  const snow = useRef<Points>(null)
  const bolt = useRef<LineSegments>(null)
  const lastBolt = useRef(-10)
  const clouds = useMemo(makeCloudNoise, [])
  const boltGeometry = useMemo(makeBoltGeometry, [])
  const presets = useMemo(() => ({
    rain: makeWeatherGeometry('rain', dropCounts[quality]),
    snow: makeWeatherGeometry('snow', flakeCounts[quality]),
    motes: makeWeatherGeometry('motes', moteCounts[quality]),
  }), [quality])

  const materials = useMemo(() => {
    const common = {
      uElapsed: { value: 0 },
      uWind: { value: 0.3 },
      uDay: { value: 1 },
      uFlash: { value: 0 },
      uPixelRatio: { value: 1 },
    }
    const particles = { transparent: true, depthWrite: false, toneMapped: false }

    return {
      sky: new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        toneMapped: false,
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
        uniforms: {
          ...common,
          uSun: { value: new Vector3(-0.75, 0.42, -0.44).normalize() },
          uSunColor: { value: new Color('#ffdaad') },
          uTop: { value: new Color('#407f9d') },
          uHorizon: { value: new Color('#c8dcd8') },
          uMist: { value: 0 },
          uCloud: { value: 0.22 },
          uQuality: { value: 1 },
          uNoise: { value: clouds },
        },
      }),
      rain: new ShaderMaterial({
        ...particles,
        vertexShader: rainVertex,
        fragmentShader: rainFragment,
        uniforms: { ...common, uIntensity: { value: 0 } },
      }),
      snow: new ShaderMaterial({
        ...particles,
        vertexShader: snowVertex,
        fragmentShader: snowFragment,
        uniforms: { ...common, uIntensity: { value: 0 } },
      }),
      motes: new ShaderMaterial({
        ...particles,
        blending: AdditiveBlending,
        vertexShader: moteVertex,
        fragmentShader: moteFragment,
        uniforms: { ...common, uIntensity: { value: 0 } },
      }),
      bolt: new ShaderMaterial({
        ...particles,
        blending: AdditiveBlending,
        vertexShader: boltVertex,
        fragmentShader: boltFragment,
        uniforms: { ...common },
      }),
      common,
    }
  }, [clouds])

  useEffect(() => () => clouds.dispose(), [clouds])
  useEffect(() => () => boltGeometry.dispose(), [boltGeometry])
  useEffect(() => () => {
    presets.rain.dispose()
    presets.snow.dispose()
    presets.motes.dispose()
  }, [presets])
  useEffect(() => () => {
    materials.sky.dispose()
    materials.rain.dispose()
    materials.snow.dispose()
    materials.motes.dispose()
    materials.bolt.dispose()
  }, [materials])

  useFrame(({ camera, gl }) => {
    const current = env.current
    if (!current) return
    dome.current?.position.copy(camera.position)
    const { common, sky } = materials
    common.uElapsed.value = current.elapsed
    common.uWind.value = current.wind
    common.uDay.value = current.day
    common.uFlash.value = current.lightning
    common.uPixelRatio.value = Math.min(1.8, gl.getPixelRatio())
    sky.uniforms.uSun.value.copy(current.sun)
    sky.uniforms.uSunColor.value.copy(current.sunColor)
    sky.uniforms.uTop.value.copy(current.skyTop)
    sky.uniforms.uHorizon.value.copy(current.skyHorizon)
    sky.uniforms.uMist.value = current.mist
    sky.uniforms.uCloud.value = current.cloud
    sky.uniforms.uQuality.value = quality === 'low' ? 0 : 1
    materials.rain.uniforms.uIntensity.value = current.rain
    materials.snow.uniforms.uIntensity.value = current.snow
    materials.motes.uniforms.uIntensity.value = 1 - Math.max(current.rain, current.snow, current.mist * 0.55)
    if (rain.current) rain.current.visible = current.rain > 0.015
    if (snow.current) snow.current.visible = current.snow > 0.015
    if (bolt.current) {
      bolt.current.visible = current.lightning > 0.04
      if (bolt.current.visible && current.elapsed - lastBolt.current > 1.5) {
        lastBolt.current = current.elapsed
        placeBolt(boltGeometry, Math.round(current.elapsed * 241))
      }
    }
  })

  return (
    <>
      <mesh ref={dome} material={materials.sky} renderOrder={-100} frustumCulled={false}>
        <sphereGeometry args={[410, 40, 24]} />
      </mesh>
      <lineSegments ref={rain} geometry={presets.rain} material={materials.rain} frustumCulled={false} renderOrder={8} />
      <points ref={snow} geometry={presets.snow} material={materials.snow} frustumCulled={false} renderOrder={9} />
      <points geometry={presets.motes} material={materials.motes} />
      <lineSegments ref={bolt} geometry={boltGeometry} material={materials.bolt} frustumCulled={false} renderOrder={7} />
    </>
  )
}
