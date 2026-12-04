import type { RefObject } from 'react'
import { Color, MathUtils, Vector3 } from 'three'
import type { Weather } from './store'
import { initialTime } from './store.ts'

export interface Environment {
  elapsed: number
  day: number
  time: number
  wind: number
  sun: Vector3
  fog: Color
  skyTop: Color
  skyHorizon: Color
  sunColor: Color
  cloud: number
  rain: number
  snow: number
  wet: number
  mist: number
  lightning: number
  storm: number
}

export type EnvironmentRef = RefObject<Environment>

const conditions = {
  Sunny: { cloud: 0.17, rain: 0, snow: 0, wet: 0, mist: 0.01, storm: 0, wind: 0.0 },
  Cloudy: { cloud: 0.72, rain: 0, snow: 0, wet: 0.12, mist: 0.19, storm: 0, wind: 0.10 },
  Rain: { cloud: 0.88, rain: 0.74, snow: 0, wet: 0.88, mist: 0.38, storm: 0, wind: 0.24 },
  Thunderstorm: { cloud: 1, rain: 1, snow: 0, wet: 1, mist: 0.45, storm: 1, wind: 0.60 },
  Foggy: { cloud: 0.50, rain: 0, snow: 0, wet: 0.32, mist: 1, storm: 0, wind: -0.22 },
  Snow: { cloud: 0.81, rain: 0, snow: 1, wet: 0.21, mist: 0.41, storm: 0, wind: 0.15 },
} satisfies Record<Weather, Record<string, number>>

const weatherKeys = ['cloud', 'rain', 'snow', 'wet', 'mist', 'storm'] as const

const topNight = new Color('#101735')
const topDay = new Color('#4c99c4')
const topTwilight = new Color('#4a6f9e')
const horizonNight = new Color('#293c65')
const horizonTwilight = new Color('#f1ad78')
const horizonDay = new Color('#c0dfdf')
const overcastTop = new Color('#526473')
const overcastHorizon = new Color('#a6b5ba')
const directDay = new Color('#fff1cf')
const directTwilight = new Color('#ffad70')
const directMoon = new Color('#a2c0ff')
const stormTop = new Color('#222b43')
const stormHorizon = new Color('#59687d')

export function createEnvironment(): Environment {
  const frame: Environment = {
    elapsed: 0, day: 1, time: initialTime, wind: 0.36, sun: new Vector3(),
    fog: new Color(), skyTop: new Color(), skyHorizon: new Color(), sunColor: new Color(),
    cloud: conditions.Sunny.cloud, rain: 0, snow: 0, wet: 0, mist: conditions.Sunny.mist, lightning: 0, storm: 0,
  }

  paintSky(frame)
  return frame
}

export function prepareShowcase(frame: Environment, time: number, wind: number) {
  const clear = conditions.Sunny
  for (const key of weatherKeys) frame[key] = clear[key]
  frame.time = time
  frame.wind = wind
  frame.lightning = 0
  paintSky(frame)
}

function paintSky(frame: Environment) {
  const angle = ((frame.time - 6) / 24) * Math.PI * 2
  const altitude = Math.sin(angle)
  frame.sun.set(Math.cos(angle), altitude * 0.92, 0.30 + altitude * 0.19).normalize()
  frame.day = MathUtils.smoothstep(altitude, -0.16, 0.30)
  const noon = MathUtils.smoothstep(altitude, 0.02, 0.66)
  const overcast = MathUtils.smoothstep(frame.cloud, 0.30, 0.97)
  frame.skyTop.copy(topNight).lerp(topTwilight, frame.day).lerp(topDay, noon)
    .lerp(overcastTop, overcast * frame.day * 0.8).lerp(stormTop, frame.storm * 0.80)
  frame.skyHorizon.copy(horizonNight).lerp(horizonTwilight, frame.day).lerp(horizonDay, noon)
    .lerp(overcastHorizon, overcast * (0.27 + frame.day * 0.63)).lerp(stormHorizon, frame.storm * 0.78)
  frame.sunColor.copy(directMoon).lerp(directTwilight, frame.day).lerp(directDay, noon)
  frame.fog.copy(frame.skyHorizon).lerp(frame.skyTop, 0.10)
}

export function updateEnvironment(
  frame: Environment, delta: number, weather: Weather, targetTime: number, userWind: number, paused: boolean,
) {
  if (!paused) frame.elapsed += delta
  const target = conditions[weather]

  for (const key of weatherKeys) {
    const rate = key === 'snow' || key === 'wet' ? 0.85 : 1.45
    frame[key] = MathUtils.damp(frame[key], target[key], rate, delta)
  }
  frame.wind = MathUtils.damp(frame.wind, MathUtils.clamp(userWind + target.wind, 0, 1), 1.6, delta)
  // Take the shorter path when the clock wraps across midnight.
  const difference = (targetTime - frame.time + 36) % 24 - 12
  frame.time = (frame.time + difference * (1 - Math.exp(-delta * 4.8)) + 24) % 24

  const flashCycle = frame.elapsed % 9.7
  const flash = Math.exp(-Math.pow((flashCycle - 6) / 0.075, 2))
    + 0.62 * Math.exp(-Math.pow((flashCycle - 6.22) / 0.14, 2))
  frame.lightning = frame.storm * flash

  paintSky(frame)
}
