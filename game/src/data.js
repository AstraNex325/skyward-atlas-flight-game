// Skyward Atlas — static game data: aircraft, biomes, modes, campaign
// missions and achievements. Everything here is original: names, places and
// numbers were invented for this game.

export const AIRCRAFT = [
  {
    id: 'sparrow', name: 'Sparrow S-2', role: 'Trainer prop',
    blurb: 'Forgiving wings, gentle stall. The school plane every pilot starts in.',
    maxSpeed: 62, cruise: 44, accel: 7.5, agility: 1.0, stall: 21,
    fuelBurn: 0.55, hull: 100, kind: 'prop', wingspan: 11,
    colors: { body: '#f4f6f8', accent: '#e4572e', canopy: '#274156', stripe: '#f2a03d' },
    stats: { speed: 3, agility: 6, range: 6, toughness: 5 },
  },
  {
    id: 'kestrel', name: 'Kestrel K-9', role: 'Sport jet',
    blurb: 'A dart with afterburner manners. Fast, twitchy, thirsty.',
    maxSpeed: 118, cruise: 88, accel: 15, agility: 1.35, stall: 34,
    fuelBurn: 1.25, hull: 85, kind: 'jet', wingspan: 9,
    colors: { body: '#dfe7ee', accent: '#1b6ac9', canopy: '#12283d', stripe: '#35c4e8' },
    stats: { speed: 9, agility: 9, range: 4, toughness: 4 },
  },
  {
    id: 'albatross', name: 'Albatross A-40', role: 'Motor glider',
    blurb: 'Long wings sip fuel and ride lift. Slow to climb, hard to stall.',
    maxSpeed: 54, cruise: 38, accel: 5.2, agility: 0.8, stall: 15,
    fuelBurn: 0.3, hull: 90, kind: 'glider', wingspan: 17,
    colors: { body: '#fbfbf7', accent: '#2e8b6e', canopy: '#2c4a3e', stripe: '#9fd8c0' },
    stats: { speed: 2, agility: 5, range: 10, toughness: 5 },
  },
  {
    id: 'pelican', name: 'Pelican P-6', role: 'Cargo hauler',
    blurb: 'Twin props and a belly full of crates. Built for courier work.',
    maxSpeed: 74, cruise: 55, accel: 8.5, agility: 0.75, stall: 26,
    fuelBurn: 0.85, hull: 140, kind: 'twin', wingspan: 15,
    colors: { body: '#e8e2d4', accent: '#8a5a2b', canopy: '#3d3225', stripe: '#d97b2f' },
    stats: { speed: 5, agility: 4, range: 7, toughness: 9 },
  },
  {
    id: 'nightjar', name: 'Nightjar N-1', role: 'Night courier',
    blurb: 'Quiet electric fans, floodlit panel, made for city rooftops after dark.',
    maxSpeed: 92, cruise: 68, accel: 11, agility: 1.15, stall: 28,
    fuelBurn: 0.7, hull: 95, kind: 'jet', wingspan: 10.5,
    colors: { body: '#2b3242', accent: '#ffb43a', canopy: '#0e1622', stripe: '#ff7847' },
    stats: { speed: 7, agility: 8, range: 6, toughness: 6 },
  },
];

