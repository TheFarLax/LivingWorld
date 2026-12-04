import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Component, lazy, Suspense, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import { ACESFilmicToneMapping, PCFSoftShadowMap } from 'three'
import { Audio } from './simulation/Audio'
import { Camera, openingPosition } from './simulation/Camera'
import { createEnvironment } from './simulation/environment'
import { Lighting } from './simulation/Lighting'
import { useWorld } from './simulation/store'
import type { Quality } from './simulation/store'
import { Overlay } from './ui/Overlay'
import { Atmosphere } from './world/Atmosphere'
import { createIsland } from './world/island'
import { Terrain } from './world/Terrain'
import { Vegetation } from './world/Vegetation'
import { Village } from './world/Village'
import { Water } from './world/Water'
import { Wildlife } from './world/Wildlife'

const PostEffects = lazy(() => import('./simulation/PostEffects'))

const presets = {
  low: { detail: 145, dpr: 1, floor: 0.60 },
  medium: { detail: 210, dpr: 1.4, floor: 0.68 },
  high: { detail: 288, dpr: 1.85, floor: 0.82 },
}

function AdaptiveResolution({ quality }: { quality: Quality }) {
  const setDpr = useThree((state) => state.setDpr)
  const interval = useRef({ seconds: 0, frames: 0, scale: 0 })
  useFrame((_, delta) => {
    const sample = interval.current
    const { dpr, floor } = presets[quality]
    const maximum = Math.min(dpr, window.devicePixelRatio || 1)
    if (sample.scale === 0 || sample.scale > maximum || sample.scale < floor) {
      sample.scale = maximum
      setDpr(maximum)
    }
    sample.seconds += Math.min(delta, 0.25)
    sample.frames += 1
    if (sample.seconds < 2.8) return

    const average = sample.frames / sample.seconds
    const direction = average < 29 ? -0.13 : average > 53 ? 0.075 : 0
    const next = Math.min(maximum, Math.max(floor, sample.scale + direction))
    if (Math.abs(next - sample.scale) > 0.025) {
      sample.scale = next
      setDpr(next)
    }
    sample.seconds = 0
    sample.frames = 0
  })
  return null
}

function GraphicsMessage() {
  return (
    <main className="graphics-message">
      <h1>Living World</h1>
      <p>The island needs WebGL 2. Try a browser with hardware acceleration enabled.</p>
      <button onClick={() => window.location.reload()}>Reload island</button>
    </main>
  )
}

class GraphicsBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() { return { failed: true } }

  render() { return this.state.failed ? <GraphicsMessage /> : this.props.children }
}

export function App() {
  const seed = useWorld((state) => state.seed)
  const quality = useWorld((state) => state.quality)
  const setDiscovery = useWorld((state) => state.setDiscovery)
  const island = useMemo(() => createIsland(seed), [seed])
  const environment = useMemo(createEnvironment, [])
  const env = useRef(environment)

  return (
    <main className="app">
      <GraphicsBoundary>
        <div className="scene" aria-label="Interactive three-dimensional island">
          <Canvas
            shadows={quality !== 'low' ? { type: PCFSoftShadowMap } : false}
            dpr={Math.min(presets[quality].dpr, window.devicePixelRatio || 1)}
            camera={{ position: openingPosition, fov: 41, near: 0.38, far: 1690 }}
            gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
            fallback={<GraphicsMessage />}
          >
            <Lighting env={env} quality={quality} />
            <Atmosphere env={env} quality={quality} />
            <Terrain island={island} env={env} detail={presets[quality].detail} />
            <Water island={island} env={env} quality={quality} />
            <Vegetation island={island} env={env} quality={quality} />
            <Village island={island} env={env} quality={quality} />
            <Wildlife island={island} env={env} quality={quality} onDiscover={setDiscovery} />
            <Camera island={island} env={env} />
            <AdaptiveResolution quality={quality} key={quality} />
            {quality === 'high' && (
              <Suspense fallback={null}><PostEffects /></Suspense>
            )}
          </Canvas>
        </div>
        <Overlay island={island} />
        <Audio env={env} />
      </GraphicsBoundary>
    </main>
  )
}
