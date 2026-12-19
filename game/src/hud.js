// Skyward Atlas — heads-up display and instrument cluster, drawn on the
// same canvas after the world: compass tape, speed/altitude tapes, six
// lit gauges, minimap, objective marker and warnings.

import { FEET, KNOTS } from './flight.js';
import { AIRFIELDS, clamp, groundHeight, headingDeg, lerp, wrapAngle } from './world.js';

const PANEL = 'rgba(8,16,28,0.62)';
const EDGE = 'rgba(120,200,255,0.4)';
const CYAN = '#7fd8ff';
const AMBER = '#ffb43a';
const GREEN = '#57e389';
const RED = '#ff5a5a';

function panel(ctx, x, y, w, h, r = 10) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 1.2;
  ctx.stroke();
}
function text(ctx, str, x, y, size, color = '#eaf4fc', weight = 700, align = 'center') {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px system-ui, 'Segoe UI', sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
export const fmtTime = (s) => {
  s = Math.max(0, Math.round(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function drawHud(ctx, W, H, state, renderer) {
  const p = state.plane;
  const knots = p.speed * KNOTS;
  const altFt = p.y * FEET;
  const agl = p.y - groundHeight(state.biome.id, p.x, p.z);
  const hdg = headingDeg(p.heading);

  drawCompass(ctx, W, state, hdg);
  drawSpeedTape(ctx, H, state, knots);
  drawAltTape(ctx, W, H, state, altFt, agl);
  drawScorePanel(ctx, state);
  drawMinimap(ctx, W, state);
  drawObjectiveBanner(ctx, W, state);
  drawFlightPathMarker(ctx, W, H, state);
  if (state.objective) drawObjectiveMarker(ctx, W, H, state, renderer);
  drawGauges(ctx, W, H, state, knots, altFt, hdg);
  drawBars(ctx, H, state);
  drawWarnings(ctx, W, H, state, agl);
  drawMessages(ctx, W, H, state);
  drawHint(ctx, W, H, state);
}

function drawCompass(ctx, W, state, hdg) {
  const w = Math.min(520, W * 0.44), x = W / 2 - w / 2, y = 14, h = 40;
  panel(ctx, x, y, w, h, 9);
  const pxPerDeg = w / 110;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 7); ctx.clip();
  const cardinals = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -75; d <= 75; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const tx = W / 2 + (deg - hdg + (deg - hdg > 180 ? -360 : deg - hdg < -180 ? 360 : 0)) * pxPerDeg;
    if (tx < x + 6 || tx > x + w - 6) continue;
    const major = deg % 15 === 0;
    ctx.strokeStyle = major ? CYAN : 'rgba(160,210,240,0.55)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(tx, y + h - 8);
    ctx.lineTo(tx, y + h - (major ? 17 : 12));
    ctx.stroke();
    if (cardinals[deg]) {
      text(ctx, cardinals[deg], tx, y + 13, deg % 90 === 0 ? 16 : 12,
        deg === 0 ? AMBER : '#dceefb', 800);
    } else if (deg % 30 === 0) {
      text(ctx, String(deg / 10).padStart(2, '0'), tx, y + 13, 11, 'rgba(200,228,248,0.85)', 700);
    }
  }
  // objective bearing bug
  if (state.objective) {
    const p = state.plane;
    const bearing = headingDeg(Math.atan2(state.objective.x - p.x, state.objective.z - p.z));
    let rel = bearing - hdg;
    if (rel > 180) rel -= 360; if (rel < -180) rel += 360;
    const bx = clamp(W / 2 + rel * pxPerDeg, x + 12, x + w - 12);
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.moveTo(bx, y + h - 4);
    ctx.lineTo(bx - 6, y + h - 14);
    ctx.lineTo(bx + 6, y + h - 14);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // centre caret + digital heading
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(W / 2, y + h + 9);
  ctx.lineTo(W / 2 - 7, y + h - 1);
  ctx.lineTo(W / 2 + 7, y + h - 1);
  ctx.closePath(); ctx.fill();
  text(ctx, `${String(Math.round(hdg) % 360).padStart(3, '0')}°`, W / 2, y + h + 22, 15, '#ffffff', 800);
}

function drawSpeedTape(ctx, H, state, knots) {
  const p = state.plane;
  const x = 16, w = 74, h = Math.min(330, H * 0.44), y = H / 2 - h / 2;
  panel(ctx, x, y, w, h, 9);
  text(ctx, 'KNOTS', x + w / 2, y + 15, 10, CYAN, 800);
  const pxPerKt = h / 130;
  const stallKt = p.aircraft.stall * (p.flaps ? 0.82 : 1) * KNOTS;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 24, w - 6, h - 52, 6); ctx.clip();
  // stall band
  const stallY = y + h / 2 + (knots - stallKt) * pxPerKt;
  ctx.fillStyle = 'rgba(255,70,70,0.34)';
  ctx.fillRect(x + 3, stallY, w - 6, y + h - stallY);
  for (let kt = Math.floor((knots - 70) / 10) * 10; kt <= knots + 70; kt += 10) {
    if (kt < 0) continue;
    const ty = y + h / 2 - (kt - knots) * pxPerKt;
    if (ty < y + 26 || ty > y + h - 28) continue;
    ctx.strokeStyle = 'rgba(190,225,250,0.8)';
    ctx.lineWidth = kt % 20 === 0 ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(x + w - 16, ty); ctx.lineTo(x + w - 5, ty); ctx.stroke();
    if (kt % 20 === 0) text(ctx, String(kt), x + 26, ty, 12, '#dceefb', 700);
  }
  ctx.restore();
  // current value box
  ctx.fillStyle = p.stalled ? '#a32323' : '#0e2c44';
  ctx.beginPath(); ctx.roundRect(x + 6, y + h / 2 - 16, w - 12, 32, 6); ctx.fill();
  ctx.strokeStyle = p.stalled ? RED : CYAN; ctx.lineWidth = 1.6; ctx.stroke();
  text(ctx, String(Math.round(knots)), x + w / 2, y + h / 2 + 1, 21, '#ffffff', 800);
  text(ctx, p.stalled ? 'STALL' : `VS ${Math.round(stallKt)}`, x + w / 2, y + h - 14, 10.5,
    p.stalled ? RED : 'rgba(190,225,250,0.8)', 800);
}

function drawAltTape(ctx, W, H, state, altFt, agl) {
  const p = state.plane;
  const w = 86, x = W - 16 - w, h = Math.min(330, H * 0.44), y = H / 2 - h / 2;
  panel(ctx, x, y, w, h, 9);
  text(ctx, 'ALT FT', x + w / 2, y + 15, 10, CYAN, 800);
  const pxPerFt = h / 2600;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 24, w - 6, h - 52, 6); ctx.clip();
  for (let ft = Math.floor((altFt - 1400) / 200) * 200; ft <= altFt + 1400; ft += 200) {
    if (ft < 0) continue;
    const ty = y + h / 2 - (ft - altFt) * pxPerFt;
    if (ty < y + 26 || ty > y + h - 28) continue;
    ctx.strokeStyle = 'rgba(190,225,250,0.8)';
    ctx.lineWidth = ft % 1000 === 0 ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(x + 5, ty); ctx.lineTo(x + 16, ty); ctx.stroke();
    if (ft % 500 === 0) text(ctx, ft >= 1000 ? `${(ft / 1000).toFixed(ft % 1000 ? 1 : 0)}k` : String(ft),
      x + 42, ty, 12, '#dceefb', 700);
  }
  ctx.restore();
  ctx.fillStyle = '#0e2c44';
  ctx.beginPath(); ctx.roundRect(x + 6, y + h / 2 - 16, w - 12, 32, 6); ctx.fill();
  ctx.strokeStyle = CYAN; ctx.lineWidth = 1.6; ctx.stroke();
  text(ctx, Math.round(altFt).toLocaleString('en-US'), x + w / 2, y + h / 2 + 1, 19, '#ffffff', 800);
  const vsi = Math.round(p.vspeed * FEET * 60 / 50) * 50;
  text(ctx, `AGL ${Math.max(0, Math.round(agl * FEET))} ft`, x + w / 2, y + h - 24, 10.5,
    agl < 60 ? AMBER : 'rgba(190,225,250,0.85)', 800);
  text(ctx, `${vsi >= 0 ? '▲' : '▼'} ${Math.abs(vsi)} fpm`, x + w / 2, y + h - 11, 10,
    vsi >= 0 ? GREEN : 'rgba(255,190,120,0.95)', 700);
}

function drawScorePanel(ctx, state) {
  const x = 16, y = 14, w = 196, h = state.timerLabel ? 104 : 78;
  panel(ctx, x, y, w, h, 10);
  text(ctx, state.modeTitle.toUpperCase(), x + 14, y + 19, 12.5, CYAN, 800, 'left');
  text(ctx, state.score.toLocaleString('en-US'), x + 14, y + 46, 27, '#ffffff', 800, 'left');
  text(ctx, 'SCORE', x + w - 14, y + 46, 10, 'rgba(190,225,250,0.75)', 800, 'right');
  if (state.combo > 1) {
    const pulse = 1 + Math.max(0, state.comboPulse || 0) * 0.35;
    ctx.save();
    ctx.translate(x + 14, y + 68);
    ctx.scale(pulse, pulse);
    text(ctx, `COMBO x${state.combo}`, 0, 0, 15, AMBER, 800, 'left');
    ctx.restore();
    // combo decay bar
    ctx.fillStyle = 'rgba(255,180,58,0.25)';
    ctx.fillRect(x + 108, y + 64, 74, 7);
    ctx.fillStyle = AMBER;
    ctx.fillRect(x + 108, y + 64, 74 * clamp(state.comboTimer / 9, 0, 1), 7);
  } else if (state.progressText) {
    text(ctx, state.progressText, x + 14, y + 68, 13.5, '#dceefb', 700, 'left');
  }
  if (state.timerLabel) {
    const urgent = state.timerUrgent;
    text(ctx, state.timerLabel, x + 14, y + 90, 15, urgent ? RED : '#ffffff', 800, 'left');
  }
}

function drawMinimap(ctx, W, state) {
  const p = state.plane;
  const r = 84, cx = W - 16 - r, cy = 14 + r;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(6,18,30,0.66)'; ctx.fill();
  ctx.strokeStyle = EDGE; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r - 2, 0, Math.PI * 2); ctx.clip();
  const range = 3400;
  const scale = r / range;
  // range rings
  ctx.strokeStyle = 'rgba(120,200,255,0.22)';
  for (const rr of [r / 3, (r * 2) / 3]) {
    ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.stroke();
  }
  const toMap = (wx, wz) => {
    const dx = wx - p.x, dz = wz - p.z;
    const fwd = dx * Math.sin(p.heading) + dz * Math.cos(p.heading);
    const right = dx * Math.cos(p.heading) - dz * Math.sin(p.heading);
    return { x: cx + right * scale, y: cy - fwd * scale, d: Math.hypot(dx, dz) };
  };
  // runway
  const f = AIRFIELDS[state.biome.id];
  const a = toMap(f.x - f.fx * f.length / 2, f.z - f.fz * f.length / 2);
  const b2 = toMap(f.x + f.fx * f.length / 2, f.z + f.fz * f.length / 2);
  ctx.strokeStyle = 'rgba(240,246,252,0.95)';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b2.x, b2.y); ctx.stroke();
  text(ctx, 'RWY', (a.x + b2.x) / 2 + 12, (a.y + b2.y) / 2, 9, 'rgba(220,238,251,0.9)', 800);
  // rings / pads / stars
  (state.rings || []).forEach((ring, i) => {
    const m = toMap(ring.x, ring.z);
    if (m.d > range) return;
    ctx.fillStyle = i < state.activeRing ? GREEN : i === state.activeRing ? AMBER : 'rgba(110,200,255,0.85)';
    ctx.beginPath(); ctx.arc(m.x, m.y, i === state.activeRing ? 5 : 3.4, 0, Math.PI * 2); ctx.fill();
    if (i === state.activeRing) {
      ctx.strokeStyle = AMBER; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(m.x, m.y, 8 + Math.sin(state.time * 5) * 2, 0, Math.PI * 2); ctx.stroke();
    }
  });
  for (const pad of state.pads || []) {
    const m = toMap(pad.x, pad.z);
    if (m.d > range) continue;
    ctx.fillStyle = pad.done ? GREEN : AMBER;
    ctx.fillRect(m.x - 4, m.y - 4, 8, 8);
  }
  for (const st of state.stars || []) {
    if (st.taken) continue;
    const m = toMap(st.x, st.z);
    if (m.d > range) continue;
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath(); ctx.arc(m.x, m.y, 3, 0, Math.PI * 2); ctx.fill();
  }
  if (state.objective && state.objective.kind === 'land') {
    const m = toMap(state.objective.x, state.objective.z);
    if (m.d <= range) {
      ctx.strokeStyle = GREEN; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(m.x, m.y, 10, 0, Math.PI * 2); ctx.stroke();
    }
  }
  ctx.restore();
  // own ship arrow
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 11);
  ctx.lineTo(cx + 7, cy + 8);
  ctx.lineTo(cx, cy + 4);
  ctx.lineTo(cx - 7, cy + 8);
  ctx.closePath(); ctx.fill();
  // north tick
  const nAng = -p.heading;
  text(ctx, 'N', cx + Math.sin(nAng) * (r - 13), cy - Math.cos(nAng) * (r - 13), 13, AMBER, 800);
  text(ctx, '3.4 km', cx, cy + r + 13, 10, 'rgba(190,225,250,0.8)', 700);
  // wind readout under the map
  if (state.wind && state.wind.speed > 1.5) {
    const from = headingDeg(Math.atan2(-state.wind.x, -state.wind.z));
    text(ctx, `WIND ${String(Math.round(from)).padStart(3, '0')}°/${Math.round(state.wind.speed * KNOTS)}kt`,
      cx, cy + r + 29, 11.5, state.biome.weather === 'storm' ? AMBER : '#dceefb', 800);
  }
}

