import {
  ArrowDownToLine, AudioLines, Bird, Camera, ChevronDown, Cloud, CloudFog, CloudLightning, CloudRain,
  Compass, Crosshair, Film, Map, Moon, MountainSnow, Pause, Play, RotateCw, Settings2, Snowflake,
  Sun, Sunrise, Volume2, VolumeX, Waves, Wind, X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Island } from '../world/island'
import { useWorld, weatherOptions } from '../simulation/store'
import type { Quality, View, Weather } from '../simulation/store'

const weatherIcons = {
  Sunny: Sun, Cloudy: Cloud, Rain: CloudRain, Thunderstorm: CloudLightning, Foggy: CloudFog, Snow: Snowflake,
}
const views = [
  { key: 'overview', name: 'Overview', hint: 'The whole island', icon: Compass },
  { key: 'river', name: 'Waterfall', hint: 'River and cascade', icon: Waves },
  { key: 'village', name: 'Village', hint: 'Cabins and harbor', icon: Map },
  { key: 'summit', name: 'Summit', hint: 'The mountain ridge', icon: MountainSnow },
] as const
const moments = [
  { name: 'Midnight', time: 0 },
  { name: 'Sunrise', time: 6 },
  { name: 'Noon', time: 12 },
  { name: 'Sunset', time: 18 },
  { name: 'Midnight', time: 23.99 },
]
const presets: Quality[] = ['low', 'medium', 'high']

function formatTime(time: number) {
  const minute = Math.min(1439, Math.round(time * 60))
  const two = (value: number) => String(value).padStart(2, '0')
  return `${two(Math.floor(minute / 60))}:${two(minute % 60)}`
}

function timeName(time: number) {
  if (time < 5.25 || time >= 19.3) return 'Night'
  if (time < 7.15) return 'Sunrise'
  if (time < 11) return 'Morning'
  if (time < 15.9) return 'Afternoon'
  if (time < 17.8) return 'Golden hour'
  return 'Sunset'
}

function IslandMap({ island }: { island: Island }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!ctx || !canvas) return

    const { width, height } = canvas
    const chart = ctx.createImageData(width, height)
    const pitch = 0.77
    const elevation = (px: number, py: number) => island.height((px - width / 2) * pitch, (py - height / 2) * pitch)
    for (let py = 0; py < height; py += 1) {
      for (let px = 0; px < width; px += 1) {
        const h = elevation(px, py)
        if (h < -5.5) continue

        const west = elevation(px - 2, py - 2)
        const north = elevation(px - 1, py + 1)
        const light = (h - west) * 2.0
        const contour = Math.floor(h / 3.5) !== Math.floor(north / 3.5)
        const index = (py * width + px) * 4
        chart.data[index] = h < 0 ? 38 : 51 + h * 0.97 - light + Number(contour) * 17
        chart.data[index + 1] = h < 0 ? 103 : 101 + h * 1.04 - light + Number(contour) * 20
        chart.data[index + 2] = h < 0 ? 101 : 79 + h * 0.95 - light + Number(contour) * 10
        chart.data[index + 3] = h < 0 ? (h + 5.5) * 27 : 238
      }
    }
    ctx.clearRect(0, 0, width, height)
    ctx.putImageData(chart, 0, 0)

    const position = (x: number, z: number) => [x / pitch + width / 2, z / pitch + height / 2] as const
    ctx.strokeStyle = '#85dfd3c9'
    ctx.lineWidth = 1.65
    ctx.beginPath()
    island.river.forEach(({ x, z }, index) => {
      const point = position(x, z)
      if (index === 0) ctx.moveTo(...point)
      else ctx.lineTo(...point)
    })
    ctx.stroke()
    ctx.fillStyle = '#f8d995'
    ctx.beginPath()
    ctx.arc(...position(island.village.x, island.village.z), 3.4, 0, Math.PI * 2)
    ctx.fill()
  }, [island])

  return (
    <div className="map-panel glass">
      <div className="map-heading"><Crosshair size={13} /> <span>Island map</span><span className="north">N</span></div>
      <div className="map-chart">
        <canvas ref={ref} width={208} height={156} role="img" aria-label="Topographical map of the current island" />
      </div>
      <div className="map-label"><span>WORLD SEED</span><strong>{island.seed.toString().padStart(6, '0')}</strong></div>
    </div>
  )
}

