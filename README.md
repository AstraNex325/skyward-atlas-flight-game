[![competition](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/AstraNex325/skyward-atlas-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/AstraNex325/skyward-atlas-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

# Skyward Atlas — 6 modes · 12 campaign missions · 6 biomes · 5 aircraft · 15 achievements

A complete flight game that plays offline in desktop Chrome with keyboard
and mouse: **6 modes · 12 campaign missions · 6 biomes · 5 aircraft ·
15 achievements**, with chase and cockpit cameras, a lit six-gauge
instrument cluster, compass/speed/altitude tapes, a heading-up minimap,
ring courses, cargo drops, scored landings, weather, wind and procedural
WebAudio engine sound. Everything is generated in code — canvas terrain,
aircraft, city lights and sound — with no network requests and no external
assets.

Open `game/index.html` in a browser (or serve `game/` with any static
server) and fly. You always start airborne with the first objective ahead.
`MAKEFUN_OUTPUT_DIR=out node main.ts` copies `game/` and `screenshots/` to
`out/` and writes `out/dossier.json`.

## Six modes

- **Campaign Atlas** — 12 missions across all six biomes: ring threading,
  a 1,400 m alpine climb, canyon runs, rooftop cargo, a ridge rescue-pad
  landing, storm flying and an aurora star hunt. Up to 3 stars per mission
  for score, pace and a whole hull; finishing one unlocks the next.
- **Ring Race** — 12 glowing gates against the clock on any course.
  Centre hits build a combo multiplier; best lap per biome is saved.
- **Landing Challenge** — one final approach at any of six airfields,
  scored out of 1000 on sink rate, speed, centreline, alignment and
  touchdown zone, with a letter grade and written notes.
- **Night Courier** — five cargo drops onto lit rooftop pads over Neon
  Harbor City inside four minutes. Lead the target, mind the wind.
- **Storm Run** — eight rings through a rain squall with gusting
  crosswinds and lightning, then a landing at Gullrock Strip.
- **Free Flight** — no timer and no fail state. Chase sky-stars, land
  anywhere you dare, or just watch the aurora.

## The atlas

Six procedural biomes, each with its own heightfield, sky, light and
airfield: **Emerald Coast** (headlands, bay, sailboats), **Alpine Peaks**
(ridged snow summits, pine valleys, a rescue pad), **Ember Canyon** (a
terraced river gorge at golden hour), **Neon Harbor City** (lit tower
grid, rooftop pads, harbor runway), **Storm Isles** (rain, gusts,
lightning over dark islands) and **Aurora Fjord** (snowfields under
green curtains of light). Five aircraft with distinct handling: Sparrow
S-2 trainer prop, Kestrel K-9 sport jet, Albatross A-40 motor glider,
Pelican P-6 cargo twin and Nightjar N-1 night courier.

The flight model is arcade-honest: throttle, drag, flaps and gear all
change your speed; climbing bleeds it, diving buys it back; banked turns
pull G and leave contrails; fly too slow and the stall warning sounds as
the nose drops. Fuel burns with throttle — an empty tank means a glide
landing. Hard arrivals bounce, bend the hull or end the flight; gentle
ones grease. Achievements, mission stars, best laps and lifetime stats
persist in localStorage.

## Controls

- **Arrow keys / WASD** — climb, dive, bank and turn
- **Shift / Ctrl** (or mouse wheel) — throttle up / down
- **G** gear · **F** flaps · **B** brake · **Space** drop cargo
- **C** chase/cockpit camera · **R** reset to approach · **P/Esc** pause
- **H** help · **M** mute · **Q** (while paused) quit to menu
- Optional mouse steering and inverted pitch from the title screen

## Layout

- `game/index.html` + `game/styles.css` — page shell and menu styling
- `game/src/data.js` — aircraft, biomes, modes, missions, achievements
- `game/src/world.js` — procedural heightfields, airfields, courses, pads
- `game/src/flight.js` — pure flight model, ring detection, landing score
- `game/src/render.js` — perspective canvas renderer (terrain to weather)
- `game/src/hud.js` — compass/tape/instrument/minimap heads-up display
- `game/src/audio.js` — procedural WebAudio engine, wind and chimes
- `game/src/main.js` — menus, objectives, collisions, scoring, save game
- `main.ts` + `vendor/makefun-game.ts` — make.fun dossier entry (kit files)
- `screenshots/` — four real renders of the game at 1280×800
