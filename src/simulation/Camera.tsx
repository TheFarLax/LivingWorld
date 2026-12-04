import { OrbitControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import type { ComponentRef } from 'react'
import { CatmullRomCurve3, MathUtils, PerspectiveCamera, Vector3 } from 'three'
import type { Island } from '../world/island'
import { prepareShowcase } from './environment'
import type { EnvironmentRef } from './environment'
import type { CameraMode, View, Weather } from './store'
import { useWorld } from './store'

export const openingPosition: [number, number, number] = [91, 57, 138]
export const openingTarget: [number, number, number] = [-3, 14, 0]
const showcaseDuration = 27
const dawn = 6.25
const toVector = (value: [number, number, number]) => new Vector3(...value)

export function Camera({ island, env }: { island: Island; env: EnvironmentRef }) {
  const threeCamera = useThree((state) => state.camera)
  const viewportAspect = useThree((state) => state.size.width / Math.max(1, state.size.height))
  const resumedTab = useRef(false)
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)
  const desiredPosition = useRef(toVector(openingPosition))
  const desiredTarget = useRef(toVector(openingTarget))
  const lastMode = useRef<CameraMode>('explore')
  const activeCameraRequest = useRef(0)
  const tourTime = useRef(0)
  const isMoving = useRef(false)
  const originalOptions = useRef<{ weather: Weather; time: number; liveClock: boolean; paused: boolean } | null>(null)
  const startPosition = useRef(new Vector3())
  const startTarget = useRef(new Vector3())

  const shots = useMemo(() => {
    const { waterfall: { top, bottom }, village, dock, peaks } = island
    const peak = peaks[0]
    const channel = island.riverAt(17)
    const ground = (x: number, z: number, clearance: number) =>
      new Vector3(x, Math.max(0, island.height(x, z)) + clearance, z)
    const focus = (x: number, z: number, offset = 0) => ground(x, z, offset)

    const views: Record<View, [Vector3, Vector3]> = {
      overview: [toVector(openingPosition), toVector(openingTarget)],
      river: [ground(bottom.x + 18, 24, 13), new Vector3(top.x, (top.y + bottom.y) * 0.5, top.z + 1)],
      village: [ground(village.x + 13, village.z + 18, 10), focus(village.x - 2, village.z - 1, 3)],
      summit: [ground(peak.x + 24, peak.z + 18, 38), focus(peak.x + 1, peak.z - 2, 1)],
    }

    const positions = [
      new Vector3(-83, peak.y + 6, -25),     // first light over the ridge
      new Vector3(-72, peak.y + 3, -25),
      ground(-37, -8, 18),                                  // above the western forest
      ground(top.x - 13, -12, 19),
      new Vector3(top.x + 3, top.y + 8, top.z - 7),          // crest and the plunge
      new Vector3(bottom.x + 11, bottom.y + 8, bottom.z + 11),
      new Vector3(channel.x + 3, channel.y + 6, 20),         // follow the river downstream
      ground(village.x - 4, village.z + 17, 16),
      ground(village.x + 17, village.z + 26, 22),            // village and harbor
      new Vector3(dock.x + 42, 47, dock.z + 30),
      views.overview[0].clone(),
    ]
    const targets = [
      new Vector3(-3, peak.y - 3, -20),
      new Vector3(2, peak.y - 3, -15),
      focus(-16, -6, 8),
      new Vector3(top.x, top.y - 1, top.z),
      new Vector3(bottom.x, bottom.y + 3, bottom.z + 3),
      new Vector3(top.x, (top.y + bottom.y) * 0.5, top.z + 1),
      focus(village.x, village.z, 2),
      focus(village.x, village.z - 1, 3),
      focus(village.x - 4, village.z - 5, 4),
      new Vector3(5, 12, 7),
      views.overview[1].clone(),
    ]
    return { views, positions: new CatmullRomCurve3(positions), targets: new CatmullRomCurve3(targets) }
  }, [island])

  useEffect(() => {
    if (!(threeCamera instanceof PerspectiveCamera)) return
    threeCamera.fov = MathUtils.lerp(41, 78, MathUtils.smoothstep(1.33 - viewportAspect, 0, 0.8))
    threeCamera.updateProjectionMatrix()
  }, [threeCamera, viewportAspect])

  useEffect(() => {
    const visibility = () => { resumedTab.current = true }
    document.addEventListener('visibilitychange', visibility)
    return () => document.removeEventListener('visibilitychange', visibility)
  }, [])

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        const state = useWorld.getState()
        if (state.mode !== 'explore') state.setMode('explore')
      }
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [])

  useFrame(({ camera }, elapsed) => {
    const orbit = controls.current
    if (!orbit) return
    const delta = Math.min(elapsed, 0.18)
    const state = useWorld.getState()

    const entering = lastMode.current !== state.mode
    if (entering) {
      if (lastMode.current === 'showcase' && originalOptions.current) {
        const before = originalOptions.current
        useWorld.setState({ weather: before.weather, time: before.time, liveClock: before.liveClock, paused: before.paused })
        originalOptions.current = null
      }
      lastMode.current = state.mode
      startPosition.current.copy(camera.position)
      startTarget.current.copy(orbit.target)
      tourTime.current = 0
      if (state.mode === 'showcase') {
        originalOptions.current = { weather: state.weather, time: state.time, liveClock: state.liveClock, paused: state.paused }
        prepareShowcase(env.current, dawn, state.wind)
        useWorld.setState({ weather: 'Sunny', time: dawn, liveClock: false, paused: false })
      }
    }

    if (state.mode !== 'explore') {
      if (!state.paused && !document.hidden && !resumedTab.current && !entering) tourTime.current += elapsed
      resumedTab.current = false
      const showcase = state.mode === 'showcase'
      const duration = showcase ? showcaseDuration : 52
      const seconds = tourTime.current
      const enter = showcase ? 1 : MathUtils.smoothstep(seconds, 0, 2.3)
      let portion = showcase
        ? MathUtils.clamp(seconds / 23, 0, 1)
        : MathUtils.clamp((seconds - 1.5) / (duration - 3.8), 0, 1)

      if (state.mode === 'cinematic' && seconds >= duration) {
        const drift = seconds - duration
        portion = 1
        const [aerial, target] = shots.views.overview
        const phase = Math.atan2(aerial.x, aerial.z) + drift * 0.062
        const radius = Math.hypot(aerial.x, aerial.z)
        desiredPosition.current.set(Math.sin(phase) * radius, aerial.y + Math.sin(drift * 0.08) * 9, Math.cos(phase) * radius)
        desiredTarget.current.copy(target)
      } else {
        shots.positions.getPoint(portion, desiredPosition.current)
        shots.targets.getPoint(portion, desiredTarget.current)
      }

      if (showcase) {
        const time = dawn + MathUtils.smoothstep(seconds, 0, 4.3) * 0.48
          + MathUtils.smoothstep(seconds, 4.3, 18) * 6.3 + MathUtils.smoothstep(seconds, 18, 23) * 3.75
        const progress = Math.min(1, seconds / showcaseDuration)
        if (progress - state.showcaseProgress > 0.015 || progress === 1) {
          useWorld.setState({ time, showcaseProgress: progress })
        }
      }

      camera.position.copy(startPosition.current).lerp(desiredPosition.current, enter)
      camera.position.y = Math.max(camera.position.y, Math.max(0, island.height(camera.position.x, camera.position.z)) + 2.7)
      orbit.target.copy(startTarget.current).lerp(desiredTarget.current, enter)
      camera.lookAt(orbit.target)
      if (state.mode === 'showcase' && seconds >= showcaseDuration) state.setView('overview')
      return
    }

    if (activeCameraRequest.current !== state.cameraRequest) {
      activeCameraRequest.current = state.cameraRequest
      const [position, target] = shots.views[state.view]
      desiredPosition.current.copy(position)
      desiredTarget.current.copy(target)
      isMoving.current = true
    }

    if (isMoving.current) {
      const blend = 1 - Math.exp(-delta * 4.5)
      camera.position.lerp(desiredPosition.current, blend)
      orbit.target.lerp(desiredTarget.current, blend)
      orbit.update()

      if (camera.position.distanceToSquared(desiredPosition.current) < 0.01
        && orbit.target.distanceToSquared(desiredTarget.current) < 0.01) {
        isMoving.current = false
      }
    }
  })

  const mode = useWorld((state) => state.mode)
  return (
    <OrbitControls
      ref={controls}
      enabled={mode === 'explore'}
      target={openingTarget}
      enableDamping
      dampingFactor={0.08}
      rotateSpeed={0.57}
      zoomSpeed={0.72}
      panSpeed={0.67}
      screenSpacePanning={false}
      minDistance={5}
      maxDistance={330}
      maxPolarAngle={Math.PI / 2 - 0.025}
      onStart={() => { isMoving.current = false }}
      onChange={() => {
        const orbit = controls.current
        if (!orbit || useWorld.getState().mode !== 'explore') return
        const position = orbit.object.position
        position.y = Math.max(position.y, Math.max(0, island.height(position.x, position.z)) + 1.8)
      }}
    />
  )
}