// Biomes drive the heightfield, palette, sky and weather in world.js/render.js.
// time: 'day' | 'golden' | 'dusk' | 'night' | 'storm' | 'aurora'
export const BIOMES = [
  {
    id: 'coast', name: 'Emerald Coast', time: 'day', weather: 'clear',
    blurb: 'Green headlands, a turquoise bay and sailboats below.',
    sky: ['#7ec8f2', '#cfeefb', '#fdf3d8'], fog: '#cfe8f2', fogNear: 2600, fogFar: 10500,
    sun: { az: 0.7, el: 0.85, color: '#fff3c4' }, water: '#146e99', waterHi: '#3fb6d9',
    ground: ['#3e7d44', '#5da354', '#8fbf6a', '#c9cf8e', '#8a8d7a'],
    beach: '#e8d9a8', cloud: 'rgba(255,255,255,0.92)', ambient: 1.0,
  },
  {
    id: 'alpine', name: 'Alpine Peaks', time: 'day', weather: 'clear',
    blurb: 'Ridged white summits, pine valleys and thin bright air.',
    sky: ['#6fb4ea', '#c4e4f7', '#eef6fb'], fog: '#d7e9f4', fogNear: 2400, fogFar: 10000,
    sun: { az: -0.5, el: 0.7, color: '#fff6da' }, water: '#2b6f96', waterHi: '#6db6d6',
    ground: ['#41684c', '#5d8560', '#8b9a7d', '#c8ccd0', '#ffffff'],
    beach: '#cfd6d2', cloud: 'rgba(255,255,255,0.95)', ambient: 1.0,
  },
  {
    id: 'canyon', name: 'Ember Canyon', time: 'golden', weather: 'clear',
    blurb: 'A winding river gorge cut through red rock at golden hour.',
    sky: ['#5d7fc4', '#e8a56b', '#ffd9a0'], fog: '#eec39a', fogNear: 2200, fogFar: 9500,
    sun: { az: 2.4, el: 0.32, color: '#ffca7a' }, water: '#3d7d8c', waterHi: '#7fc4b8',
    ground: ['#8a4a2e', '#a85f36', '#c07a45', '#d99a5f', '#e8c188'],
    beach: '#e3b57e', cloud: 'rgba(255,226,196,0.9)', ambient: 0.95,
  },
  {
    id: 'city', name: 'Neon Harbor City', time: 'night', weather: 'clear',
    blurb: 'A lit harbor grid, rooftop pads and a runway by the water.',
    sky: ['#060b1e', '#101c3d', '#27355e'], fog: '#16213f', fogNear: 1800, fogFar: 8500,
    sun: { az: 1.9, el: 0.55, color: '#dfe9ff' }, water: '#0a2440', waterHi: '#1d4a73',
    ground: ['#141a26', '#1a2231', '#212c3e', '#2a3648', '#334155'],
    beach: '#232c3a', cloud: 'rgba(120,140,190,0.35)', ambient: 0.55,
  },
  {
    id: 'storm', name: 'Storm Isles', time: 'storm', weather: 'storm',
    blurb: 'Rain squalls, gusting crosswinds and lightning over dark islands.',
    sky: ['#2c3a4a', '#4a5d70', '#77879a'], fog: '#5d6f80', fogNear: 1100, fogFar: 6200,
    sun: { az: 0.2, el: 0.5, color: '#c8d4de' }, water: '#17384a', waterHi: '#2e5d73',
    ground: ['#2c4638', '#3a5a44', '#55705a', '#7d8a76', '#9aa294'],
    beach: '#8d8a76', cloud: 'rgba(70,84,100,0.85)', ambient: 0.7,
  },
  {
    id: 'fjord', name: 'Aurora Fjord', time: 'aurora', weather: 'clear',
    blurb: 'Snowfields and black water under curtains of green light.',
    sky: ['#04101f', '#0a2138', '#14324e'], fog: '#10283f', fogNear: 2000, fogFar: 9000,
    sun: { az: -1.8, el: 0.4, color: '#e6f2ff' }, water: '#081c30', waterHi: '#17456b',
    ground: ['#22384a', '#33506a', '#5d7d96', '#a9c3d4', '#eaf4fa'],
    beach: '#b9cdd9', cloud: 'rgba(140,170,210,0.3)', ambient: 0.6,
  },
];

export const MODES = [
  {
    id: 'campaign', name: 'Campaign Atlas', icon: '◎',
    blurb: '12 missions across all six biomes: rings, cargo, rescues and landings.',
    detail: 'Earn up to 3 stars per mission and unlock the road onward.',
  },
  {
    id: 'race', name: 'Ring Race', icon: '◍',
    blurb: 'Thread the glowing gates against the clock. Centre hits build combo.',
    detail: 'Pick a course and aircraft. Beat your best time.',
  },
  {
    id: 'landing', name: 'Landing Challenge', icon: '▽',
    blurb: 'One approach, one touchdown. Scored on sink, speed, centreline and zone.',
    detail: 'Six airfields from coast strip to night harbor runway.',
  },
  {
    id: 'courier', name: 'Night Courier', icon: '✦',
    blurb: 'Drop cargo crates onto lit rooftop pads over Neon Harbor City.',
    detail: 'Five drops before the timer dies. Low and slow wins.',
  },
  {
    id: 'storm', name: 'Storm Run', icon: 'ϟ',
    blurb: 'Rings and a landing inside a squall. Gusts shove, rain blinds.',
    detail: 'Keep the hull whole. Lightning is only scenery. Mostly.',
  },
  {
    id: 'free', name: 'Free Flight', icon: '∞',
    blurb: 'No timer, no fail state. Chase sky-stars or just sightsee.',
    detail: 'Any biome, any aircraft, land anywhere you dare.',
  },
];

