import { useEffect, useRef } from 'react'
import type { EnvironmentRef } from './environment'
import { useWorld } from './store'

type NoiseVoice = { gain: GainNode; filter: BiquadFilterNode }
type Soundscape = {
  context: AudioContext
  master: GainNode
  ocean: NoiseVoice
  river: NoiseVoice
  wind: NoiseVoice
  rain: NoiseVoice
  thunder: NoiseVoice
}

function createSoundscape(): Soundscape {
  const context = new AudioContext()
  const master = context.createGain()
  master.gain.value = 0
  const compressor = context.createDynamicsCompressor()
  master.connect(compressor).connect(context.destination)

  function noise(filterType: BiquadFilterType, frequency: number, q: number): NoiseVoice {
    const buffer = context.createBuffer(1, context.sampleRate * 5, context.sampleRate)
    const samples = buffer.getChannelData(0)
    for (let i = 0; i < samples.length; i += 1) samples[i] = Math.random() * 2 - 1
    const source = context.createBufferSource()
    source.loop = true
    source.buffer = buffer
    const filter = context.createBiquadFilter()
    filter.type = filterType
    filter.frequency.value = frequency
    filter.Q.value = q
    const gain = context.createGain()
    gain.gain.value = 0
    source.connect(filter).connect(gain).connect(master)
    source.start()
    return { gain, filter }
  }

  return {
    context, master,
    ocean: noise('lowpass', 420, 0.42),
    river: noise('bandpass', 1150, 0.56),
    wind: noise('bandpass', 460, 0.82),
    rain: noise('highpass', 3700, 0.72),
    thunder: noise('lowpass', 85, 1.7),
  }
}

function call(sound: Soundscape, insect: boolean) {
  const { context, master } = sound
  const now = context.currentTime
  const pitch = insect ? 4300 + Math.random() * 480 : 1350 + Math.random() * 1550
  const chirps = insect ? 4 : 2 + Math.floor(Math.random() * 3)
  for (let i = 0; i < chirps; i += 1) {
    const start = now + i * (insect ? 0.064 : 0.115)
    const length = insect ? 0.036 : 0.089
    const oscillator = context.createOscillator()
    const voice = context.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(pitch * 0.91, start)
    oscillator.frequency.exponentialRampToValueAtTime(pitch * (insect ? 1.01 : 1.24), start + length * 0.35)
    oscillator.frequency.exponentialRampToValueAtTime(pitch * 0.75, start + length)
    voice.gain.setValueAtTime(0.0001, start)
    voice.gain.exponentialRampToValueAtTime(insect ? 0.010 : 0.018, start + length * 0.22)
    voice.gain.exponentialRampToValueAtTime(0.0001, start + length)
    oscillator.connect(voice).connect(master)
    oscillator.start(start)
    oscillator.stop(start + length)
    oscillator.onended = () => { oscillator.disconnect(); voice.disconnect() }
  }
}

export function Audio({ env }: { env: EnvironmentRef }) {
  const soundscape = useRef<Soundscape | null>(null)

  useEffect(() => {
    let nextCall = 0
    let lastThunder = -10
    const unsubscribe = useWorld.subscribe((state, previous) => {
      if (state.muted !== previous.muted && !state.muted) {
        try {
          soundscape.current ??= createSoundscape()
          void soundscape.current.context.resume().catch(() => {})
        } catch {
          useWorld.getState().setMuted(true)
        }
      }
    })
    const interval = window.setInterval(() => {
      const audio = soundscape.current
      if (!audio) return
      const { muted, paused, volume, view } = useWorld.getState()
      const frame = env.current
      const time = audio.context.currentTime
      const level = (voice: NoiseVoice, gain: number) => voice.gain.gain.setTargetAtTime(gain, time, 0.19)
      audio.master.gain.setTargetAtTime(muted || paused ? 0 : volume * 0.7, time, 0.12)
      level(audio.ocean, (view === 'overview' ? 0.26 : 0.12) * (0.78 + Math.sin(frame.elapsed * 0.42) * 0.22))
      level(audio.river, (view === 'river' ? 0.18 : 0.047) * (1 - frame.rain * 0.6))
      level(audio.wind, 0.025 + frame.wind * (0.13 + Math.sin(frame.elapsed * 0.57) * 0.06))
      level(audio.rain, frame.rain * 0.12)
      if (!muted && !paused && time > nextCall && frame.rain < 0.60) {
        call(audio, frame.day < 0.22)
        nextCall = time + 1.8 + Math.random() * 4.8
      }
      if (frame.lightning > 0.32 && time - lastThunder > 4) {
        lastThunder = time
        audio.thunder.gain.gain.setTargetAtTime(1.4, time + 0.40, 0.16)
        audio.thunder.gain.gain.setTargetAtTime(0, time + 0.87, 0.92)
      }
    }, 110)

    return () => {
      unsubscribe()
      window.clearInterval(interval)
      if (soundscape.current) void soundscape.current.context.close()
      soundscape.current = null
    }
  }, [env])

  return null
}
