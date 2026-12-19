// Skyward Atlas — game shell: menus, run setup, objectives, collisions,
// scoring, achievements and the main loop. Rendering lives in render.js,
// instruments in hud.js, physics in flight.js, terrain in world.js.

import { ACHIEVEMENTS, AIRCRAFT, BIOMES, MISSIONS, MODES, aircraftById, biomeById } from './data.js';
import { SoundEngine } from './audio.js';
import { checkRing, landingScore, makePlane, starsFor, stepFlight } from './flight.js';
import { drawHud, fmtTime } from './hud.js';
import { Renderer } from './render.js';
import {
  AIRFIELDS, RESCUE_PAD, WATER_Y, buildingAt, clamp, groundHeight, headingDeg,
  lerp, makeDropPads, makeRingCourse, makeStars, mulberry32, runwayFrame,
  terrainHeight, wrapAngle,
} from './world.js';

const SAVE_KEY = 'skyward-atlas-v1';
const canvas = document.getElementById('game');
const ui = document.getElementById('ui');
const statusEl = document.getElementById('status');
const renderer = new Renderer(canvas);
const sound = new SoundEngine();

function loadSave() {
  const fresh = {
    missions: {}, bestTimes: {}, achievements: [],
    stats: { flights: 0, rings: 0, stars: 0, distance: 0, landings: 0, bestCombo: 0, biomes: [] },
    settings: { mouse: false, invert: false, sound: true },
    lastAircraft: 'sparrow', lastBiome: 'coast',
  };
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return fresh;
    const parsed = JSON.parse(raw);
    return { ...fresh, ...parsed, stats: { ...fresh.stats, ...(parsed.stats || {}) },
      settings: { ...fresh.settings, ...(parsed.settings || {}) } };
  } catch { return fresh; }
}
const save = loadSave();
sound.setMuted(!save.settings.sound);
function persist() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ }
}

const app = {
  screen: 'title', // title | config | campaign | help | records | flying | debrief
  selMode: 'campaign',
  selAircraft: save.lastAircraft,
  selBiome: save.lastBiome,
  selMission: 0,
  scene: null, // renderer/hud state (attract mode or live run)
  run: null,
  time: 0,
  keys: new Set(),
  mouse: { x: 0.5, y: 0.5, seen: false },
  shot: new URLSearchParams(location.search).get('shot'),
};
window.__skyward = app;

const esc = (s) => String(s).replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const starsHtml = (n) => '★★★'.slice(0, n) + `<span class="dim">${'★★★'.slice(n)}</span>`;
const missionStars = (i) => (save.missions[i] && save.missions[i].stars) || 0;
const missionUnlocked = (i) => i === 0 || missionStars(i - 1) > 0;
const totalStars = () => MISSIONS.reduce((sum, _m, i) => sum + missionStars(i), 0);

// --- attract-mode backdrop ---------------------------------------------------
function makeAttractScene() {
  const biome = biomeById('coast');
  const plane = makePlane(aircraftById('sparrow'), -700, 430, -1500, 0.25);
  plane.roll = 0.34; plane.throttle = 0.7;
  const rings = makeRingCourse('coast', 4242, 8, -500, -900, 0.2);
  return {
    biome, plane, rings, activeRing: 2, pads: [], stars: [], crates: [],
    particles: [], time: 0, camMode: 'chase', flash: 0, shake: 0,
    modeTitle: '', score: 0, combo: 1, comboTimer: 0, objective: null,
    objectiveText: '', progressText: '', timerLabel: '', message: null,
    toasts: [], wind: { x: 0, z: 0, speed: 0 }, brakeOn: false, paused: false,
    hintText: '',
  };
}
app.scene = makeAttractScene();

function stepAttract(dt) {
  const s = app.scene;
  const p = s.plane;
  p.heading = wrapAngle(p.heading + dt * 0.055);
  p.roll = 0.34 + Math.sin(app.time * 0.4) * 0.08;
  p.pitch = Math.sin(app.time * 0.23) * 0.05;
  p.x += Math.sin(p.heading) * p.speed * dt;
  p.z += Math.cos(p.heading) * p.speed * dt;
  const floor = groundHeight('coast', p.x, p.z);
  p.y += ((floor + 330 + Math.sin(app.time * 0.17) * 60) - p.y) * dt * 0.4;
  if (Math.hypot(p.x, p.z) > 5200) { p.x *= 0.4; p.z *= 0.4; }
  s.time = app.time;
}

// --- screens -----------------------------------------------------------------
function showTitle() {
  app.screen = 'title';
  app.run = null;
  app.scene = makeAttractScene();
  const done = MISSIONS.filter((_m, i) => missionStars(i) > 0).length;
  ui.innerHTML = `
  <div class="screen">
    <div class="title-block">
      <h1 class="game-title">SKYWARD ATLAS</h1>
      <p class="tagline">Thread the rings. Grease the landing. Chart the whole sky.</p>
      <p class="scale-line">6 modes · 12 campaign missions · 6 biomes · 5 aircraft · 15 achievements</p>
      <p class="save-line">${done > 0
        ? `Campaign ${done}/12 missions · ${totalStars()}/36 stars · ${save.achievements.length}/15 achievements · ${Math.round(save.stats.distance / 1000)} km flown`
        : 'New pilot? Start with Campaign Atlas — first mission takes two minutes.'}</p>
    </div>
    <div class="mode-grid">
      ${MODES.map((m) => `
        <button class="mode-card" data-mode="${m.id}">
          <div class="icon">${m.icon}</div>
          <h3>${esc(m.name)}</h3>
          <p>${esc(m.blurb)}</p>
          <p class="detail">${esc(m.detail)}</p>
          <p class="progress">${esc(modeProgress(m.id))}</p>
        </button>`).join('')}
    </div>
    <div class="footer-row">
      <button class="btn" data-act="help">How to fly</button>
      <button class="btn" data-act="records">Achievements &amp; logbook</button>
      <button class="btn" data-act="toggle-mouse">Mouse steering: ${save.settings.mouse ? 'ON' : 'OFF'}</button>
      <button class="btn" data-act="toggle-invert">Invert pitch: ${save.settings.invert ? 'ON' : 'OFF'}</button>
      <button class="btn" data-act="toggle-sound">Sound: ${save.settings.sound ? 'ON' : 'OFF'}</button>
    </div>
  </div>`;
  ui.querySelectorAll('[data-mode]').forEach((el) => {
    el.addEventListener('click', () => { sound.ensure(); sound.click(); openMode(el.dataset.mode); });
  });
  ui.querySelectorAll('[data-act]').forEach((el) => {
    el.addEventListener('click', () => {
      sound.ensure(); sound.click();
      const act = el.dataset.act;
      if (act === 'help') showHelp('title');
      else if (act === 'records') showRecords();
      else if (act === 'toggle-mouse') { save.settings.mouse = !save.settings.mouse; persist(); showTitle(); }
      else if (act === 'toggle-invert') { save.settings.invert = !save.settings.invert; persist(); showTitle(); }
      else if (act === 'toggle-sound') {
        save.settings.sound = !save.settings.sound;
        sound.setMuted(!save.settings.sound); persist(); showTitle();
      }
    });
  });
  statusEl.textContent = 'Skyward Atlas title screen. Choose a mode.';
}

function modeProgress(id) {
  if (id === 'campaign') {
    const done = MISSIONS.filter((_m, i) => missionStars(i) > 0).length;
    return done ? `${done}/12 missions · ${totalStars()}/36 stars` : 'Mission 1 unlocked';
  }
  if (id === 'race') {
    const times = Object.values(save.bestTimes);
    return times.length ? `Best lap ${fmtTime(Math.min(...times))}` : 'No lap set yet';
  }
  if (id === 'landing') return save.stats.landings ? `${save.stats.landings} landings logged` : 'Six airfields await';
  if (id === 'courier') return '5 rooftop drops · 4:00 on the clock';
  if (id === 'storm') return 'Crosswinds to 34 kt';
  return `${save.stats.biomes.length}/6 biomes visited`;
}

