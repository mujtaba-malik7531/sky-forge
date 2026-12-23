# SkyForge — Browser Flight Simulator

A realistic, fully client-side 3D flight simulator built with **React + TypeScript + Vite + Three.js**.
No game engine, no backend, no API keys — every aircraft, airport, cloud and instrument is generated in real time.

## Highlights

- **Three original aircraft** — Cessna 172 Skyhawk, Boeing 737 airliner and F-16C fighter — each modelled procedurally (lofted fuselages, airfoil wings, animated control surfaces, retractable gear, flaps, liveries, nav/strobe/landing lights) with its own handling, engine sound and cockpit.
- **Five airports** — Indore (VAID), Mumbai (VABB), Delhi (VIDP), Dubai (OMDB) and London Heathrow (EGLL) — with runways, markings, PAPI/approach lighting, taxiways, terminals, towers, hangars and aprons, flattened into procedural terrain.
- **Living world** — seeded terrain with hills, ridges, rivers, lakes and coastline; instanced forests and settlements; sky, sun/moon, day–night cycle, fog, clouds, rain and lightning.
- **Flight model** — fixed-step (120 Hz) 6-DOF physics: lift, drag, thrust, gravity, ground effect, stalls, flaps, gear drag, speedbrakes, wheel brakes, ground friction, wind, gusts and turbulence.
- **Working cockpit** — six-pack flight instruments (ASI, attitude, altimeter, turn coordinator, directional gyro, VSI), engine and fuel gauges, plus clickable throttle, flaps, gear, brake and engine controls rendered over the 3D flight deck. The F-16 also has a live green HUD (heading tape, pitch ladder, airspeed/altitude boxes, bank-rotating symbology) drawn on its combiner glass plus two lit multi-function displays.
- **Game modes** — Free Flight, Flight Training (4 lessons), Landing Challenges (5) and Flight Missions (4), with checklists, live guidance, touch-and-go style scoring, debriefs, star ratings and saved records.
- **Weather & lighting presets** — Clear, Partly Cloudy, Overcast, Rain, Thunderstorm, Fog, and Windy / Crosswind, across any hour of the day.
- **Controls** — Keyboard (W/S, A/D, Q/E, arrows, Shift/Ctrl throttle, G gear, F/V flaps, B speedbrake, Space brakes, C camera, P pause, H HUD, R reset, I engine, / help), mouse camera drag, gamepad/joystick support, and an on-screen virtual yoke, rudder, throttle and system buttons on touch devices.
- **Cameras** — Cockpit, Chase, Orbit and Free look with smooth transitions.
- **Performance** — Low / Medium / High quality presets, adaptive resolution scaling, instancing, chunked terrain, shadow tuning and disposal on unmount.
- **Sound** — fully synthesised Web Audio (piston, turbofan and turbojet engine models, wind, ground roll, warnings, gear/flap clunks) gated behind a user gesture.

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # type-check + production bundle in dist/
npm run preview  # serve the production build
npm run lint     # oxlint
```

## Quick start

1. Pick an aircraft on the home screen → **Enter hangar** to inspect it, or **Plan a flight**.
2. Choose airport, weather, time of day and a mode (Free Flight / Training / Challenge / Mission), then **Take off**.
3. Power up with **Shift** (or drag the throttle), rotate at 55 kt with **S** / **↓**, and fly.

## Project layout

```
src/
  data/      aircraft, airports, weather, mission/task definitions
  models/    procedural aircraft builders (C172, Boeing 737, F-16C)
  world/     terrain, airports, sky/clouds/weather, world manager
  sim/       flight physics, simulator loop, input, audio, task runner
  ui/        screens (home, planner, hangar, simulator), instruments, HUD, touch controls
  styles/    design system CSS (base, home, hangar, planner, sim, instruments, overlays, responsive)
scripts/     headless QA scripts (Playwright + system Chrome)
qa/          QA screenshots and logs
```

## QA scripts

The `scripts/qa-*.mjs` scripts drive the running dev server (`http://127.0.0.1:5173`) with `playwright-core` + system Chrome and SwiftShader, writing screenshots/logs under `qa/`. Examples:

- `node scripts/qa-smoke.mjs` — home/planner/hangar smoke test
- `node scripts/qa-misc.mjs` — HUD, controls guide, settings/inversion, crash overlay, reposition, landing card, reset, pause/exit
- `node scripts/qa-landing.mjs` — training landing lesson via UI controls
- `node scripts/qa-training-next.mjs` — training takeoff lesson → debrief → next lesson
- `node scripts/qa-challenge.mjs` — challenge fail/pass flow, debrief and records
- `node scripts/qa-mission.mjs` — mission waypoint, guidance, off-runway fail and pass flow
- `node scripts/qa-touch.mjs` — touch controls, compact layouts and pause on phone/tablet viewports
- `node scripts/qa-visuals.mjs [filter]` — nine scenario beauty/visual checks across aircraft, airports, weather and cameras

In development builds, `window.__skyforgeSim` exposes the live simulator instance for QA teleporting; it is stripped from production builds.

## Notes

- Airport layouts, navaids and scenery are stylised and not to be used for real-world navigation.
- Flight dynamics are tuned for playability and feel, not as a certified training device.
- Fonts (Inter, Rajdhani) are bundled locally via `@fontsource`; no network requests are required at runtime.
