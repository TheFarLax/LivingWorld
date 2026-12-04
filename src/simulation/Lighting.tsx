import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Color, FogExp2, HemisphereLight, DirectionalLight, MathUtils } from 'three'
import type { EnvironmentRef } from './environment'
import { updateEnvironment } from './environment'
import { useWorld } from './store'
import type { Quality } from './store'

const grassBounce = new Color('#859b84')
const blueNight = new Color('#34477c')
const blueDay = new Color('#d1e7f2')
const lightningColor = new Color('#deedff')

export function Lighting({ env, quality }: { env: EnvironmentRef; quality: Quality }) {
  const scene = useThree((state) => state.scene)
  const shadowMap = useThree((state) => state.gl.shadowMap)
  const shadowFrame = useRef(0)
  const directional = useRef<DirectionalLight>(null)
  const hemi = useRef<HemisphereLight>(null)
  const fog = useMemo(() => new FogExp2('#b7d6df', 0.0018), [])
  const clockTarget = useRef(useWorld.getState().time)
  const lastPublished = useRef(useWorld.getState().time)

  useEffect(() => {
    scene.fog = fog
    return () => { if (scene.fog === fog) scene.fog = null }
  }, [fog, scene])

  useEffect(() => {
    const original = shadowMap.autoUpdate
    shadowMap.autoUpdate = false
    shadowMap.needsUpdate = true
    return () => { shadowMap.autoUpdate = original }
  }, [quality, shadowMap])

  useFrame((_, seconds) => {
    const delta = Math.min(seconds, 0.36)
    const state = useWorld.getState()

    if (state.liveClock && !state.paused && state.mode !== 'showcase') {
      if (state.time !== lastPublished.current) clockTarget.current = state.time
      clockTarget.current = (clockTarget.current + delta * 0.055) % 24
      if (Math.abs(clockTarget.current - lastPublished.current) > 0.018) {
        lastPublished.current = clockTarget.current
        state.setTime(clockTarget.current, false)
      }
    } else {
      clockTarget.current = state.time
      lastPublished.current = state.time
    }

    const frame = env.current
    if (quality !== 'low') {
      shadowFrame.current += 1
      const interval = quality === 'high' ? 2 : 3
      if (shadowFrame.current % interval === 0) shadowMap.needsUpdate = true
    }
    updateEnvironment(frame, delta, state.weather, clockTarget.current, state.wind, state.paused)
    const cover = MathUtils.smoothstep(frame.cloud, 0.3, 1)
    fog.color.copy(frame.fog)
    fog.density = 0.00135 + frame.mist * frame.mist * 0.0073 + frame.storm * 0.003

    if (directional.current) {
      const sun = directional.current
      sun.position.copy(frame.sun).multiplyScalar(frame.day > 0.14 ? 135 : -135)
      sun.position.y = Math.max(sun.position.y, 23)
      sun.color.copy(frame.sunColor).lerp(lightningColor, frame.lightning)
      sun.intensity = 0.26 + 2.95 * frame.day * (1 - cover * 0.73) + frame.lightning * 4.4
    }
    if (hemi.current) {
      hemi.current.color.copy(blueNight).lerp(blueDay, 0.29 + frame.day * 0.71)
      hemi.current.groundColor.copy(grassBounce).multiplyScalar(0.47 + frame.day * 0.53)
      hemi.current.intensity = 0.8 + frame.day * 1.08 - frame.storm * 0.26 + frame.lightning * 0.9
    }
  }, -5)

  const shadowSize = quality === 'high' ? 2048 : 1024

  return (
    <>
      <hemisphereLight ref={hemi} args={['#cfdeed', '#7b957f', 1.55]} />
      <directionalLight
        key={shadowSize}
        ref={directional}
        castShadow={quality !== 'low'}
        position={[-75, 105, 65]}
        shadow-mapSize={[shadowSize, shadowSize]}
        shadow-camera-left={-76}
        shadow-camera-right={76}
        shadow-camera-top={75}
        shadow-camera-bottom={-75}
        shadow-camera-near={5}
        shadow-camera-far={265}
        shadow-bias={-0.00013}
        shadow-normalBias={0.22}
        shadow-radius={2}
      />
    </>
  )
}