function openMode(modeId) {
  app.selMode = modeId;
  if (modeId === 'campaign') showCampaign();
  else showConfig();
}

function aircraftPickerHtml() {
  return `
  <p class="section-label">Aircraft</p>
  <div class="aircraft-row">
    ${AIRCRAFT.map((a) => `
      <button class="aircraft-card ${app.selAircraft === a.id ? 'selected' : ''}" data-aircraft="${a.id}">
        <h4><span class="swatch" style="background:${a.colors.accent}"></span>${esc(a.name)}</h4>
        <div class="role">${esc(a.role)}</div>
        <p>${esc(a.blurb)}</p>
        ${['speed', 'agility', 'range', 'toughness'].map((k) => `
          <div class="stat-row"><span>${k.toUpperCase()}</span>
          <div class="stat-bar"><i style="width:${a.stats[k] * 10}%"></i></div></div>`).join('')}
      </button>`).join('')}
  </div>`;
}
function biomePickerHtml() {
  return `
  <p class="section-label">Course / biome</p>
  <div class="chip-row">
    ${BIOMES.map((b) => `
      <button class="chip ${app.selBiome === b.id ? 'selected' : ''}" data-biome="${b.id}">
        ${esc(b.name)}<small>${esc(b.blurb)}</small>
      </button>`).join('')}
  </div>`;
}
function wirePickers(rerender) {
  ui.querySelectorAll('[data-aircraft]').forEach((el) => el.addEventListener('click', () => {
    app.selAircraft = el.dataset.aircraft; sound.click(); rerender();
  }));
  ui.querySelectorAll('[data-biome]').forEach((el) => el.addEventListener('click', () => {
    app.selBiome = el.dataset.biome; sound.click(); rerender();
  }));
}

function showConfig() {
  app.screen = 'config';
  const mode = MODES.find((m) => m.id === app.selMode);
  const fixedBiome = app.selMode === 'courier' ? 'city' : app.selMode === 'storm' ? 'storm' : null;
  if (fixedBiome) app.selBiome = fixedBiome;
  const brief = {
    race: '12 rings against the clock. Centre hits and fast combos pay best; the lap ends at the final gate.',
    landing: 'You start on final approach. Gear is down, flaps are set — fly the glidepath, flare, and roll out. Scored out of 1000.',
    courier: 'Five lit rooftop pads over Neon Harbor City, 4 minutes on the clock. Press Space over a pad to drop the crate; accuracy pays.',
    storm: '8 rings through the squall, then land at Gullrock Strip in a gusting crosswind. Hull damage ends the run.',
    free: 'No timer, no fail state. Collect sky-stars for points, land anywhere, or just watch the light change.',
  }[app.selMode];
  ui.innerHTML = `
  <div class="screen">
    <div class="panel">
      <h2>${mode.icon} ${esc(mode.name)}</h2>
      <p class="sub">${esc(brief)}</p>
      ${fixedBiome ? '' : biomePickerHtml()}
      ${aircraftPickerHtml()}
      <div class="btn-row">
        <button class="btn primary" data-act="launch">Take off</button>
        <button class="btn" data-act="back">Back</button>
      </div>
      <p class="sub" style="margin-top:14px">Arrows / WASD fly · Shift/Ctrl throttle · G gear · F flaps · Space action · C camera · P pause</p>
    </div>
  </div>`;
  wirePickers(showConfig);
  ui.querySelector('[data-act="launch"]').addEventListener('click', () => {
    sound.ensure(); sound.click();
    startRun({ mode: app.selMode, biomeId: app.selBiome, aircraftId: app.selAircraft });
  });
  ui.querySelector('[data-act="back"]').addEventListener('click', () => { sound.click(); showTitle(); });
}

function showCampaign() {
  app.screen = 'campaign';
  ui.innerHTML = `
  <div class="screen">
    <div class="panel">
      <h2>◎ Campaign Atlas</h2>
      <p class="sub">12 missions, six biomes, one atlas to fill. Finish a mission to unlock the next;
      pace, score and a whole hull earn up to 3 stars each. ${totalStars()}/36 stars so far.</p>
      <div class="mission-list">
        ${MISSIONS.map((m, i) => {
          const unlocked = missionUnlocked(i);
          const biome = biomeById(m.biome);
          return `
          <button class="mission-card" data-mission="${i}" ${unlocked ? '' : 'disabled'}>
            <h4>${i + 1}. ${esc(m.name)}</h4>
            <div class="where">${esc(biome.name)} · ${esc(aircraftById(m.aircraft).name)} · par ${fmtTime(m.par)}</div>
            <p>${unlocked ? esc(m.brief) : 'Locked — finish the previous mission.'}</p>
            <div class="stars">${starsHtml(missionStars(i))}</div>
          </button>`;
        }).join('')}
      </div>
      <div class="btn-row"><button class="btn" data-act="back">Back</button></div>
    </div>
  </div>`;
  ui.querySelectorAll('[data-mission]').forEach((el) => el.addEventListener('click', () => {
    sound.ensure(); sound.click();
    const idx = Number(el.dataset.mission);
    const m = MISSIONS[idx];
    startRun({ mode: 'campaign', biomeId: m.biome, aircraftId: m.aircraft, missionIdx: idx });
  }));
  ui.querySelector('[data-act="back"]').addEventListener('click', () => { sound.click(); showTitle(); });
}

function showHelp(returnTo) {
  const prevScreen = app.screen;
  app.screen = 'help';
  ui.innerHTML = `
  <div class="screen">
    <div class="panel">
      <h2>How to fly</h2>
      <p class="sub">You always start airborne with the first objective ahead — follow the amber
      diamond and the compass bug. Rings only count in order; centre hits build your combo.</p>
      <div class="help-grid">
        <div><b>↑ / W</b><span>Climb (pitch up)</span></div>
        <div><b>↓ / S</b><span>Dive (pitch down)</span></div>
        <div><b>← → / A D</b><span>Bank and turn</span></div>
        <div><b>Shift / Ctrl</b><span>Throttle up / down</span></div>
        <div><b>Mouse wheel</b><span>Throttle trim</span></div>
        <div><b>G</b><span>Landing gear</span></div>
        <div><b>F</b><span>Flaps (slower stall, more drag)</span></div>
        <div><b>B (hold)</b><span>Air brake / wheel brake</span></div>
        <div><b>Space</b><span>Drop cargo (courier missions)</span></div>
        <div><b>C</b><span>Chase / cockpit camera</span></div>
        <div><b>R</b><span>Reset to a safe approach</span></div>
        <div><b>P / Esc</b><span>Pause</span></div>
        <div><b>H</b><span>This help</span></div>
        <div><b>M</b><span>Mute</span></div>
        <div><b>Q (paused)</b><span>Quit to menu</span></div>
      </div>
      <p class="sub" style="margin-top:16px"><b style="color:#ffd98a">Landing:</b> gear down, flaps set,
      about 1.4× stall speed, aim for the touchdown markers past the threshold, flare gently and
      keep the sink under 200 fpm. <b style="color:#ffd98a">Stall:</b> too slow and the nose drops —
      dive to regain speed. <b style="color:#ffd98a">Fuel:</b> full throttle drinks it; an empty tank
      means a glide landing.</p>
      <div class="btn-row"><button class="btn primary" data-act="back">Back</button></div>
    </div>
  </div>`;
  ui.querySelector('[data-act="back"]').addEventListener('click', () => {
    sound.click();
    if (returnTo === 'flight' && app.run) { app.screen = 'flying'; ui.innerHTML = ''; }
    else if (prevScreen === 'campaign') showCampaign();
    else showTitle();
  });
}

