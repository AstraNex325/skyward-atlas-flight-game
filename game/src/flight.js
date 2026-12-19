// Skyward Atlas — arcade flight model. Pure state stepping (no DOM), so the
// headless sim test drives the exact code the browser flies with.

import { clamp, lerp, wrapAngle } from './world.js';

export const KNOTS = 1.94384; // m/s -> knots
export const FEET = 3.28084; // m -> feet

export function makePlane(aircraft, x, y, z, heading) {
  return {
    aircraft,
    x, y, z, heading,
    pitch: 0, roll: 0,
    speed: aircraft.cruise,
    throttle: 0.72,
    vspeed: 0, gforce: 1,
    gear: false, flaps: false, brake: false,
    fuel: 100, hull: aircraft.hull, maxHull: aircraft.hull,
    stalled: false, onGround: false, engineOut: false,
    distance: 0, shake: 0,
  };
}

// input: { pitch: -1..1 (+climb), roll: -1..1 (+bank right),
//          throttleRate: -1..1 per second, brake: bool }
// env:   { windX, windZ, turbulence: 0..1, time }
export function stepFlight(p, input, dt, env = {}) {
  const a = p.aircraft;
  const windX = env.windX || 0, windZ = env.windZ || 0;
  const turb = env.turbulence || 0;
  const t = env.time || 0;

  if (p.fuel > 0) {
    p.throttle = clamp(p.throttle + (input.throttleRate || 0) * dt * 0.55, 0, 1);
    p.fuel = Math.max(0, p.fuel - p.throttle * a.fuelBurn * dt * 0.16);
    p.engineOut = false;
  } else {
    p.throttle = Math.max(0, p.throttle - dt * 0.8);
    p.engineOut = true;
  }

  // attitude
  const agility = a.agility * clamp(p.speed / a.cruise, 0.45, 1.25);
  const pitchRate = (input.pitch || 0) * 0.85 * agility;
  p.pitch += pitchRate * dt;
  if (!input.pitch) p.pitch -= p.pitch * Math.min(1, dt * 0.55); // trim toward level
  p.roll += (input.roll || 0) * 2.5 * agility * dt;
  if (!input.roll) p.roll -= p.roll * Math.min(1, dt * 1.5); // dihedral self-level
  p.roll = clamp(p.roll, -Math.PI, Math.PI);
  p.pitch = clamp(p.pitch, -1.12, 1.12);

  // stall: below stall speed (flaps lower it) lift fades and the nose drops
  const stallSpeed = a.stall * (p.flaps ? 0.82 : 1);
  p.stalled = p.speed < stallSpeed && !p.onGround;
  let lift = 1;
  if (p.stalled) {
    lift = clamp(p.speed / stallSpeed, 0.25, 1);
    p.pitch -= dt * 0.55;
    p.shake = Math.min(1, p.shake + dt * 3);
  } else {
    p.shake = Math.max(0, p.shake - dt * 2.2);
  }

  // speed: chase a throttle-set target, trade speed for height when pitching
  let target = lerp(stallSpeed * 0.8, a.maxSpeed, Math.pow(p.throttle, 0.75));
  if (p.flaps) target -= 9;
  if (p.gear) target -= 5;
  if (input.brake) target -= 26;
  const spool = 0.22 + a.accel / 38;
  p.speed += (target - p.speed) * Math.min(1, spool * dt);
  p.speed -= Math.sin(p.pitch) * 21 * dt;
  p.speed = clamp(p.speed, 6, a.maxSpeed * 1.28);

  // coordinated turn from bank
  const bank = clamp(p.roll, -1.25, 1.25);
  const turnRate = Math.tan(bank) * 9.81 / Math.max(p.speed, 26) * 1.18;
  p.heading = wrapAngle(p.heading + turnRate * dt);
  p.gforce = clamp(1 / Math.max(0.35, Math.cos(p.roll)) + pitchRate * p.speed / 95, -1.5, 6);

  // turbulence: gusts roll and heave the airframe
  let heave = 0;
  if (turb > 0 && !p.onGround) {
    p.roll += Math.sin(t * 2.7 + p.x * 0.01) * turb * dt * 0.55;
    heave = Math.sin(t * 3.9 + p.z * 0.008) * turb * 3.4;
    p.shake = Math.max(p.shake, turb * 0.55);
  }

  const fwd = Math.cos(p.pitch) * p.speed;
  p.vspeed = Math.sin(p.pitch) * p.speed * lift - (p.stalled ? (1 - lift) * 13 : 0) + heave;
  if (p.onGround) {
    p.vspeed = 0;
    p.pitch -= p.pitch * Math.min(1, dt * 4);
    p.roll -= p.roll * Math.min(1, dt * 4);
    if (input.brake) p.speed = Math.max(0, p.speed - dt * 9);
    p.speed = Math.max(0, p.speed - dt * (p.throttle > 0.4 ? -2.5 : 3.2));
  }
  p.x += (Math.sin(p.heading) * fwd + windX) * dt;
  p.z += (Math.cos(p.heading) * fwd + windZ) * dt;
  p.y += p.vspeed * dt;
  p.distance += p.speed * dt;
  return p;
}