function drawObjectiveBanner(ctx, W, state) {
  if (!state.objectiveText) return;
  const w = Math.min(560, W * 0.52);
  const x = W / 2 - w / 2, y = 88;
  panel(ctx, x, y, w, 44, 10);
  text(ctx, state.objectiveText, W / 2, y + 15, 15.5, '#ffffff', 800);
  if (state.progressText) {
    text(ctx, state.progressText, W / 2, y + 33, 12, CYAN, 700);
  }
}

function drawFlightPathMarker(ctx, W, H, state) {
  const p = state.plane;
  const x = W / 2, y = H / 2 - p.pitch * H * 0.16;
  ctx.strokeStyle = 'rgba(127,216,255,0.9)';
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 26, y); ctx.lineTo(x - 13, y);
  ctx.moveTo(x + 13, y); ctx.lineTo(x + 26, y);
  ctx.moveTo(x, y - 18); ctx.lineTo(x, y - 12);
  ctx.stroke();
  // pitch ladder ticks
  ctx.strokeStyle = 'rgba(127,216,255,0.4)';
  ctx.lineWidth = 1.4;
  for (const deg of [-20, -10, 10, 20]) {
    const ly = H / 2 - (p.pitch + deg * Math.PI / 180) * H * 0.16;
    if (Math.abs(ly - H / 2) > H * 0.24) continue;
    ctx.beginPath();
    ctx.moveTo(x - 52, ly); ctx.lineTo(x - 24, ly);
    ctx.moveTo(x + 24, ly); ctx.lineTo(x + 52, ly);
    ctx.stroke();
    text(ctx, String(Math.abs(deg)), x - 62, ly, 10, 'rgba(160,215,250,0.8)', 700);
    text(ctx, String(Math.abs(deg)), x + 62, ly, 10, 'rgba(160,215,250,0.8)', 700);
  }
}