function showRecords() {
  app.screen = 'records';
  const s = save.stats;
  ui.innerHTML = `
  <div class="screen">
    <div class="panel">
      <h2>Logbook &amp; achievements</h2>
      <p class="sub">${save.achievements.length}/15 achievements unlocked.</p>
      <div class="stats-grid">
        <div class="stat-box"><div class="num">${s.flights}</div><div class="lbl">Flights</div></div>
        <div class="stat-box"><div class="num">${Math.round(s.distance / 1000)} km</div><div class="lbl">Distance</div></div>
        <div class="stat-box"><div class="num">${s.rings}</div><div class="lbl">Rings threaded</div></div>
        <div class="stat-box"><div class="num">${s.landings}</div><div class="lbl">Landings</div></div>
        <div class="stat-box"><div class="num">${s.stars}</div><div class="lbl">Sky-stars</div></div>
        <div class="stat-box"><div class="num">x${s.bestCombo}</div><div class="lbl">Best combo</div></div>
      </div>
      <p class="section-label">Achievements</p>
      <div class="ach-list">
        ${ACHIEVEMENTS.map((a) => {
          const got = save.achievements.includes(a.id);
          return `<div class="ach ${got ? 'got' : ''}">
            <h4><span class="mark">${got ? '★' : '☆'}</span>${esc(a.name)}</h4>
            <p>${esc(a.desc)}</p></div>`;
        }).join('')}
      </div>
      <div class="btn-row"><button class="btn primary" data-act="back">Back</button></div>
    </div>
  </div>`;
  ui.querySelector('[data-act="back"]').addEventListener('click', () => { sound.click(); showTitle(); });
}

// --- achievements --------------------------------------------------------------
function award(id) {
  if (save.achievements.includes(id)) return;
  const ach = ACHIEVEMENTS.find((a) => a.id === id);
  if (!ach) return;
  save.achievements.push(id);
  persist();
  if (app.scene) {
    app.scene.toasts.push(`Achievement: ${ach.name}`);
    setTimeout(() => {
      const i = app.scene.toasts.indexOf(`Achievement: ${ach.name}`);
      if (i >= 0) app.scene.toasts.splice(i, 1);
    }, 4200);
  }
}

// --- run setup -----------------------------------------------------------------
// Objectives are consumed in order. Each objective, when activated, spawns
// what it needs (rings/stars/pads) ahead of the plane.
function objectivesFor(cfg) {
  switch (cfg.mode) {
    case 'campaign': return MISSIONS[cfg.missionIdx].objectives.map((o) => ({ ...o }));
    case 'race': return [{ type: 'rings', count: 12 }];
    case 'landing': return [{ type: 'land' }];
    case 'courier': return [{ type: 'drop', count: 5 }];
    case 'storm': return [{ type: 'rings', count: 8 }, { type: 'land' }];
    case 'free': return [{ type: 'stars', count: 999 }];
    default: return [{ type: 'rings', count: 6 }, { type: 'land' }];
  }
}

function startRun(cfg) {
  const biome = biomeById(cfg.biomeId);
  const aircraft = aircraftById(cfg.aircraftId);
  save.lastAircraft = cfg.aircraftId;
  save.lastBiome = cfg.biomeId;
  if (!save.stats.biomes.includes(cfg.biomeId)) save.stats.biomes.push(cfg.biomeId);
  save.stats.flights++;
  if (save.stats.biomes.length >= 6) award('atlas');
  if (save.stats.flights >= 25) award('frequent');
  persist();

  const seed = cfg.seed ?? (Date.now() % 100000000);
  const field = AIRFIELDS[cfg.biomeId];
  const run = {
    cfg, biome, aircraft, seed,
    objectives: objectivesFor(cfg),
    objIdx: 0, objDone: 0,
    score: 0, combo: 1, comboTimer: 0, comboPulse: 0, bestCombo: 1,
    elapsed: 0,
    timeLimit: cfg.mode === 'courier' ? 240 : null,
    ringsHit: 0, starsGot: 0, dropsHit: 0, dropsMade: 0,
    landing: null, finished: false, crashed: false, finishTimer: 0,
    targetScore: 0, dropCooldown: 0, warnCooldown: 0,
    windAngle: seed % 628 / 100, flash: 0, nextFlash: 3 + (seed % 5),
    message: null, toasts: [], paused: false, camMode: 'chase',
    crates: [], particles: [], rings: [], activeRing: 0, pads: [], stars: [],
    objective: null, objectiveText: '', progressText: '',
    brakeOn: false, rolloutTimer: 0, landedObjective: false,
  };
  // target score estimate for star grading
  for (const o of run.objectives) {
    if (o.type === 'rings') run.targetScore += o.count * 620;
    if (o.type === 'stars') run.targetScore += Math.min(o.count, 12) * 150;
    if (o.type === 'drop') run.targetScore += o.count * 850;
    if (o.type === 'land' || o.type === 'pad') run.targetScore += 820;
    if (o.type === 'climb') run.targetScore += 300;
  }
  if (cfg.mode === 'landing') run.targetScore = 950;

  // spawn airborne, already flying at the first objective
  let sx, sy, sz, heading;
  if (cfg.mode === 'landing') {
    heading = field.heading;
    sx = field.x - field.fx * (field.length / 2 + 2400);
    sz = field.z - field.fz * (field.length / 2 + 2400);
    sy = field.elev + 265;
  } else if (cfg.biomeId === 'canyon') {
    sx = 60; sz = -3400; heading = 0.06;
    sy = 250;
  } else if (cfg.biomeId === 'city') {
    sx = -2350; sz = 1500; heading = 2.25;
    sy = 330;
  } else {
    heading = field.heading + 0.5;
    sx = field.x - Math.sin(heading) * 1500;
    sz = field.z - Math.cos(heading) * 1500;
    sy = Math.max(field.elev + 330, groundHeight(cfg.biomeId, sx, sz) + 300);
  }
  const plane = makePlane(aircraft, sx, sy, sz, heading);
  if (cfg.mode === 'landing') {
    plane.gear = true; plane.flaps = true;
    plane.throttle = 0.42;
    plane.speed = aircraft.stall * 1.75;
    plane.pitch = -0.045;
  }
  run.plane = plane;
  app.run = run;
  app.scene = sceneFromRun(run);
  app.screen = 'flying';
  ui.innerHTML = '';
  activateObjective(run);
  setMessage(run, modeTitle(run), objectiveBrief(run), 3.2);
  statusEl.textContent = `${modeTitle(run)} started. ${run.objectiveText}`;
}

function modeTitle(run) {
  if (run.cfg.mode === 'campaign') {
    return `Mission ${run.cfg.missionIdx + 1}: ${MISSIONS[run.cfg.missionIdx].name}`;
  }
  return MODES.find((m) => m.id === run.cfg.mode).name;
}
function objectiveBrief(run) {
  const o = run.objectives[run.objIdx];
  if (!o) return '';
  switch (o.type) {
    case 'rings': return `Thread ${o.count} rings — follow the amber diamond`;
    case 'stars': return run.cfg.mode === 'free' ? 'Collect sky-stars, land anywhere' : `Collect ${o.count} sky-stars`;
    case 'drop': return `Drop crates on ${o.count} lit rooftop pads (Space)`;
    case 'land': return `Land at ${AIRFIELDS[run.biome.id].name}`;
    case 'pad': return 'Put her down on the rescue pad';
    case 'climb': return `Climb to ${o.alt.toLocaleString('en-US')} m`;
    default: return '';
  }
}

