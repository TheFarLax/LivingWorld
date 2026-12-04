# Living World

Living World is an explorable 3D island built for the browser. A mountain river spills over a waterfall, passes a wooden village, and meets the ocean. Trees move in the wind, animals follow their routines, and weather and time shape the light. Every island starts from a seed, so you can return to a favorite landscape by keeping its URL.

## Features

- Seeded mountains, river valleys, rocky shores, sandy beaches, and grassy meadows. The river follows a descending elevation profile with banks carved into the terrain.
- Wind-driven forests and grasses, drifting clouds, flowing water, surf, and waterfall spray. Flocks of gulls, grazing red deer, and butterflies have their own movement patterns.
- A village with paths, footbridges, cabins, lanterns, a campfire, boats, and a dock. Villagers follow routes between homes and gathering spots as the day changes.
- Sunny, Cloudy, Rain, Thunderstorm, Foggy, and Snow weather, with smoothly blended lighting and visibility. Rain darkens wet surfaces, storms flash, and snow accumulates visually.
- A continuous time-of-day control with daylight, golden hour, twilight, stars, and warm cabin lights. The automatic clock is opt-in.
- Free orbit, close-up camera presets, a cinematic tour, and a 27-second Showcase flight from mountain sunrise through forest, waterfall, river, and village to an aerial finish.
- Optional synthesized ocean, river, wind, rain, thunder, birdsong, and insect sounds. Low, Medium, and High rendering presets combine with adaptive resolution.

## Install and run

Use Node.js 22.12 or later with npm. Run these commands from the project directory.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Use a browser with WebGL 2 and hardware acceleration for real-time rendering.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server with hot reload. |
| `npm test` | Run the terrain and environment tests with Node’s test runner. |
| `npm run build` | Check TypeScript and build the static site into `dist/`. |
| `npm run preview` | Serve the production build locally after building. |

Deploy the contents of `dist/` to a static host. Vite uses relative asset paths so the build can serve from a subdirectory. The application runs entirely in the browser.

## Controls

| Control | Action |
| --- | --- |
| Left drag, wheel, right drag | Orbit, zoom, and pan. On touch, drag with one finger to orbit or use two fingers to zoom and pan. |
| Camera menu | Move to Overview, Waterfall, Village, or Summit. Continue exploring from the new position. |
| Cinematic camera | Start or stop an automated camera tour. Press Escape to return to exploration. |
| Showcase | Start the 27-second flight. The interface reduces to a progress line and a brief exit hint. Press Escape or hover in the upper-left corner to leave early. Capture the flight with a screen recorder. |
| Weather | Select one of six conditions. Transitions blend over several seconds. |
| Time slider and shortcuts | Set any time over a full day or jump to midnight, sunrise, noon, or sunset. Manual changes turn off automatic time advancement. |
| Pause and resume | Pause or resume the simulation from the time panel. Camera controls remain available in exploration. |
| Generate world | Create a new island and update the seed in the URL. Open `?seed=741928` for the default island or replace the number to revisit another seed. Refreshing keeps the seed in the URL. |
| Sound and Settings | Unmute to start audio. In Settings, change volume, wind intensity, quality, or automatic time advancement. |
| Wildlife | Zoom in and click a visible deer, gull, or butterfly to open its field note. |

## Architecture

The project uses TypeScript, React, Vite, Three.js, React Three Fiber, Drei, Zustand, GLSL, WebGL 2, and the Web Audio API. Postprocessing adds bloom and vignette in High quality. The world geometry and sound are generated in code.

| Module | Responsibility |
| --- | --- |
| `src/world/island.ts` and `Terrain.tsx` | Seeded height field, river profile, terrain geometry, and surface shading. |
| `src/world/Water.tsx` | Ocean, flowing river, waterfall, surf, and spray. |
| `src/world/Vegetation.tsx` | Instanced trees, grass, wildflowers, and rocks, with wind animation and preset-specific geometry and density. |
| `src/world/Atmosphere.tsx` and `src/simulation/Lighting.tsx` | Sky, clouds, stars, fog, lighting, shadows, precipitation, and lightning. |
| `src/world/Wildlife.tsx` and `Village.tsx` | Animal models and behavior, clickable field notes, village structures, and villager routines. |
| `src/simulation/store.ts` and `environment.ts` | User controls in Zustand and the interpolated environment values shared each frame. |
| `src/simulation/Camera.tsx` and `Audio.tsx` | Orbit and cinematic paths, plus synthesized ambient audio. |
| `src/simulation/PostEffects.tsx`, `src/App.tsx`, and `src/ui/` | High-quality effects, rendering presets, resolution adaptation, and overlay controls. |

## Known limitations

- Ocean reflections use a sky and sunlight model, with nearby terrain approximated by sampling the height field along the reflection direction. River and waterfall movement is shader-driven.
- Snow cover blends with the terrain and foliage materials. Villagers use timed routes, and wildlife uses local movement routines.
- Audio uses synthesized ambience. Browser autoplay policy requires a user gesture to start it.
- Device performance varies with graphics hardware, viewport size, and rendering preset. Low quality reduces terrain detail, vegetation density, and rendering effects.
