import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createEnvironment, prepareShowcase, updateEnvironment } from '../src/simulation/environment.ts'
import type { Environment } from '../src/simulation/environment.ts'
import type { Weather } from '../src/simulation/store.ts'

function advance(frame: Environment, weather: Weather, seconds: number, time = frame.time, paused = false) {
  const step = 1 / 60
  for (let i = 0; i < Math.round(seconds / step); i += 1) {
    updateEnvironment(frame, step, weather, time, 0.36, paused)
  }
}

function luminance(color: Environment['skyTop']) {
  return color.r * 0.2126 + color.g * 0.7152 + color.b * 0.0722
}

test('weather blends cloud cover, rainfall, wetness, and snowfall over multiple frames', () => {
  const frame = createEnvironment()
  const clearCover = frame.cloud
  advance(frame, 'Cloudy', 4)
  assert.ok(frame.cloud > clearCover + 0.45)
  assert.equal(frame.rain, 0)

  advance(frame, 'Rain', 0.1)
  assert.ok(frame.rain > 0 && frame.rain < 0.2)
  assert.ok(frame.wet < 0.25)
  advance(frame, 'Rain', 5)
  assert.ok(frame.rain > 0.7)
  assert.ok(frame.wet > 0.8)

  advance(frame, 'Snow', 0.1)
  assert.ok(frame.rain > 0.5 && frame.rain < 0.75)
  assert.ok(frame.snow > 0 && frame.snow < 0.2)
  advance(frame, 'Snow', 7)
  assert.ok(frame.snow > 0.98)
  assert.ok(frame.rain < 0.02)

  advance(frame, 'Foggy', 7)
  assert.ok(frame.mist > 0.98)
  assert.ok(frame.snow < 0.02)
  advance(frame, 'Sunny', 7)
  assert.ok(Math.abs(frame.cloud - clearCover) < 0.01)
  assert.ok(frame.mist < 0.03)
})

test('thunder produces short separated flashes which subside in clear weather', () => {
  const frame = createEnvironment()
  advance(frame, 'Thunderstorm', 4.8)
  assert.ok(frame.storm > 0.95)
  assert.ok(frame.rain > 0.95)
  assert.ok(frame.lightning < 0.01)

  let brightFrames = 0
  let peak = 0
  for (let i = 0; i < 12 * 60; i += 1) {
    advance(frame, 'Thunderstorm', 1 / 60)
    if (frame.lightning > 0.4) brightFrames += 1
    peak = Math.max(peak, frame.lightning)
  }
  assert.ok(peak > 0.85)
  assert.ok(brightFrames > 2 && brightFrames < 60)

  advance(frame, 'Sunny', 7)
  assert.ok(frame.storm < 0.01)
  assert.ok(frame.lightning < 0.01)
})

test('pausing holds animation time while manual environment changes settle', () => {
  const frame = createEnvironment()
  advance(frame, 'Sunny', 2)
  const elapsed = frame.elapsed
  advance(frame, 'Foggy', 4, 0, true)
  assert.equal(frame.elapsed, elapsed)
  assert.ok(frame.mist > 0.97)
  assert.ok(frame.time < 0.01 || frame.time > 23.99)
  advance(frame, 'Foggy', 0.5)
  assert.ok(Math.abs(frame.elapsed - (elapsed + 0.5)) < 0.001)
})

test('the smoothed clock takes the shortest path across midnight in both directions', () => {
  const frame = createEnvironment()
  frame.time = 23.8
  advance(frame, 'Sunny', 0.05, 0.2)
  assert.ok(frame.time > 23.8 && frame.time < 24)
  advance(frame, 'Sunny', 2, 0.2)
  assert.ok(Math.abs(frame.time - 0.2) < 0.001)

  frame.time = 0.2
  advance(frame, 'Sunny', 0.05, 23.8)
  assert.ok(frame.time < 0.2 && frame.time > 0)
  advance(frame, 'Sunny', 2, 23.8)
  assert.ok(Math.abs(frame.time - 23.8) < 0.001)
})

test('solar altitude, daylight, and the sky palette track the time of day', () => {
  const frame = createEnvironment()
  advance(frame, 'Sunny', 5, 6)
  assert.ok(Math.abs(frame.sun.y) < 0.001)
  assert.ok(frame.sun.x > 0.8)
  const dawn = frame.skyHorizon.clone()

  advance(frame, 'Sunny', 5, 12)
  assert.ok(frame.day > 0.99 && frame.sun.y > 0.8)
  assert.ok(Math.abs(frame.sun.length() - 1) < 0.001)
  assert.ok(dawn.r / dawn.b > frame.skyHorizon.r / frame.skyHorizon.b)
  const dayLuminance = luminance(frame.skyTop)

  advance(frame, 'Sunny', 5, 18)
  assert.ok(Math.abs(frame.sun.y) < 0.001)
  assert.ok(frame.sun.x < -0.8)

  advance(frame, 'Sunny', 5, 0)
  assert.ok(frame.day < 0.01 && frame.sun.y < -0.8)
  assert.ok(luminance(frame.skyTop) < dayLuminance * 0.1)
})

test('showcase begins at clear dawn while preserving the animation clock', () => {
  const frame = createEnvironment()
  advance(frame, 'Thunderstorm', 6, 0)
  const elapsed = frame.elapsed

  prepareShowcase(frame, 6.25, 0.42)

  assert.equal(frame.elapsed, elapsed)
  assert.equal(frame.time, 6.25)
  assert.equal(frame.wind, 0.42)
  assert.equal(frame.rain, 0)
  assert.equal(frame.storm, 0)
  assert.equal(frame.lightning, 0)
  assert.ok(frame.sun.x > 0.9 && frame.sun.y > 0)
})