function sceneFromRun(run) {
  return {
    biome: run.biome, plane: run.plane, rings: run.rings,
    activeRing: run.activeRing, pads: run.pads, stars: run.stars,
    crates: run.crates, particles: run.particles, time: 0,
    camMode: run.camMode, flash: 0, shake: 0,
    modeTitle: modeTitle(run), score: 0, combo: 1, comboTimer: 0, comboPulse: 0,
    objective: null, objectiveText: '', progressText: '', timerLabel: '',
    timerUrgent: false, message: null, toasts: run.toasts,
    wind: { x: 0, z: 0, speed: 0 }, brakeOn: false, paused: false, hintText: '',
  };
}

function activateObjective(run) {
  const o = run.objectives[run.objIdx];
  run.objDone = 0;
  run.rings = []; run.activeRing = 0; run.pads = []; run.stars = [];
  const p = run.plane;
  const ahead = 500;
  const ax = p.x + Math.sin(p.heading) * ahead;
  const az = p.z + Math.cos(p.heading) * ahead;
  if (!o) { run.objective = null; return; }
  if (o.type === 'rings') {
    run.rings = makeRingCourse(run.biome.id, run.seed + run.objIdx * 7919,
      o.count, ax, az, p.heading, run.cfg.mode === 'race' ? 42 : 48);
  } else if (o.type === 'stars') {
    run.stars = makeStars(run.biome.id, run.seed + run.objIdx * 104729,
      Math.min(o.count, 14), ax, az, p.heading);
  } else if (o.type === 'drop') {
    run.pads = makeDropPads(run.seed, o.count);
  }
  updateObjectiveMarker(run);
}

function updateObjectiveMarker(run) {
  const o = run.objectives[run.objIdx];
  const p = run.plane;
  if (!o) { run.objective = null; run.objectiveText = ''; run.progressText = ''; return; }
  const field = AIRFIELDS[run.biome.id];
  if (o.type === 'rings') {
    const ring = run.rings[run.activeRing];
    run.objective = ring ? { x: ring.x, y: ring.y, z: ring.z, kind: 'ring', label: `RING ${run.activeRing + 1}` } : null;
    run.objectiveText = `Thread ring ${run.activeRing + 1} of ${o.count}`;
    run.progressText = `${run.objDone}/${o.count} rings · combo x${run.combo}`;
  } else if (o.type === 'stars') {
    let best = null, bestD = Infinity;
    for (const st of run.stars) {
      if (st.taken) continue;
      const d = Math.hypot(st.x - p.x, st.z - p.z);
      if (d < bestD) { bestD = d; best = st; }
    }
    run.objective = best ? { x: best.x, y: best.y, z: best.z, kind: 'star', label: 'SKY-STAR' } : null;
    run.objectiveText = run.cfg.mode === 'free' ? 'Free flight — chase the sky-stars' : `Collect sky-stars ${run.objDone}/${o.count}`;
    run.progressText = `${run.starsGot} collected`;
  } else if (o.type === 'drop') {
    const pad = run.pads.find((pd) => !pd.done);
    run.objective = pad ? { x: pad.x, y: pad.y, z: pad.z, kind: 'pad', label: 'DROP PAD' } : null;
    run.objectiveText = `Drop cargo on the lit pad — ${run.objDone}/${o.count} delivered`;
    run.progressText = 'Space to drop · low and slow';
  } else if (o.type === 'land') {
    run.objective = { x: field.x, y: field.elev + 30, z: field.z, kind: 'land', label: field.name.toUpperCase() };
    run.objectiveText = `Land at ${field.name}`;
    run.progressText = p.gear ? 'Gear down · flaps ' + (p.flaps ? 'set' : 'up (F)') : 'Gear up — press G on final';
  } else if (o.type === 'pad') {
    run.objective = { x: RESCUE_PAD.x, y: RESCUE_PAD.y + 20, z: RESCUE_PAD.z, kind: 'pad', label: 'RESCUE PAD' };
    run.objectiveText = 'Land on the rescue pad';
    run.progressText = 'Slow, steep, gentle — it is a small pad';
  } else if (o.type === 'climb') {
    run.objective = null;
    run.objectiveText = `Climb to ${o.alt.toLocaleString('en-US')} m`;
    run.progressText = `Now ${Math.round(p.y).toLocaleString('en-US')} m`;
  }
}

function setMessage(run, text, sub = '', seconds = 2.4) {
  run.message = { text, sub, t: seconds };
}

function burst(run, x, y, z, color, count, speed = 16, size = 2.6, life = 0.9, grav = -4) {
  for (let i = 0; i < count && run.particles.length < 460; i++) {
    const a = Math.random() * Math.PI * 2;
    const e = (Math.random() - 0.5) * 1.6;
    const v = speed * (0.35 + Math.random() * 0.85);
    run.particles.push({
      x, y, z,
      vx: Math.cos(a) * Math.cos(e) * v, vy: Math.sin(e) * v + 3, vz: Math.sin(a) * Math.cos(e) * v,
      life: life * (0.6 + Math.random() * 0.7), maxLife: life,
      color, size: size * (0.7 + Math.random() * 0.7), alpha: 0.9, grav,
    });
  }
}

function completeObjective(run) {
  const o = run.objectives[run.objIdx];
  run.objIdx++;
  if (run.objIdx >= run.objectives.length) {
    finishRun(run, true);
    return;
  }
  sound.success();
  setMessage(run, 'Objective complete', objectiveBrief(run), 2.8);
  activateObjective(run);
}

function addScore(run, points, label) {
  run.score += Math.round(points);
  if (label) setMessage(run, label, `+${Math.round(points).toLocaleString('en-US')} pts`, 1.7);
}

// --- per-frame run update --------------------------------------------------------
function readInput(run) {
  const k = app.keys;
  let pitch = 0, roll = 0, throttleRate = 0;
  if (k.has('ArrowUp') || k.has('KeyW')) pitch += 1;
  if (k.has('ArrowDown') || k.has('KeyS')) pitch -= 1;
  if (k.has('ArrowLeft') || k.has('KeyA')) roll -= 1;
  if (k.has('ArrowRight') || k.has('KeyD')) roll += 1;
  if (k.has('ShiftLeft') || k.has('ShiftRight') || k.has('Equal')) throttleRate += 1;
  if (k.has('ControlLeft') || k.has('ControlRight') || k.has('Minus')) throttleRate -= 1;
  if (save.settings.invert) pitch = -pitch;
  if (save.settings.mouse && app.mouse.seen && !pitch && !roll) {
    roll = clamp((app.mouse.x - 0.5) * 3.2, -1, 1);
    pitch = clamp((0.5 - app.mouse.y) * 2.6, -1, 1);
    if (Math.abs(roll) < 0.07) roll = 0;
    if (Math.abs(pitch) < 0.07) pitch = 0;
    if (save.settings.invert) pitch = -pitch;
  }
  return { pitch, roll, throttleRate, brake: k.has('KeyB') };
}

function windFor(run) {
  const b = run.biome;
  const t = run.elapsed;
  let speed = 2.2;
  if (b.id === 'storm') speed = 13 + Math.sin(t * 0.23) * 4.5;
  else if (b.id === 'canyon') speed = 4.5 + Math.sin(t * 0.5) * 2;
  else if (b.id === 'alpine' || b.id === 'fjord') speed = 5;
  else if (b.id === 'city') speed = 3;
  const ang = run.windAngle + Math.sin(t * 0.05) * 0.7;
  return { x: Math.sin(ang) * speed, z: Math.cos(ang) * speed, speed };
}

