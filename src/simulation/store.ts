import { create } from 'zustand'

export const weatherOptions = ['Sunny', 'Cloudy', 'Rain', 'Thunderstorm', 'Foggy', 'Snow'] as const
export type Weather = typeof weatherOptions[number]
export type Quality = 'low' | 'medium' | 'high'
export type View = 'overview' | 'river' | 'village' | 'summit'
export type CameraMode = 'explore' | 'cinematic' | 'showcase'
export type Discovery = { title: string; species: string; description: string }

export const initialSeed = 741928
export const initialTime = 16.65

type Simulation = {
  seed: number
  weather: Weather
  time: number
  liveClock: boolean
  wind: number
  paused: boolean
  quality: Quality
  mode: CameraMode
  view: View
  cameraRequest: number
  muted: boolean
  volume: number
  discovery: Discovery | null
  showcaseProgress: number
  setSeed: (seed?: number) => void
  setWeather: (weather: Weather) => void
  setTime: (time: number, manual?: boolean) => void
  setLiveClock: (liveClock: boolean) => void
  setWind: (wind: number) => void
  setPaused: (paused: boolean) => void
  setQuality: (quality: Quality) => void
  setMode: (mode: CameraMode) => void
  setView: (view: View) => void
  setMuted: (muted: boolean) => void
  setVolume: (volume: number) => void
  setDiscovery: (discovery: Discovery | null) => void
  setShowcaseProgress: (showcaseProgress: number) => void
}

const requestedSeed = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('seed')
const validSeed = requestedSeed && /^\d{1,10}$/.test(requestedSeed) && Number(requestedSeed) <= 0xffffffff
  ? Number(requestedSeed) : initialSeed

export const useWorld = create<Simulation>((set, get) => ({
  seed: validSeed,
  weather: 'Sunny',
  time: initialTime,
  liveClock: false,
  wind: 0.36,
  paused: false,
  quality: 'medium',
  mode: 'explore',
  view: 'overview',
  cameraRequest: 0,
  muted: true,
  volume: 0.55,
  discovery: null,
  showcaseProgress: 0,
  setSeed: (seed) => {
    const randomIndex = Math.floor(Math.random() * 900000)
    const alternativeIndex = randomIndex + Number(100000 + randomIndex === get().seed)
    const next = seed ?? (100000 + alternativeIndex % 900000)
    const url = new URL(window.location.href)
    url.searchParams.set('seed', String(next))
    window.history.replaceState(null, '', url)
    set((state) => ({
      seed: next, discovery: null, mode: 'explore', view: 'overview', cameraRequest: state.cameraRequest + 1,
    }))
  },
  setWeather: (weather) => set({ weather }),
  setTime: (time, manual = true) => set(manual ? { time, liveClock: false } : { time }),
  setLiveClock: (liveClock) => set({ liveClock }),
  setWind: (wind) => set({ wind }),
  setPaused: (paused) => set({ paused }),
  setQuality: (quality) => set({ quality }),
  setMode: (mode) => set((state) => ({
    mode,
    discovery: null,
    showcaseProgress: mode === 'showcase' ? 0 : state.showcaseProgress,
  })),
  setView: (view) => set((state) => ({ view, mode: 'explore', cameraRequest: state.cameraRequest + 1 })),
  setMuted: (muted) => set({ muted }),
  setVolume: (volume) => set({ volume }),
  setDiscovery: (discovery) => set({ discovery }),
  setShowcaseProgress: (showcaseProgress) => set({ showcaseProgress }),
}))