// Campaign missions. objectives are consumed in order by main.js:
//   rings n | stars n | drop n | pad (land on rescue pad) | land (runway)
//   climb to altitude | lowpass (stay under alt for seconds over the marker)
export const MISSIONS = [
  { name: 'First Wings', biome: 'coast', aircraft: 'sparrow', brief: 'Thread 5 rings over the bay, then land at Emerald Field.', objectives: [{ type: 'rings', count: 5 }, { type: 'land' }], par: 240 },
  { name: 'Bay Runner', biome: 'coast', aircraft: 'sparrow', brief: '8 rings along the headlands. Centre hits build your combo.', objectives: [{ type: 'rings', count: 8 }, { type: 'land' }], par: 300 },
  { name: 'Thin Air', biome: 'alpine', aircraft: 'albatross', brief: 'Climb to 1,400 m, ride 6 rings between the peaks, land in the valley.', objectives: [{ type: 'climb', alt: 1400 }, { type: 'rings', count: 6 }, { type: 'land' }], par: 360 },
  { name: 'Canyon Thread', biome: 'canyon', aircraft: 'kestrel', brief: '10 rings down the gorge. The walls do not forgive.', objectives: [{ type: 'rings', count: 10 }, { type: 'land' }], par: 300 },
  { name: 'Harbor Lights', biome: 'city', aircraft: 'nightjar', brief: 'Drop 3 crates on the lit rooftop pads, then land by the water.', objectives: [{ type: 'drop', count: 3 }, { type: 'land' }], par: 360 },
  { name: 'Rescue on the Ridge', biome: 'alpine', aircraft: 'pelican', brief: 'Fly 5 rings to the stranded climbers and put her down on the rescue pad.', objectives: [{ type: 'rings', count: 5 }, { type: 'pad' }], par: 330 },
  { name: 'Squall Line', biome: 'storm', aircraft: 'pelican', brief: '6 rings through the squall, then land with the crosswind howling.', objectives: [{ type: 'rings', count: 6 }, { type: 'land' }], par: 360 },
  { name: 'Aurora Post', biome: 'fjord', aircraft: 'nightjar', brief: 'Collect 8 sky-stars under the aurora and land on the fjord strip.', objectives: [{ type: 'stars', count: 8 }, { type: 'land' }], par: 360 },
  { name: 'Ember Sprint', biome: 'canyon', aircraft: 'kestrel', brief: '12 rings at golden hour. Beat the par time for three stars.', objectives: [{ type: 'rings', count: 12 }, { type: 'land' }], par: 270 },
  { name: 'Midnight Ledger', biome: 'city', aircraft: 'nightjar', brief: '5 rooftop drops in one run. The city never sleeps; neither do you.', objectives: [{ type: 'drop', count: 5 }, { type: 'land' }], par: 420 },
  { name: 'Storm Crown', biome: 'storm', aircraft: 'kestrel', brief: '10 rings in the teeth of the storm, then stick the landing.', objectives: [{ type: 'rings', count: 10 }, { type: 'land' }], par: 390 },
  { name: 'The Whole Atlas', biome: 'coast', aircraft: 'kestrel', brief: 'Climb high, thread 8 rings, grab 4 sky-stars and grease the final landing.', objectives: [{ type: 'climb', alt: 1200 }, { type: 'rings', count: 8 }, { type: 'stars', count: 4 }, { type: 'land' }], par: 480 },
];

export const ACHIEVEMENTS = [
  { id: 'first-ring', name: 'First Gate', desc: 'Thread your first ring' },
  { id: 'combo-5', name: 'Combo Pilot', desc: 'Reach a x5 ring combo' },
  { id: 'combo-10', name: 'Untouchable', desc: 'Reach a x10 ring combo' },
  { id: 'greased', name: 'Greased It', desc: 'Land with a score of 900+' },
  { id: 'night-owl', name: 'Night Owl', desc: 'Complete a Night Courier run' },
  { id: 'storm-rider', name: 'Storm Rider', desc: 'Finish Storm Run with hull above 50%' },
  { id: 'atlas', name: 'Atlas Complete', desc: 'Fly in all 6 biomes' },
  { id: 'campaign-6', name: 'Halfway There', desc: 'Finish 6 campaign missions' },
  { id: 'campaign-12', name: 'Master of the Atlas', desc: 'Finish all 12 campaign missions' },
  { id: 'three-stars', name: 'Triple Star', desc: 'Earn 3 stars on any mission' },
  { id: 'century', name: 'Century', desc: 'Fly 100 km in total' },
  { id: 'star-collector', name: 'Star Collector', desc: 'Collect 25 sky-stars' },
  { id: 'deadstick', name: 'Deadstick', desc: 'Land safely with an empty tank' },
  { id: 'barnstormer', name: 'Barnstormer', desc: 'Pass a ring inverted (bank over 120°)' },
  { id: 'frequent', name: 'Frequent Flyer', desc: 'Log 25 flights' },
];

export const biomeById = (id) => BIOMES.find((b) => b.id === id) || BIOMES[0];
export const aircraftById = (id) => AIRCRAFT.find((a) => a.id === id) || AIRCRAFT[0];