function updateRun(run, dt) {
  const p = run.plane;
  const prev = { x: p.x, y: p.y, z: p.z };
  run.elapsed += dt;
  const wind = windFor(run);
  const turbulence = run.biome.id === 'storm' ? 0.85
    : run.biome.id === 'canyon' ? 0.3 : run.biome.id === 'alpine' ? 0.18 : 0.05;
  const input = readInput(run);
  run.brakeOn = input.brake;
  stepFlight(p, input, dt, {
    windX: wind.x, windZ: wind.z, turbulence, time: run.elapsed,
  });
  save.stats.distance += p.speed * dt;

  // combo decay
  if (run.comboTimer > 0) {
    run.comboTimer -= dt;
    if (run.comboTimer <= 0) run.combo = 1;
  }
  run.comboPulse = Math.max(0, run.comboPulse - dt * 2.4);
  run.dropCooldown = Math.max(0, run.dropCooldown - dt);
  if (run.message) run.message.t -= dt;

  // storm lightning
  run.flash = Math.max(0, run.flash - dt * 5.5);
  if (run.biome.weather === 'storm') {
    run.nextFlash -= dt;
    if (run.nextFlash <= 0) {
      run.flash = 0.75 + Math.random() * 0.25;
      run.nextFlash = 2.5 + Math.random() * 6;
      setTimeout(() => sound.thunder(), 250 + Math.random() * 700);
    }
  }

  // stall warning beep
  run.warnCooldown -= dt;
  if (p.stalled && run.warnCooldown <= 0) { sound.warning(); run.warnCooldown = 0.85; }

  // contrails in hard turns, exhaust shimmer for jets
  if (!p.onGround && Math.abs(p.roll) > 0.75 && p.speed > 45 && run.particles.length < 420) {
    const rx = Math.cos(p.heading), rz = -Math.sin(p.heading);
    for (const s of [-1, 1]) {
      run.particles.push({
        x: p.x + rx * s * p.aircraft.wingspan * 0.48,
        y: p.y - 0.4, z: p.z + rz * s * p.aircraft.wingspan * 0.48,
        vx: 0, vy: -0.6, vz: 0, life: 1.5, maxLife: 1.5,
        color: 'rgba(255,255,255,A)', size: 1.7, alpha: 0.5, grav: 0,
      });
    }
  }
  // particles
  for (let i = run.particles.length - 1; i >= 0; i--) {
    const pt = run.particles[i];
    pt.life -= dt;
    if (pt.life <= 0) { run.particles.splice(i, 1); continue; }
    pt.vy += (pt.grav ?? -4) * dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
  }

  updateObjectives(run, prev, dt);
  updateCrates(run, dt, wind);
  handleGround(run, dt);

  // timer
  if (run.timeLimit !== null && !run.finished && run.elapsed > run.timeLimit) {
    setMessage(run, 'Out of time', 'The courier window has closed', 2.5);
    finishRun(run, false, 'time');
  }
  if (p.hull <= 0 && !run.finished) crashRun(run, 'The hull gave out');
  if (run.finished) {
    run.finishTimer -= dt;
    if (run.finishTimer <= 0) showDebrief(run);
  }

  // sync scene for renderer + HUD
  const s = app.scene;
  s.time = run.elapsed;
  s.rings = run.rings; s.activeRing = run.activeRing;
  s.pads = run.pads; s.stars = run.stars; s.crates = run.crates;
  s.particles = run.particles; s.flash = run.flash;
  s.camMode = run.camMode; s.paused = run.paused;
  s.score = run.score; s.combo = run.combo; s.comboTimer = run.comboTimer;
  s.comboPulse = run.comboPulse;
  s.objective = run.objective; s.objectiveText = run.objectiveText;
  s.progressText = run.progressText; s.message = run.message;
  s.wind = wind; s.brakeOn = run.brakeOn;
  if (run.timeLimit !== null) {
    const left = run.timeLimit - run.elapsed;
    s.timerLabel = `⏱ ${fmtTime(left)} left`;
    s.timerUrgent = left < 30;
  } else if (run.cfg.mode === 'race') {
    s.timerLabel = `⏱ ${fmtTime(run.elapsed)}`;
    s.timerUrgent = false;
  } else if (run.cfg.mode === 'campaign') {
    const par = MISSIONS[run.cfg.missionIdx].par;
    s.timerLabel = `⏱ ${fmtTime(run.elapsed)} · par ${fmtTime(par)}`;
    s.timerUrgent = run.elapsed > par;
  } else {
    s.timerLabel = `⏱ ${fmtTime(run.elapsed)}`;
    s.timerUrgent = false;
  }
  sound.updateEngine(p.throttle, clamp(p.speed / p.aircraft.maxSpeed, 0, 1.15),
    p.aircraft.kind, !run.finished);
}

function updateObjectives(run, prev, dt) {
  const o = run.objectives[run.objIdx];
  const p = run.plane;
  if (!o || run.finished) return;
  if (o.type === 'rings') {
    const ring = run.rings[run.activeRing];
    if (ring) {
      const res = checkRing(prev, p, ring);
      if (res && res.hit) {
        run.objDone++; run.ringsHit++;
        save.stats.rings++;
        if (save.stats.rings === 1) award('first-ring');
        run.combo = Math.min(12, run.combo + (res.centre01 < 0.34 ? 2 : 1));
        run.comboTimer = 9;
        run.comboPulse = 1;
        run.bestCombo = Math.max(run.bestCombo, run.combo);
        if (run.bestCombo > save.stats.bestCombo) save.stats.bestCombo = run.bestCombo;
        if (run.combo >= 5) award('combo-5');
        if (run.combo >= 10) award('combo-10');
        if (Math.abs(p.roll) > 2.1) award('barnstormer');
        const centreBonus = Math.round((1 - res.centre01) * 260);
        const points = (240 + centreBonus) * (1 + (run.combo - 1) * 0.22);
        addScore(run, points, res.centre01 < 0.34 ? 'CENTRE HIT!' : 'Ring threaded');
        sound.ring(run.combo);
        burst(run, ring.x, ring.y, ring.z, 'rgba(255,196,92,A)', 26, 20, 2.4, 0.85);
        run.activeRing++;
        persist();
        if (run.objDone >= o.count) { completeObjective(run); return; }
      } else if (res && !res.hit && res.centre01 < 1.9) {
        setMessage(run, 'Missed the gate', 'Circle back — the amber ring is still live', 1.8);
        run.combo = 1; run.comboTimer = 0;
      }
    }
  } else if (o.type === 'stars') {
    for (const st of run.stars) {
      if (st.taken) continue;
      if (Math.hypot(st.x - p.x, st.y - p.y, st.z - p.z) < 46) {
        st.taken = true;
        run.objDone++; run.starsGot++;
        save.stats.stars++;
        if (save.stats.stars >= 25) award('star-collector');
        addScore(run, 150, 'Sky-star collected');
        sound.star();
        burst(run, st.x, st.y, st.z, 'rgba(255,226,120,A)', 20, 13, 2.2, 0.8);
        persist();
        if (run.cfg.mode === 'free' && run.stars.every((s2) => s2.taken)) {
          run.stars = makeStars(run.biome.id, run.seed + Math.floor(run.elapsed) * 31,
            14, p.x, p.z, p.heading);
        } else if (run.objDone >= o.count) { completeObjective(run); return; }
      }
    }
  } else if (o.type === 'climb') {
    if (p.y >= o.alt) {
      addScore(run, 300, `${o.alt.toLocaleString('en-US')} m reached`);
      sound.success();
      completeObjective(run);
      return;
    }
  }
  updateObjectiveMarker(run);
  void dt;
}

function dropCrate(run) {
  const o = run.objectives[run.objIdx];
  if (!o || o.type !== 'drop' || run.dropCooldown > 0 || run.finished) return;
  const p = run.plane;
  run.dropCooldown = 2.4;
  run.dropsMade++;
  run.crates.push({
    x: p.x, y: p.y - 3, z: p.z,
    vx: Math.sin(p.heading) * p.speed * 0.55, vy: -2,
    vz: Math.cos(p.heading) * p.speed * 0.55,
  });
  sound.drop();
  setMessage(run, 'Crate away', '', 1.1);
}