function drawObjectiveMarker(ctx, W, H, state, renderer) {
  const o = state.objective;
  const p = state.plane;
  const dist = Math.hypot(o.x - p.x, o.y - p.y, o.z - p.z);
  const s = renderer.project(o.x, o.y, o.z);
  const distText = dist >= 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`;
  const onScreen = s && s.x > 70 && s.x < W - 70 && s.y > 150 && s.y < H - 190;
  if (onScreen) {
    const r = 17 + Math.sin(state.time * 5) * 2.5;
    ctx.strokeStyle = AMBER; ctx.lineWidth = 2.6;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(Math.PI / 4);
    ctx.strokeRect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44);
    ctx.restore();
    text(ctx, distText, s.x, s.y + r + 15, 14, '#ffffff', 800);
    if (o.label && o.kind !== 'ring') text(ctx, o.label, s.x, s.y - r - 14, 12.5, AMBER, 800);
  } else {
    // edge arrow toward the objective
    const bearing = Math.atan2(o.x - p.x, o.z - p.z);
    const rel = wrapAngle(bearing - p.heading);
    const elev = Math.atan2(o.y - p.y, Math.hypot(o.x - p.x, o.z - p.z));
    const ang = Math.atan2(-Math.sin(rel), Math.cos(elev)) + (Math.cos(rel) < 0 ? Math.PI : 0);
    const cx = W / 2, cy = H / 2;
    const rx = W * 0.36, ry = H * 0.32;
    const ex = cx + Math.sin(rel) * rx * (Math.cos(rel) < 0 ? 1 : 1);
    const ey = clamp(cy - Math.tan(elev) * H * 0.5, cy - ry, cy + ry);
    const px = Math.cos(rel) < 0 ? cx + Math.sign(Math.sin(rel) || 1) * rx : ex;
    ctx.save();
    ctx.translate(px, Math.cos(rel) < 0 ? cy + ry * 0.55 : ey);
    ctx.rotate(ang + Math.PI / 2);
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.moveTo(0, -17); ctx.lineTo(12, 11); ctx.lineTo(0, 4); ctx.lineTo(-12, 11);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    text(ctx, distText, px, (Math.cos(rel) < 0 ? cy + ry * 0.55 : ey) + 30, 14, '#ffffff', 800);
  }
}

// --- instrument cluster ------------------------------------------------------
function gaugeBase(ctx, cx, cy, r, label) {
  const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.2, cx, cy, r);
  g.addColorStop(0, '#1c2a3d');
  g.addColorStop(0.8, '#0d1624');
  g.addColorStop(1, '#070d17');
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = 'rgba(140,210,255,0.55)';
  ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(cx, cy, r - 4, 0, Math.PI * 2); ctx.stroke();
  text(ctx, label, cx, cy + r * 0.74, Math.max(8, r * 0.19), CYAN, 800);
}
function needle(ctx, cx, cy, r, ang, color = '#ffffff') {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, r * 0.055);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(ang) * r * 0.18, cy - Math.sin(ang) * r * 0.18);
  ctx.lineTo(cx + Math.cos(ang) * r * 0.78, cy + Math.sin(ang) * r * 0.78);
  ctx.stroke();
  ctx.fillStyle = '#dfeaf4';
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.11, 0, Math.PI * 2); ctx.fill();
}
function dialTicks(ctx, cx, cy, r, count, labelEvery, labelFn, color = 'rgba(210,235,252,0.9)') {
  const start = Math.PI * 0.75, sweep = Math.PI * 1.5;
  for (let i = 0; i <= count; i++) {
    const ang = start + (i / count) * sweep;
    const major = i % labelEvery === 0;
    ctx.strokeStyle = color;
    ctx.lineWidth = major ? 2.2 : 1.1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r * (major ? 0.8 : 0.86), cy + Math.sin(ang) * r * (major ? 0.8 : 0.86));
    ctx.lineTo(cx + Math.cos(ang) * r * 0.94, cy + Math.sin(ang) * r * 0.94);
    ctx.stroke();
    if (major && labelFn) {
      text(ctx, labelFn(i / count), cx + Math.cos(ang) * r * 0.64, cy + Math.sin(ang) * r * 0.64,
        Math.max(8, r * 0.2), '#dceefb', 700);
    }
  }
  return (frac) => start + clamp(frac, 0, 1) * sweep;
}

function drawGauges(ctx, W, H, state, knots, altFt, hdg) {
  const p = state.plane;
  const cockpit = state.camMode === 'cockpit';
  const r = cockpit ? Math.min(62, W * 0.052) : Math.min(47, W * 0.04);
  const gap = r * 2 + 12;
  const totalW = gap * 6 - 12;
  const x0 = W / 2 - totalW / 2 + r;
  const cy = H - r - (cockpit ? 26 : 16);
  // backing panel
  panel(ctx, W / 2 - totalW / 2 - 14, cy - r - 12, totalW + 28, r * 2 + 24, 14);

  // 1 airspeed
  let cx = x0;
  gaugeBase(ctx, cx, cy, r, 'KNOTS');
  const maxKt = Math.ceil(p.aircraft.maxSpeed * KNOTS * 1.25 / 50) * 50;
  let ang = dialTicks(ctx, cx, cy, r, 20, 4, (f) => String(Math.round(f * maxKt / 10)));
  // green arc
  ctx.strokeStyle = 'rgba(87,227,137,0.8)'; ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.9, ang(p.aircraft.stall * KNOTS / maxKt), ang(0.82));
  ctx.stroke();
  needle(ctx, cx, cy, r, ang(knots / maxKt));
  text(ctx, String(Math.round(knots)), cx, cy + r * 0.35, r * 0.34, '#ffffff', 800);

  // 2 attitude
  cx += gap;
  gaugeBase(ctx, cx, cy, r, 'ATTITUDE');
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.92, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-clamp(p.roll, -1.5, 1.5));
  const pitchOff = clamp(p.pitch, -0.9, 0.9) * r * 0.85;
  ctx.fillStyle = '#2e7fc4';
  ctx.fillRect(-r, -r + pitchOff, r * 2, r - pitchOff);
  ctx.fillStyle = '#7a5230';
  ctx.fillRect(-r, pitchOff, r * 2, r);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r, pitchOff); ctx.lineTo(r, pitchOff); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 1.3;
  for (const d of [-0.35, 0.35]) {
    ctx.beginPath();
    ctx.moveTo(-r * 0.34, pitchOff + d * r);
    ctx.lineTo(r * 0.34, pitchOff + d * r);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = AMBER; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.52, cy); ctx.lineTo(cx - r * 0.16, cy); ctx.lineTo(cx - r * 0.16, cy + r * 0.13);
  ctx.moveTo(cx + r * 0.52, cy); ctx.lineTo(cx + r * 0.16, cy); ctx.lineTo(cx + r * 0.16, cy + r * 0.13);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.fill();
  // bank pointer
  const bankAng = -Math.PI / 2 + clamp(p.roll, -1.2, 1.2) * 0.8;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(bankAng) * r * 0.95, cy + Math.sin(bankAng) * r * 0.95);
  ctx.lineTo(cx + Math.cos(bankAng + 0.14) * r * 0.8, cy + Math.sin(bankAng + 0.14) * r * 0.8);
  ctx.lineTo(cx + Math.cos(bankAng - 0.14) * r * 0.8, cy + Math.sin(bankAng - 0.14) * r * 0.8);
  ctx.closePath(); ctx.fill();

  // 3 altimeter
  cx += gap;
  gaugeBase(ctx, cx, cy, r, 'ALTIMETER');
  ang = dialTicks(ctx, cx, cy, r, 20, 2, (f) => String(Math.round(f * 10) % 10));
  needle(ctx, cx, cy, r, -Math.PI / 2 + ((altFt % 1000) / 1000) * Math.PI * 2);
  needle(ctx, cx, cy, r * 0.62, -Math.PI / 2 + ((altFt % 10000) / 10000) * Math.PI * 2, AMBER);
  text(ctx, Math.round(altFt).toLocaleString('en-US'), cx, cy + r * 0.35, r * 0.3, '#ffffff', 800);

  // 4 heading card
  cx += gap;
  gaugeBase(ctx, cx, cy, r, 'HEADING');
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-p.heading);
  const cards = ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'];
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2 - Math.PI / 2;
    ctx.strokeStyle = 'rgba(210,235,252,0.85)';
    ctx.lineWidth = i % 3 === 0 ? 2.2 : 1.1;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82);
    ctx.lineTo(Math.cos(a) * r * 0.94, Math.sin(a) * r * 0.94);
    ctx.stroke();
    if (i % 3 === 0) {
      text(ctx, cards[i / 3], Math.cos(a) * r * 0.63, Math.sin(a) * r * 0.63,
        r * 0.24, cards[i / 3] === 'N' ? AMBER : '#dceefb', 800);
    }
  }
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.97);
  ctx.lineTo(cx - 6, cy - r * 0.8);
  ctx.lineTo(cx + 6, cy - r * 0.8);
  ctx.closePath(); ctx.fill();
  // little plane symbol
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.3); ctx.lineTo(cx, cy + r * 0.3);
  ctx.moveTo(cx - r * 0.34, cy + r * 0.02); ctx.lineTo(cx + r * 0.34, cy + r * 0.02);
  ctx.moveTo(cx - r * 0.17, cy + r * 0.3); ctx.lineTo(cx + r * 0.17, cy + r * 0.3);
  ctx.stroke();
  text(ctx, `${String(Math.round(hdg) % 360).padStart(3, '0')}°`, cx, cy + r * 0.42, r * 0.28, '#ffffff', 800);

  // 5 vertical speed
  cx += gap;
  gaugeBase(ctx, cx, cy, r, 'VERT SPEED');
  const fpm = p.vspeed * FEET * 60;
  ang = dialTicks(ctx, cx, cy, r, 12, 3, (f) => String(Math.round((f - 0.5) * 40)));
  needle(ctx, cx, cy, r, ang(0.5 + clamp(fpm / 4000, -0.5, 0.5)),
    fpm < -900 ? RED : '#ffffff');
  text(ctx, `${fpm >= 0 ? '+' : ''}${Math.round(fpm / 50) * 50}`, cx, cy + r * 0.35, r * 0.3, '#ffffff', 800);

  // 6 power
  cx += gap;
  gaugeBase(ctx, cx, cy, r, p.aircraft.kind === 'prop' || p.aircraft.kind === 'twin' ? 'RPM %' : 'THRUST %');
  ang = dialTicks(ctx, cx, cy, r, 10, 2, (f) => String(Math.round(f * 10)));
  ctx.strokeStyle = 'rgba(255,90,90,0.85)'; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.9, ang(0.92), ang(1)); ctx.stroke();
  needle(ctx, cx, cy, r, ang(p.throttle), AMBER);
  text(ctx, `${Math.round(p.throttle * 100)}%`, cx, cy + r * 0.35, r * 0.32, '#ffffff', 800);

  // gear / flap lamps beside the cluster
  const lampX = W / 2 + totalW / 2 + 34;
  const lamp = (y, label, on, color) => {
    ctx.beginPath(); ctx.arc(lampX, y, 8, 0, Math.PI * 2);
    ctx.fillStyle = on ? color : 'rgba(40,54,72,0.9)';
    ctx.fill();
    ctx.strokeStyle = EDGE; ctx.lineWidth = 1.2; ctx.stroke();
    text(ctx, label, lampX + 16, y, 12, on ? '#ffffff' : 'rgba(190,225,250,0.6)', 800, 'left');
  };
  lamp(cy - r * 0.55, 'GEAR', p.gear, GREEN);
  lamp(cy, 'FLAPS', p.flaps, CYAN);
  lamp(cy + r * 0.55, 'BRAKE', state.brakeOn, AMBER);
}

function drawBars(ctx, H, state) {
  const p = state.plane;
  const x = 16, w = 196;
  let y = H - 118;
  panel(ctx, x, y, w, 102, 10);
  const bar = (label, frac, color, valueText) => {
    text(ctx, label, x + 14, y + 16, 11, CYAN, 800, 'left');
    text(ctx, valueText, x + w - 14, y + 16, 11.5, '#ffffff', 800, 'right');
    ctx.fillStyle = 'rgba(120,180,230,0.18)';
    ctx.beginPath(); ctx.roundRect(x + 14, y + 25, w - 28, 9, 4); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(x + 14, y + 25, (w - 28) * clamp(frac, 0, 1), 9, 4); ctx.fill();
    y += 33;
  };
  bar('THROTTLE', p.throttle, AMBER, `${Math.round(p.throttle * 100)}%`);
  bar('FUEL', p.fuel / 100, p.fuel < 18 ? RED : '#57c3dd', `${Math.round(p.fuel)}%`);
  const hullFrac = p.hull / p.maxHull;
  bar('HULL', hullFrac, hullFrac < 0.35 ? RED : hullFrac < 0.65 ? AMBER : GREEN,
    `${Math.round(hullFrac * 100)}%`);
}

function drawWarnings(ctx, W, H, state, agl) {
  const p = state.plane;
  const warnings = [];
  if (p.stalled) warnings.push(['STALL', RED]);
  if (p.engineOut) warnings.push(['ENGINE OUT — GLIDE', RED]);
  else if (p.fuel < 15) warnings.push(['FUEL LOW', AMBER]);
  if (agl < 130 && p.vspeed < -7 && !p.onGround) warnings.push(['SINK RATE', RED]);
  else if (agl < 55 && !p.gear && !p.onGround && state.objective?.kind === 'land') {
    warnings.push(['GEAR UP', AMBER]);
  }
  if (p.speed > p.aircraft.maxSpeed * 1.14) warnings.push(['OVERSPEED', AMBER]);
  if (p.hull / p.maxHull < 0.3) warnings.push(['HULL CRITICAL', RED]);
  warnings.slice(0, 2).forEach(([label, color], i) => {
    if (Math.sin(state.time * 7) < -0.25 && color === RED) return; // flash
    const w = 250, x = W / 2 - w / 2, y = H * 0.3 + i * 46;
    ctx.fillStyle = color === RED ? 'rgba(120,16,16,0.78)' : 'rgba(110,70,8,0.78)';
    ctx.beginPath(); ctx.roundRect(x, y, w, 38, 8); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, `⚠ ${label}`, W / 2, y + 20, 18, '#ffffff', 800);
  });
  // G meter
  text(ctx, `${p.gforce.toFixed(1)} G`, W - 118, H - 132, 14,
    Math.abs(p.gforce) > 3.4 ? AMBER : 'rgba(220,238,251,0.9)', 800);
}

function drawMessages(ctx, W, H, state) {
  if (state.message && state.message.t > 0) {
    const a = clamp(state.message.t / 0.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    const scale = 1 + Math.max(0, state.message.t - 2.2) * 0.12;
    ctx.translate(W / 2, H * 0.21);
    ctx.scale(scale, scale);
    text(ctx, state.message.text, 0, 0, 34, '#ffffff', 800);
    if (state.message.sub) text(ctx, state.message.sub, 0, 34, 16, AMBER, 700);
    ctx.restore();
  }
  (state.toasts || []).forEach((toast, i) => {
    const y = H - 250 - i * 44;
    panel(ctx, 16, y, 300, 38, 9);
    text(ctx, '★', 38, y + 20, 18, AMBER, 800);
    text(ctx, toast, 58, y + 20, 14.5, '#ffffff', 700, 'left');
  });
  if (state.paused) {
    ctx.fillStyle = 'rgba(4,10,20,0.55)';
    ctx.fillRect(0, 0, W, H);
    text(ctx, 'PAUSED', W / 2, H / 2 - 30, 46, '#ffffff', 800);
    text(ctx, 'P or Esc to resume · H for help · Q to quit to menu', W / 2, H / 2 + 18, 16, CYAN, 700);
  }
}

function drawHint(ctx, W, H, state) {
  if (state.time > 14 && !state.showHint) return;
  const hint = state.hintText
    || 'Arrows / WASD fly · Shift/Ctrl throttle · G gear · F flaps · Space action · C camera · P pause';
  const w = ctx.measureText(hint).width;
  ctx.font = '600 13px system-ui, sans-serif';
  const tw = ctx.measureText(hint).width + 36;
  panel(ctx, W / 2 - tw / 2, H - 158, tw, 30, 8);
  text(ctx, hint, W / 2, H - 142, 13, 'rgba(226,242,252,0.95)', 600);
  void w;
}