export function Overlay({ island }: { island: Island }) {
  const {
    weather, time, liveClock, wind, paused, quality, mode, view, muted, volume, discovery, showcaseProgress,
    setSeed, setWeather, setTime, setLiveClock, setWind, setPaused, setQuality, setMode, setView,
    setMuted, setVolume, setDiscovery,
  } = useWorld()
  const [menu, setMenu] = useState<'weather' | 'settings' | 'camera' | null>(null)
  const WeatherIcon = weatherIcons[weather]
  const activeView = views.find((item) => item.key === view) ?? views[0]
  const currentTimeName = timeName(time)
  const TimeIcon = currentTimeName === 'Night' ? Moon : time < 7.15 || time > 15.9 ? Sunrise : Sun

  useEffect(() => {
    function close(event: PointerEvent) {
      const target = event.target
      if (target instanceof Element && !target.closest('[data-menu]')) setMenu(null)
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenu(null)
        if (useWorld.getState().mode === 'explore') setDiscovery(null)
      }
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', escape)
    }
  }, [setDiscovery])

  function toggle(next: typeof menu) {
    setMenu((current) => current === next ? null : next)
  }

  function chooseWeather(next: Weather) {
    setWeather(next)
    setMenu(null)
  }

  function chooseView(next: View) {
    setView(next)
    setMenu(null)
  }

  function startShowcase() {
    setMenu(null)
    setMode('showcase')
  }

  if (mode === 'showcase') {
    return (
      <div className="showcase-ui">
        <div className="showcase-fade" style={{ opacity: 1 - Math.min(1, showcaseProgress * 38) }} />
        <div className="showcase-progress" style={{ transform: `scaleX(${showcaseProgress})` }} />
        <button type="button" className="showcase-exit glass" onClick={() => setMode('explore')} aria-label="Exit showcase">
          <X size={14} /> <span>Exit showcase</span><kbd>Esc</kbd>
        </button>
      </div>
    )
  }

  return (
    <div className="overlay">
      <header className="topbar">
        <div className="brand" aria-label="Living World">
          <div className="brand-mark"><MountainSnow size={26} strokeWidth={1.4} /></div>
          <div>
            <h1>Living World</h1>
            <p>THE ISLAND SIMULATION</p>
          </div>
        </div>

        <div className="top-actions">
          <div className="menu-anchor" data-menu>
            <button className="glass control weather-control" aria-label="Weather" aria-expanded={menu === 'weather'}
              onClick={() => toggle('weather')} type="button">
              <WeatherIcon size={17} className="weather-icon" />
              <span>{weather}</span><ChevronDown size={14} className="subtle" />
            </button>
            {menu === 'weather' && (
              <section className="glass panel top-panel" aria-label="Weather conditions">
                <h2>Weather</h2>
                {weatherOptions.map((option) => {
                  const Icon = weatherIcons[option]
                  return <button type="button" className="option" key={option} aria-pressed={weather === option}
                    onClick={() => chooseWeather(option)}><Icon size={17} /> <span>{option}</span></button>
                })}
              </section>
            )}
          </div>
          <button className="glass control icon-control sound-control" aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            title={muted ? 'Unmute sound' : 'Mute sound'} type="button" onClick={() => setMuted(!muted)}>
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
          <div className="menu-anchor" data-menu>
            <button className="glass control icon-control" aria-label="Settings" title="Settings"
              aria-expanded={menu === 'settings'} onClick={() => toggle('settings')} type="button">
              <Settings2 size={17} />
            </button>
            {menu === 'settings' && (
              <section className="glass panel top-panel settings-panel" aria-label="Simulation settings">
                <h2>Simulation settings</h2>
                <label className="setting-row" htmlFor="wind-intensity"><span><Wind size={16} /> Wind intensity</span><output>{Math.round(wind * 100)}%</output>
                  <input id="wind-intensity" aria-label="Wind intensity" aria-valuetext={`${Math.round(wind * 100)} percent`}
                    type="range" min="0" max="1" step="0.01" value={wind}
                    onChange={(event) => setWind(Number(event.target.value))} />
                </label>
                <label className="setting-row" htmlFor="sound-volume"><span><AudioLines size={16} /> Sound volume</span><output>{Math.round(volume * 100)}%</output>
                  <input id="sound-volume" aria-label="Sound volume" aria-valuetext={`${Math.round(volume * 100)} percent`}
                    type="range" min="0" max="1" step="0.01" value={volume}
                    onChange={(event) => setVolume(Number(event.target.value))} />
                </label>
                <label className="clock-toggle mobile-sound"><span>Play ambient sound</span>
                  <input type="checkbox" checked={!muted} onChange={(event) => setMuted(!event.target.checked)} />
                </label>
                <div className="setting-quality"><span>Rendering quality</span>
                  <div className="segments">{presets.map((preset) => (
                    <button key={preset} type="button" aria-pressed={quality === preset} onClick={() => setQuality(preset)}>{preset}</button>
                  ))}</div>
                </div>
                <label className="clock-toggle"><span>Advance time automatically</span>
                  <input type="checkbox" checked={liveClock} onChange={(event) => setLiveClock(event.target.checked)} />
                </label>
              </section>
            )}
          </div>
          <button className="control showcase-control" type="button" aria-label="Showcase" onClick={startShowcase}>
            <Film size={17} /><span>Showcase</span>
          </button>
        </div>
      </header>

      {discovery && (
        <section className="discovery glass" aria-live="polite">
          <div className="discovery-icon"><Bird size={23} /></div>
          <div><div className="species">{discovery.species}</div><h2>{discovery.title}</h2><p>{discovery.description}</p></div>
          <button className="bare" type="button" aria-label="Close animal details" onClick={() => setDiscovery(null)}><X size={17} /></button>
        </section>
      )}

      <div className="bottom-left">
        <div className="camera-stack">
          <div className="menu-anchor" data-menu>
            <button className="glass control camera-control" type="button" aria-label="Camera perspectives"
              aria-expanded={menu === 'camera'} onClick={() => toggle('camera')}>
              <Camera size={17} /><span>{activeView.name}</span><ChevronDown size={14} className="subtle" />
            </button>
            {menu === 'camera' && (
              <section className="glass panel bottom-panel" aria-label="Camera views">
                <h2>Camera perspective</h2>
                {views.map(({ key, name, hint, icon: Icon }) => (
                  <button key={key} className="option" type="button" aria-pressed={view === key}
                    onClick={() => chooseView(key)}><Icon size={17} /><span>{name}<small>{hint}</small></span></button>
                ))}
              </section>
            )}
          </div>
          <button className="glass control icon-control" type="button" aria-label="Cinematic camera" aria-pressed={mode === 'cinematic'}
            title="Cinematic camera" onClick={() => setMode(mode === 'cinematic' ? 'explore' : 'cinematic')}>
            <Film size={16} />
          </button>
        </div>
        <button className="glass control regenerate" type="button" onClick={() => setSeed()}>
          <RotateCw size={15} /><span>Generate world</span>
        </button>
      </div>

      <section className="time-panel glass" aria-label="Time controls">
        <div className="time-top">
          <div className="time-readout"><TimeIcon size={19} /><strong>{formatTime(time)}</strong><span>{currentTimeName}</span></div>
          <button type="button" className="bare time-pause" onClick={() => setPaused(!paused)} title={paused ? 'Resume simulation' : 'Pause simulation'}
            aria-label={paused ? 'Resume simulation' : 'Pause simulation'}>{paused ? <Play size={16} /> : <Pause size={16} />}</button>
        </div>
        <input className="time-slider" aria-label="Time of day" type="range" min="0" max="23.99" step="0.01"
          value={time} onChange={(event) => setTime(Number(event.target.value))}
          aria-valuetext={`${formatTime(time)}, ${currentTimeName}`} />
        <div className="time-moments">
          {moments.map(({ name, time: target }) => (
            <button type="button" title={name} aria-label={`Set time to ${name.toLowerCase()} (${formatTime(target)})`}
              key={target} onClick={() => setTime(target)}>{formatTime(target).slice(0, 2)}:{target === 23.99 ? '59' : '00'}</button>
          ))}
        </div>
      </section>

      <IslandMap island={island} />

      <div className="navigation-hints" aria-label="Camera input help">
        <span><Crosshair size={12} /> Drag to orbit</span><span><ArrowDownToLine size={12} /> Scroll to zoom</span><span>Right drag to pan</span>
      </div>
    </div>
  )
}