function updateCrates(run, dt, wind) {
  const o = run.objectives[run.objIdx];
  for (let i = run.crates.length - 1; i >= 0; i--) {
    const c = run.crates[i];
    c.vy = Math.max(c.vy - 16 * dt, -11); // parachute terminal velocity
    c.vx += (wind.x * 0.8 - c.vx) * dt * 0.7;
    c.vz += (wind.z * 0.8 - c.vz) * dt * 0.7;
    c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
    const gy = groundHeight(run.biome.id, c.x, c.z);
    let padY = gy;
    if (o && o.type === 'drop') {
      for (const pad of run.pads) {
        if (Math.hypot(pad.x - c.x, pad.z - c.z) < pad.radius) padY = Math.max(padY, pad.y);
      }
    }
    if (c.y <= padY + 1.5) {
      run.crates.splice(i, 1);
      let delivered = null;
      if (o && o.type === 'drop') {
        for (const pad of run.pads) {
          if (!pad.done && Math.hypot(pad.x - c.x, pad.z - c.z) < pad.radius) delivered = pad;
        }
      }
      if (delivered) {
        delivered.done = true;
        run.objDone++; run.dropsHit++;
        const acc = 1 - Math.hypot(delivered.x - c.x, delivered.z - c.z) / delivered.radius;
        addScore(run, 620 + acc * 420, acc > 0.72 ? 'Bullseye delivery!' : 'Delivered');
        sound.success();
        burst(run, c.x, padY + 6, c.z, 'rgba(87,227,137,A)', 30, 15, 2.5, 1);
        if (run.objDone >= o.count) { completeObjective(run); return; }
      } else {
        setMessage(run, 'Crate missed the pad', 'Lead the target less — drop earlier into wind', 2);
        sound.thud();
        burst(run, c.x, padY + 3, c.z, 'rgba(190,200,215,A)', 14, 9, 2.4, 0.7);
      }
      updateObjectiveMarker(run);
    }
  }
}

// --- ground contact, landing, crashing -------------------------------------------
function handleGround(run, dt) {
  const p = run.plane;
  if (run.finished && !run.crashed) return;
  const biomeId = run.biome.id;
  let gy = groundHeight(biomeId, p.x, p.z);
  // city rooftops are solid
  if (biomeId === 'city') {
    const gx = Math.round(p.x / 118), gz = Math.round(p.z / 118);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const b = buildingAt(gx + i, gz + j);
      if (b && Math.abs(p.x - b.x) < b.w / 2 + 3 && Math.abs(p.z - b.z) < b.d / 2 + 3) {
        gy = Math.max(gy, b.h + 6);
      }
    }
  }
  const gearH = p.gear ? 2.1 : 1.1;
  const contactY = gy + gearH;

  if (p.onGround) {
    p.y = contactY;
    // liftoff
    if (p.speed > p.aircraft.stall * 1.08 && p.pitch > 0.06 && p.throttle > 0.55) {
      p.onGround = false;
      p.vspeed = 3;
      setMessage(run, 'Airborne', '', 1.2);
      return;
    }
    if (Math.random() < dt * 14 && p.speed > 14) {
      burst(run, p.x, gy + 1, p.z, 'rgba(210,205,190,A)', 2, 4, 2.6, 0.7, 1.5);
    }
    // rollout completion for landing objectives
    const o = run.objectives[run.objIdx];
    if (o && (o.type === 'land' || o.type === 'pad') && run.landedObjective) {
      run.rolloutTimer += dt;
      if (p.speed < 9 || run.rolloutTimer > 4.5) {
        run.landedObjective = false;
        completeObjective(run);
      }
    }
    return;
  }

  if (p.y > contactY) return;

  // touchdown this frame
  const sink = Math.max(0, -p.vspeed);
  const rf = runwayFrame(biomeId, p.x, p.z);
  const field = rf.field;
  const water = terrainHeight(biomeId, p.x, p.z) < WATER_Y[biomeId] - 1;
  const onPad = biomeId === 'alpine'
    && Math.hypot(p.x - RESCUE_PAD.x, p.z - RESCUE_PAD.z) < RESCUE_PAD.radius;
  p.y = contactY;

  if (water) {
    if (sink < 2.6 && p.speed < p.aircraft.stall * 1.6) {
      burst(run, p.x, gy + 2, p.z, 'rgba(180,225,250,A)', 42, 14, 3, 1.1);
      sound.thud();
      finishRun(run, false, 'ditched');
    } else {
      crashRun(run, 'You hit the water hard');
    }
    return;
  }

  if (sink > 7.5 || (sink > 5.2 && !rf.onRunway && !onPad)) {
    crashRun(run, sink > 7.5 ? 'The descent was not survivable' : 'Terrain impact');
    return;
  }

  // bounce a hot, firm arrival back into the air
  if (sink > 3.4 && p.speed > p.aircraft.stall * 1.45 && p.gear) {
    p.vspeed = sink * 0.42;
    p.y = contactY + 2.5;
    p.pitch = Math.max(p.pitch, 0.05);
    p.hull -= 12;
    setMessage(run, 'Bounced!', 'Ease her down — flare before touchdown', 1.8);
    sound.thud();
    burst(run, p.x, gy + 1, p.z, 'rgba(220,220,220,A)', 16, 8, 2.6, 0.7);
    return;
  }

  p.onGround = true;
  p.vspeed = 0;
  save.stats.landings++;
  if (p.fuel <= 0.5) award('deadstick');
  burst(run, p.x, gy + 1, p.z, 'rgba(235,235,235,A)', 20, 7, 2.8, 0.8, 1);
  sound.thud();

  const o = run.objectives[run.objIdx];
  if (rf.onRunway || rf.nearField) {
    const headingDiff = Math.min(
      Math.abs(wrapAngle(p.heading - field.heading)),
      Math.abs(wrapAngle(p.heading - field.heading - Math.PI)));
    const alongFrac = clamp((rf.along + field.length / 2) / field.length, 0, 1);
    const result = landingScore({
      sink, speed: p.speed, stall: p.aircraft.stall, lat: rf.lat,
      headingDiff, alongFrac: wrapAngle(p.heading - field.heading) > Math.PI / 2
        || wrapAngle(p.heading - field.heading) < -Math.PI / 2 ? 1 - alongFrac : alongFrac,
      gearDown: p.gear, flaps: p.flaps,
    });
    run.landing = { ...result, sink, speedKt: Math.round(p.speed * 1.94384) };
    if (result.score >= 900) award('greased');
    if (!p.gear) { p.hull -= 38; sound.scrape(); }
    else if (sink > 4) p.hull -= 22;
    else if (sink > 3) p.hull -= 9;
    if (o && o.type === 'land') {
      run.landedObjective = true;
      run.rolloutTimer = 0;
      addScore(run, result.score, `Landing ${result.grade} — ${result.score}/1000`);
    } else {
      setMessage(run, `Touchdown · ${result.grade} (${result.score}/1000)`,
        result.notes[0] || '', 2.6);
      if (run.cfg.mode === 'free') addScore(run, Math.round(result.score / 2), '');
    }
  } else if (onPad) {
    const score = Math.round(clamp(1000 - sink * 130 - Math.abs(p.speed - 26) * 6, 150, 1000));
    run.landing = {
      score, grade: score >= 850 ? 'S' : score >= 700 ? 'A' : 'B',
      notes: ['Rescue pad touchdown'], sink, speedKt: Math.round(p.speed * 1.94384),
    };
    if (sink > 3.6) p.hull -= 18;
    if (o && o.type === 'pad') {
      run.landedObjective = true;
      run.rolloutTimer = 0;
      addScore(run, score, `Pad landing ${run.landing.grade} — ${score}/1000`);
    } else {
      setMessage(run, 'Pad touchdown', '', 2);
    }
  } else {
    // rough-field arrival
    if (sink > 2.6 || p.speed > p.aircraft.stall * 1.7) {
      p.hull -= 30;
      setMessage(run, 'Rough landing!', 'Hull damaged — find a runway next time', 2.4);
      sound.scrape();
    } else {
      p.hull -= 8;
      setMessage(run, 'Field landing', 'Throttle up and pitch to take off again', 2.4);
    }
    if (!p.gear) p.hull -= 25;
  }
  persist();
}