// Did the segment prev->now pass through the ring disc? Returns
// { hit, centre01 } where centre01 is 0 at the bullseye, 1 at the rim,
// or null when the ring plane was not crossed this step.
export function checkRing(prev, now, ring) {
  const nx = Math.sin(ring.heading), nz = Math.cos(ring.heading);
  const dPrev = (prev.x - ring.x) * nx + (prev.z - ring.z) * nz;
  const dNow = (now.x - ring.x) * nx + (now.z - ring.z) * nz;
  if ((dPrev < 0 && dNow < 0) || (dPrev > 0 && dNow > 0) || dPrev === dNow) return null;
  const t = dPrev / (dPrev - dNow);
  const cx = prev.x + (now.x - prev.x) * t;
  const cy = prev.y + (now.y - prev.y) * t;
  const cz = prev.z + (now.z - prev.z) * t;
  const dist = Math.hypot(cx - ring.x, cy - ring.y, cz - ring.z);
  return { hit: dist <= ring.radius, centre01: dist / ring.radius, dist };
}

// Landing quality, 0..1000. sink is m/s downward at touchdown (positive),
// lat metres from centreline, headingDiff radians to runway heading,
// alongFrac 0 at threshold .. 1 at far end (touchdown zone is 0.08..0.35).
export function landingScore({ sink, speed, stall, lat, headingDiff, alongFrac, gearDown, flaps }) {
  const notes = [];
  let score = 1000;
  const sinkPenalty = clamp((sink - 1.1) * 150, 0, 430);
  score -= sinkPenalty;
  if (sink <= 1.1) notes.push('Butter-smooth touchdown');
  else if (sink > 3.4) notes.push('Firm arrival — the gear felt that');
  const ideal = stall * 1.38;
  const speedPenalty = clamp(Math.abs(speed - ideal) * 7.5, 0, 190);
  score -= speedPenalty;
  if (speed > ideal + 14) notes.push('Floated in hot');
  if (speed < ideal - 9) notes.push('Slow and mushy on final');
  const latPenalty = clamp(Math.abs(lat) * 9, 0, 200);
  score -= latPenalty;
  if (Math.abs(lat) <= 2.5) notes.push('Dead on the centreline');
  else if (Math.abs(lat) > 11) notes.push('Well off the centreline');
  const alignPenalty = clamp(Math.abs(headingDiff) * 420, 0, 170);
  score -= alignPenalty;
  if (Math.abs(headingDiff) > 0.22) notes.push('Crabbed at touchdown');
  let zonePenalty = 0;
  if (alongFrac < 0.04) { zonePenalty = 130; notes.push('Landed short of the markers'); }
  else if (alongFrac > 0.45) { zonePenalty = clamp((alongFrac - 0.45) * 320, 0, 190); notes.push('Long landing — runway ran out fast'); }
  else if (alongFrac >= 0.08 && alongFrac <= 0.35) notes.push('Right in the touchdown zone');
  score -= zonePenalty;
  if (flaps) score += 25;
  if (!gearDown) { score = Math.min(score, 120); notes.push('Gear-up landing!'); }
  score = Math.round(clamp(score, 0, 1000));
  const grade = score >= 900 ? 'S' : score >= 780 ? 'A' : score >= 620 ? 'B'
    : score >= 450 ? 'C' : score >= 280 ? 'D' : 'E';
  return { score, grade, notes };
}

// Stars for a finished run: completion + pace/score quality.
export function starsFor({ completed, scoreRatio, hullRatio }) {
  if (!completed) return 0;
  let stars = 1;
  if (scoreRatio >= 0.55) stars++;
  if (scoreRatio >= 0.82 && hullRatio >= 0.6) stars++;
  return stars;
}
