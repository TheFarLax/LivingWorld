import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createIsland, type Island } from '../src/world/island.ts'

function sampleElevations(island: Island) {
  const elevations = []
  for (let z = -45; z <= 45; z += 5) {
    for (let x = -55; x <= 55; x += 5) {
      elevations.push(island.height(x, z))
    }
  }
  return elevations
}

test('world seeds reproduce both the terrain and its landmarks', () => {
  const seed = 741928
  const first = createIsland(seed)
  const second = createIsland(seed)
  assert.deepEqual(sampleElevations(first), sampleElevations(second))
  assert.deepEqual(first.river, second.river)
  assert.deepEqual(first.village, second.village)
  assert.deepEqual(first.peaks, second.peaks)
  assert.deepEqual(first.dock, second.dock)
})

test('a new seed changes the shoreline and mountain elevations', () => {
  const first = sampleElevations(createIsland(741928))
  const second = sampleElevations(createIsland(42))
  const coastChanges = first.filter((height, i) => (height > 0) !== (second[i] > 0))
  const largeReliefChanges = first.filter((height, i) => Math.abs(height - second[i]) > 8)
  assert.ok(coastChanges.length > 10)
  assert.ok(largeReliefChanges.length > 10)
})

test('seeded rivers flow from an unobstructed source into the ocean', () => {
  const seeds = [741928, 794710872, ...Array.from({ length: 96 }, (_, i) => Math.imul(i + 7, 2246822507) >>> 0)]

  for (const seed of seeds) {
    const island = createIsland(seed)
    assert.ok(island.waterfall.top.y - island.waterfall.bottom.y > 7, `waterfall for seed ${seed}`)

    let previousElevation = Infinity
    for (const point of island.river) {
      assert.ok(point.y <= previousElevation, `downhill flow for seed ${seed}`)
      assert.ok(island.height(point.x, point.z) < point.y, `river bed for seed ${seed}`)
      previousElevation = point.y
    }

    const last = island.river.at(-1)
    assert.ok(last && island.height(last.x, last.z) < 0, `mouth for seed ${seed}`)
  }
})