function crashRun(run, reason) {
  if (run.finished) return;
  run.crashed = true;
  const p = run.plane;
  burst(run, p.x, p.y + 2, p.z, 'rgba(255,140,60,A)', 60, 24, 3.6, 1.3);
  burst(run, p.x, p.y + 2, p.z, 'rgba(70,70,80,A)', 34, 13, 4.4, 1.8, 2);
  sound.thud();
  setTimeout(() => sound.thunder(), 60);
  finishRun(run, false, 'crash', reason);
}

function finishRun(run, completed, how = 'complete', reason = '') {
  if (run.finished) return;
  run.finished = true;
  run.finishTimer = run.crashed ? 1.7 : 1.1;
  run.result = { completed, how, reason };
  // time bonuses / records
  if (completed && run.cfg.mode === 'race') {
    const prev = save.bestTimes[run.biome.id];
    if (!prev || run.elapsed < prev) save.bestTimes[run.biome.id] = run.elapsed;
    run.score += Math.max(0, Math.round((300 - run.elapsed) * 9));
  }
  if (completed && run.cfg.mode === 'courier') award('night-owl');
  if (completed && run.cfg.mode === 'storm' && run.plane.hull / run.plane.maxHull > 0.5) {
    award('storm-rider');
  }
  if (completed) sound.success(); else sound.fail();
  persist();
}

function showDebrief(run) {
  app.screen = 'debrief';
  const p = run.plane;
  const completed = run.result.completed;
  const hullRatio = clamp(p.hull / p.maxHull, 0, 1);
  let scoreRatio = run.targetScore > 0 ? run.score / run.targetScore : 0;
  if (run.cfg.mode === 'campaign' && completed) {
    const par = MISSIONS[run.cfg.missionIdx].par;
    scoreRatio *= clamp(par / Math.max(run.elapsed, 1), 0.55, 1.12);
  }
  const stars = run.cfg.mode === 'free' ? 0 : starsFor({ completed, scoreRatio, hullRatio });
  if (completed && run.cfg.mode === 'campaign') {
    const prev = save.missions[run.cfg.missionIdx] || { stars: 0, best: 0 };
    save.missions[run.cfg.missionIdx] = {
      stars: Math.max(prev.stars, stars),
      best: Math.max(prev.best, run.score),
    };
    const done = MISSIONS.filter((_m, i) => missionStars(i) > 0).length;
    if (done >= 6) award('campaign-6');
    if (done >= 12) award('campaign-12');
    if (stars === 3) award('three-stars');
    persist();
  }
  const title = completed
    ? (run.cfg.mode === 'free' ? 'Flight logged' : 'Mission complete')
    : run.result.how === 'crash' ? 'Aircraft down'
    : run.result.how === 'ditched' ? 'Ditched safely'
    : run.result.how === 'time' ? 'Out of time' : 'Flight over';
  const sub = completed
    ? objectiveBriefDone(run)
    : (run.result.reason || 'The atlas keeps the page for another attempt.');
  const nextMission = run.cfg.mode === 'campaign' && completed
    && run.cfg.missionIdx + 1 < MISSIONS.length ? run.cfg.missionIdx + 1 : -1;
  ui.innerHTML = `
  <div class="screen">
    <div class="panel debrief">
      <h2>${esc(title)}</h2>
      <p class="sub">${esc(modeTitle(run))} · ${esc(run.biome.name)} · ${esc(run.aircraft.name)}</p>
      ${run.cfg.mode !== 'free' ? `<div class="big-stars">${starsHtml(stars)}</div>` : ''}
      ${run.landing ? `<div><span class="grade-badge">${run.landing.grade}</span>
        <p class="notes">Landing ${run.landing.score}/1000 · sink ${(run.landing.sink * 196.85).toFixed(0)} fpm
        · ${run.landing.speedKt} kt<br>${run.landing.notes.map(esc).join(' · ')}</p></div>` : ''}
      <p class="notes">${esc(sub)}</p>
      <table class="score-table">
        <tr><td>Score</td><td>${run.score.toLocaleString('en-US')}</td></tr>
        <tr><td>Time</td><td>${fmtTime(run.elapsed)}</td></tr>
        <tr><td>Rings threaded</td><td>${run.ringsHit}</td></tr>
        <tr><td>Best combo</td><td>x${run.bestCombo}</td></tr>
        ${run.dropsMade ? `<tr><td>Deliveries</td><td>${run.dropsHit} of ${run.dropsMade} crates</td></tr>` : ''}
        ${run.starsGot ? `<tr><td>Sky-stars</td><td>${run.starsGot}</td></tr>` : ''}
        <tr><td>Hull remaining</td><td>${Math.round(hullRatio * 100)}%</td></tr>
        <tr><td>Fuel remaining</td><td>${Math.round(p.fuel)}%</td></tr>
      </table>
      <div class="btn-row" style="justify-content:center">
        ${nextMission >= 0 ? `<button class="btn primary" data-act="next">Next mission: ${esc(MISSIONS[nextMission].name)}</button>` : ''}
        <button class="btn ${nextMission >= 0 ? '' : 'primary'}" data-act="retry">Fly again</button>
        <button class="btn" data-act="menu">Menu</button>
      </div>
    </div>
  </div>`;
  statusEl.textContent = `${title}. Score ${run.score}.`;
  ui.querySelector('[data-act="retry"]').addEventListener('click', () => {
    sound.click(); startRun({ ...run.cfg, seed: undefined });
  });
  ui.querySelector('[data-act="menu"]').addEventListener('click', () => { sound.click(); showTitle(); });
  const nextBtn = ui.querySelector('[data-act="next"]');
  if (nextBtn) nextBtn.addEventListener('click', () => {
    sound.click();
    const m = MISSIONS[nextMission];
    startRun({ mode: 'campaign', biomeId: m.biome, aircraftId: m.aircraft, missionIdx: nextMission });
  });
}
function objectiveBriefDone(run) {
  if (run.cfg.mode === 'race') return `Lap complete in ${fmtTime(run.elapsed)} over ${run.biome.name}.`;
  if (run.cfg.mode === 'landing') return `Rolled out at ${AIRFIELDS[run.biome.id].name}.`;
  if (run.cfg.mode === 'courier') return 'Every crate delivered before the window closed.';
  if (run.cfg.mode === 'storm') return 'Through the squall and down in one piece.';
  if (run.cfg.mode === 'campaign') return MISSIONS[run.cfg.missionIdx].brief;
  return 'A good day in the atlas.';
}

// --- input -----------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) { app.keys.add(e.code); return; }
  app.keys.add(e.code);
  const run = app.run;
  if (app.screen !== 'flying' || !run) return;
  sound.ensure();
  const p = run.plane;
  switch (e.code) {
    case 'KeyG':
      p.gear = !p.gear;
      setMessage(run, p.gear ? 'Gear down' : 'Gear up', '', 1.1);
      sound.click();
      break;
    case 'KeyF':
      p.flaps = !p.flaps;
      setMessage(run, p.flaps ? 'Flaps set' : 'Flaps up', '', 1.1);
      sound.click();
      break;
    case 'Space':
      dropCrate(run);
      break;
    case 'KeyC':
      run.camMode = run.camMode === 'chase' ? 'cockpit' : 'chase';
      setMessage(run, run.camMode === 'cockpit' ? 'Cockpit view' : 'Chase view', '', 1.1);
      break;
    case 'KeyP': case 'Escape':
      run.paused = !run.paused;
      break;
    case 'KeyH':
      run.paused = true;
      showHelp('flight');
      break;
    case 'KeyM':
      save.settings.sound = !save.settings.sound;
      sound.setMuted(!save.settings.sound);
      persist();
      setMessage(run, save.settings.sound ? 'Sound on' : 'Muted', '', 1.1);
      break;
    case 'KeyR': {
      // reset to a safe approach toward the current objective
      const o = run.objective;
      const tx = o ? o.x : p.x + Math.sin(p.heading) * 1200;
      const tz = o ? o.z : p.z + Math.cos(p.heading) * 1200;
      const heading = Math.atan2(tx - p.x, tz - p.z);
      p.heading = heading;
      p.x = tx - Math.sin(heading) * 1300;
      p.z = tz - Math.cos(heading) * 1300;
      p.y = Math.max(groundHeight(run.biome.id, p.x, p.z) + 300, (o ? o.y : p.y) + 40);
      p.pitch = 0; p.roll = 0; p.onGround = false;
      p.speed = p.aircraft.cruise; p.throttle = 0.72;
      p.hull = Math.max(p.hull - 5, 12);
      setMessage(run, 'Reset to approach', 'Hull -5% for the tow', 1.6);
      break;
    }
    case 'KeyQ':
      if (run.paused) { run.paused = false; sound.updateEngine(0, 0, p.aircraft.kind, false); showTitle(); }
      break;
    default:
      break;
  }
});
window.addEventListener('keyup', (e) => app.keys.delete(e.code));
window.addEventListener('blur', () => app.keys.clear());
window.addEventListener('mousemove', (e) => {
  app.mouse.x = e.clientX / window.innerWidth;
  app.mouse.y = e.clientY / window.innerHeight;
  app.mouse.seen = true;
});
window.addEventListener('wheel', (e) => {
  if (app.screen === 'flying' && app.run && !app.run.paused) {
    app.run.plane.throttle = clamp(app.run.plane.throttle - Math.sign(e.deltaY) * 0.06, 0, 1);
  }
}, { passive: true });
window.addEventListener('resize', () => renderer.resize());
canvas.addEventListener('pointerdown', () => sound.ensure());

// --- screenshot staging (?shot=1..4) ----------------------------------------------
// Deterministic mid-action scenes rendered by the real game code: same
// physics state, objectives, HUD and renderer as live play, frozen at a
// chosen moment so the frame is reproducible.
function stageShot(n) {
  const setups = {
    1: { mode: 'race', biomeId: 'coast', aircraftId: 'sparrow', seed: 121901 },
    2: { mode: 'landing', biomeId: 'city', aircraftId: 'nightjar', seed: 121902 },
    3: { mode: 'race', biomeId: 'canyon', aircraftId: 'kestrel', seed: 121903 },
    4: { mode: 'storm', biomeId: 'storm', aircraftId: 'pelican', seed: 121904 },
  };
  const cfg = setups[n] || setups[1];
  startRun(cfg);
  const run = app.run;
  const p = run.plane;
  run.elapsed = [64, 38, 96, 121][n - 1] || 60;
  if (n === 1 || n === 3 || n === 4) {
    const targetIdx = n === 1 ? 3 : n === 3 ? 5 : 3;
    run.activeRing = targetIdx;
    run.objDone = targetIdx;
    run.ringsHit = targetIdx;
    const ring = run.rings[targetIdx];
    const back = n === 3 ? 440 : n === 4 ? 470 : 430;
    p.x = ring.x - Math.sin(ring.heading) * back;
    p.z = ring.z - Math.cos(ring.heading) * back;
    p.y = ring.y - 14;
    p.heading = ring.heading + (n === 1 ? 0.03 : -0.02);
    p.roll = n === 1 ? 0.42 : n === 3 ? -0.55 : 0.3;
    p.pitch = 0.045;
    p.throttle = n === 3 ? 0.92 : 0.78;
    p.speed = n === 3 ? 86 : n === 4 ? 58 : 52;
    p.gear = false; p.flaps = false;
    run.combo = n === 1 ? 4 : n === 3 ? 7 : 3;
    run.comboTimer = 7;
    run.bestCombo = run.combo;
    run.score = n === 1 ? 4860 : n === 3 ? 9240 : 3980;
    if (n === 4) { p.hull = Math.round(p.maxHull * 0.82); run.flash = 0.32; }
    setMessage(run, n === 1 ? 'CENTRE HIT!' : n === 3 ? 'Combo x7 — keep threading' : 'Squall line ahead',
      n === 1 ? '+612 pts' : n === 3 ? '+940 pts' : 'Crosswind 28 kt', 2.6);
  } else if (n === 2) {
    const field = AIRFIELDS.city;
    p.x = field.x - field.fx * (field.length / 2 + 820);
    p.z = field.z - field.fz * (field.length / 2 + 820);
    p.y = field.elev + 104;
    p.heading = field.heading + 0.012;
    p.roll = -0.07;
    p.pitch = -0.055;
    p.throttle = 0.44;
    p.speed = 41;
    p.gear = true; p.flaps = true;
    run.score = 0;
    setMessage(run, '', '', 0);
    run.message = null;
  }
  // a few contrail puffs behind the wingtips for depth
  for (let i = 0; i < 22; i++) {
    const back = i * 14;
    const rx = Math.cos(p.heading), rz = -Math.sin(p.heading);
    for (const s of [-1, 1]) {
      run.particles.push({
        x: p.x - Math.sin(p.heading) * back + rx * s * p.aircraft.wingspan * 0.48,
        y: p.y - 0.4 - i * 0.12, z: p.z - Math.cos(p.heading) * back + rz * s * p.aircraft.wingspan * 0.48,
        vx: 0, vy: 0, vz: 0, life: 1.4 - i * 0.05, maxLife: 1.4,
        color: 'rgba(255,255,255,A)', size: 1.6 + i * 0.16, alpha: 0.42, grav: 0,
      });
    }
  }
  updateObjectiveMarker(run);
  // sync scene once; the loop renders this frozen state
  const s = app.scene;
  s.time = run.elapsed;
  s.rings = run.rings; s.activeRing = run.activeRing;
  s.pads = run.pads; s.stars = run.stars; s.crates = run.crates;
  s.particles = run.particles; s.flash = run.flash;
  s.score = run.score; s.combo = run.combo; s.comboTimer = run.comboTimer;
  s.objective = run.objective; s.objectiveText = run.objectiveText;
  s.progressText = run.progressText; s.message = run.message;
  s.wind = windFor(run);
  s.timerLabel = run.cfg.mode === 'race' ? `⏱ ${fmtTime(run.elapsed)}` : '';
  app.shotFrozen = true;
}

// --- main loop ---------------------------------------------------------------------
let lastTs = performance.now();
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = clamp((ts - lastTs) / 1000, 0, 0.05);
  lastTs = ts;
  app.time += dt;
  const ctx = renderer.ctx;
  if (app.shotFrozen) {
    const s = app.scene;
    renderer.begin(s);
    renderer.drawWorld(s);
    drawHud(ctx, renderer.W, renderer.H, s, renderer);
    return;
  }
  if (app.screen === 'flying' && app.run) {
    if (!app.run.paused) updateRun(app.run, dt);
    const s = app.scene;
    renderer.begin(s);
    renderer.drawWorld(s);
    drawHud(ctx, renderer.W, renderer.H, s, renderer);
  } else {
    stepAttract(dt);
    const s = app.scene;
    renderer.begin(s);
    renderer.drawWorld(s);
  }
}

if (app.shot) stageShot(Number(app.shot));
else showTitle();
requestAnimationFrame(frame);
