// Skyward Atlas — canvas renderer. A small perspective projector draws a
// heading-aligned terrain mesh, runways, rings, buildings, weather and the
// aircraft (chase or cockpit) with plain 2D canvas paths. No assets.

import {
  AIRFIELDS, BALLOONS, BOATS, RESCUE_PAD, WATER_Y, buildingsNear, clamp,
  groundHeight, lerp, runwayFrame, terrainHeight, treesNear, wrapAngle,
} from './world.js';

const rgbCache = new Map();
function rgb(hex) {
  if (!rgbCache.has(hex)) {
    const n = parseInt(hex.slice(1), 16);
    rgbCache.set(hex, [(n >> 16) & 255, (n >> 8) & 255, n & 255]);
  }
  return rgbCache.get(hex);
}
function css(c, a = 1) {
  return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
}
function mixc(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
function shade(c, f) {
  return [clamp(c[0] * f, 0, 255), clamp(c[1] * f, 0, 255), clamp(c[2] * f, 0, 255)];
}
function hash01(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = 1280; this.H = 800;
    this.cam = { x: 0, y: 0, z: 0 };
    this.right = [1, 0, 0]; this.up = [0, 1, 0]; this.look = [0, 0, 1];
    this.focal = 800;
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    this.W = window.innerWidth; this.H = window.innerHeight;
    this.canvas.width = Math.round(this.W * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.focal = this.H * 1.02;
  }

  // Set up the chase/cockpit camera for this frame. state.plane is the
  // flight state; state.camMode 'chase' | 'cockpit'; state.shake 0..1.
  begin(state) {
    const p = state.plane;
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    const lookPitch = p.pitch * 0.52 - 0.055;
    const cp = Math.cos(lookPitch), sp = Math.sin(lookPitch);
    this.look = [fx * cp, sp, fz * cp];
    // right vector, then roll the camera a little less than the plane so
    // the horizon tilts but never fully inverts
    let right = [fz, 0, -fx];
    let up = [
      this.look[1] * right[2] - this.look[2] * right[1],
      this.look[2] * right[0] - this.look[0] * right[2],
      this.look[0] * right[1] - this.look[1] * right[0],
    ];
    const camRoll = clamp(p.roll, -1.35, 1.35) * 0.58;
    const cr = Math.cos(camRoll), sr = Math.sin(camRoll);
    const r2 = right.map((v, i) => v * cr + up[i] * sr);
    const u2 = up.map((v, i) => v * cr - right[i] * sr);
    right = r2; up = u2;
    this.right = right; this.up = up;
    const back = state.camMode === 'cockpit' ? -2 : 27;
    const lift = state.camMode === 'cockpit' ? 2.2 : 7.5;
    const shake = (p.shake || 0) * 0.35 + (state.shake || 0);
    const t = state.time * 47;
    this.cam = {
      x: p.x - fx * back + Math.sin(t * 1.7) * shake,
      y: p.y + lift + Math.sin(t * 2.3) * shake * 0.7,
      z: p.z - fz * back + Math.cos(t * 1.3) * shake,
    };
    this.state = state;
  }

  // World -> screen. Returns null behind the camera.
  project(x, y, z) {
    const dx = x - this.cam.x, dy = y - this.cam.y, dz = z - this.cam.z;
    const cz = dx * this.look[0] + dy * this.look[1] + dz * this.look[2];
    if (cz < 1.5) return null;
    const cx = dx * this.right[0] + dy * this.right[1] + dz * this.right[2];
    const cy = dx * this.up[0] + dy * this.up[1] + dz * this.up[2];
    return {
      x: this.W / 2 + (cx / cz) * this.focal,
      y: this.H / 2 - (cy / cz) * this.focal,
      z: cz,
      scale: this.focal / cz,
    };
  }

  fogMix(color, dist) {
    const b = this.state.biome;
    const t = clamp((dist - b.fogNear) / (b.fogFar - b.fogNear), 0, 1);
    return mixc(color, rgb(b.fog), t * 0.92);
  }

  poly(points, fill) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  drawWorld(state) {
    this.drawSky(state);
    this.drawTerrain(state);
    this.drawRunway(state);
    if (state.biome.id === 'alpine') this.drawPad(state, RESCUE_PAD, '#ffb43a', 'RESCUE');
    this.drawObjects(state);
    this.drawParticles(state);
    if (state.camMode === 'chase') this.drawAircraft(state);
    else this.drawCockpitFrame(state);
    if (state.biome.weather === 'storm') this.drawRain(state);
    if (state.flash > 0.02) {
      this.ctx.fillStyle = `rgba(220,232,255,${state.flash * 0.55})`;
      this.ctx.fillRect(0, 0, this.W, this.H);
    }
    // vignette
    const g = this.ctx.createRadialGradient(
      this.W / 2, this.H / 2, this.H * 0.52, this.W / 2, this.H / 2, this.H * 1.05);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(2,6,14,0.34)');
    this.ctx.fillStyle = g;
    this.ctx.fillRect(0, 0, this.W, this.H);
  }

  // --- sky -----------------------------------------------------------------
  drawSky(state) {
    const { ctx, W, H } = this;
    const b = state.biome;
    const p = state.plane;
    const horizonY = H / 2 + Math.tan(p.pitch * 0.52 - 0.055) * this.focal
      + clamp(p.roll, -1.35, 1.35) * H * 0.06;
    const grad = ctx.createLinearGradient(0, 0, 0, Math.max(horizonY, H * 0.4));
    grad.addColorStop(0, b.sky[0]);
    grad.addColorStop(0.62, b.sky[1]);
    grad.addColorStop(1, b.sky[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    if (b.time === 'night' || b.time === 'aurora') {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (let i = 0; i < 190; i++) {
        const a = hash01(i * 3 + 1) * Math.PI * 2;
        const el = 0.06 + hash01(i * 7 + 2) * 1.25;
        const rel = wrapAngle(a - p.heading);
        if (Math.abs(rel) > 1.25) continue;
        const x = W / 2 + Math.tan(rel) * this.focal;
        const y = horizonY - Math.tan(el) * this.focal * 0.72;
        if (y < -4 || y > horizonY) continue;
        const tw = 0.45 + 0.55 * Math.abs(Math.sin(state.time * 1.6 + i));
        ctx.globalAlpha = tw * (b.time === 'aurora' ? 0.75 : 1);
        ctx.fillRect(x, y, hash01(i) > 0.9 ? 2.2 : 1.3, hash01(i) > 0.9 ? 2.2 : 1.3);
      }
      ctx.globalAlpha = 1;
    }

    if (b.time === 'aurora') this.drawAurora(state, horizonY);

    // sun / moon as a far point in the sun direction
    const sun = b.sun;
    const sx = this.cam.x + Math.sin(sun.az) * Math.cos(sun.el) * 9000;
    const sy = this.cam.y + Math.sin(sun.el) * 9000;
    const sz = this.cam.z + Math.cos(sun.az) * Math.cos(sun.el) * 9000;
    const sp = this.project(sx, sy, sz);
    if (sp && sp.x > -300 && sp.x < W + 300 && sp.y > -300 && sp.y < H) {
      const isMoon = b.time === 'night' || b.time === 'aurora';
      const r = isMoon ? 26 : 44;
      const glow = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, r * 5.2);
      glow.addColorStop(0, sun.color + 'cc');
      glow.addColorStop(0.25, sun.color + '44');
      glow.addColorStop(1, sun.color + '00');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(sp.x, sp.y, r * 5.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = isMoon ? '#eef3fb' : '#fff8dc';
      ctx.beginPath(); ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2); ctx.fill();
      if (isMoon) {
        ctx.fillStyle = 'rgba(170,185,210,0.5)';
        ctx.beginPath(); ctx.arc(sp.x - 8, sp.y - 5, 5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(sp.x + 9, sp.y + 8, 4, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(sp.x + 4, sp.y - 11, 3, 0, Math.PI * 2); ctx.fill();
      }
    }

    // distant ridge silhouettes with heading parallax
    for (let layer = 0; layer < 2; layer++) {
      const base = horizonY - layer * H * 0.012;
      const amp = H * (layer === 0 ? 0.055 : 0.032);
      const col = mixc(rgb(b.fog), rgb(b.sky[0]), layer === 0 ? 0.42 : 0.24);
      ctx.fillStyle = css(col, layer === 0 ? 0.55 : 0.75);
      ctx.beginPath();
      ctx.moveTo(-4, base + 4);
      for (let x = -4; x <= W + 8; x += 14) {
        const ang = p.heading + Math.atan((x - W / 2) / this.focal);
        const n = Math.sin(ang * 7 + layer * 13.7) * 0.5
          + Math.sin(ang * 17 + layer * 5.1) * 0.32
          + Math.sin(ang * 41 + layer * 2.3) * 0.18;
        const peak = b.id === 'city' ? Math.abs(n) * 0.35 : Math.max(0, n + 0.25);
        ctx.lineTo(x, base - peak * amp);
      }
      ctx.lineTo(W + 4, base + 4);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawAurora(state, horizonY) {
    const { ctx, W } = this;
    for (let band = 0; band < 3; band++) {
      const yBase = horizonY - this.H * (0.34 - band * 0.075);
      ctx.beginPath();
      for (let x = -20; x <= W + 20; x += 16) {
        const u = x / W;
        const y = yBase + Math.sin(u * 5.2 + state.time * 0.14 + band * 1.7) * 34
          + Math.sin(u * 11 + state.time * 0.07) * 13;
        if (x === -20) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      for (let x = W + 20; x >= -20; x -= 16) {
        const u = x / W;
        const y = yBase + 74 + band * 26
          + Math.sin(u * 5.2 + state.time * 0.14 + band * 1.7) * 40;
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      const g = ctx.createLinearGradient(0, yBase - 40, 0, yBase + 130);
      const cols = [['rgba(64,255,170,', 'rgba(64,255,170,0)'],
        ['rgba(64,220,255,', 'rgba(64,220,255,0)'],
        ['rgba(170,110,255,', 'rgba(170,110,255,0)']][band];
      g.addColorStop(0, cols[0] + '0)');
      g.addColorStop(0.35, cols[0] + (0.30 - band * 0.07) + ')');
      g.addColorStop(1, cols[1]);
      ctx.fillStyle = g;
      ctx.fill();
    }
  }

  // --- terrain ---------------------------------------------------------------
  groundColor(state, h, slope, wx, wz) {
    const b = state.biome;
    const wy = WATER_Y[b.id];
    if (h <= wy + 0.4) {
      const sparkle = hash01(Math.floor(wx / 55) * 31 + Math.floor(wz / 55) * 57
        + Math.floor(state.time * 1.4));
      const swell = hash01(Math.floor(wx / 340) * 7 + Math.floor(wz / 340) * 13);
      const c = mixc(rgb(b.water), rgb(b.waterHi),
        sparkle > 0.88 ? 0.5 : 0.08 + swell * 0.16);
      return c;
    }
    const bands = b.ground.map(rgb);
    let t;
    if (b.id === 'alpine') t = clamp((h - 60) / 560, 0, 1);
    else if (b.id === 'canyon') t = clamp((h - 18) / 300, 0, 1);
    else if (b.id === 'fjord') t = clamp((h - 4) / 620, 0, 1);
    else if (b.id === 'storm') t = clamp((h - 2) / 240, 0, 1);
    else if (b.id === 'city') t = clamp(h / 22, 0, 1);
    else t = clamp((h - 2) / 240, 0, 1);
    const scaled = t * (bands.length - 1);
    const i = Math.min(bands.length - 2, Math.floor(scaled));
    let c = mixc(bands[i], bands[i + 1], scaled - i);
    if (h < wy + 5 && b.id !== 'city') c = mixc(rgb(b.beach), c, clamp((h - wy) / 5, 0, 1));
    // rock on steep slopes
    const rockiness = clamp(Math.abs(slope) * 2.6 - 0.55, 0, 0.75);
    if (rockiness > 0 && b.id !== 'city') {
      const rock = b.id === 'canyon' ? rgb('#7c3f26') : rgb('#6d6f72');
      c = mixc(c, rock, rockiness);
    }
    const grain = 0.975 + hash01(Math.floor(wx / 230) * 13 + Math.floor(wz / 230) * 29) * 0.05;
    return shade(c, grain * (0.9 + b.ambient * 0.14));
  }

  drawTerrain(state) {
    const p = state.plane;
    const b = state.biome;
    const wy = WATER_Y[b.id];
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    const rx = fz, rz = -fx;
    const rows = [-30, 30, 95, 185, 310, 470, 680, 950, 1300, 1750, 2350, 3100, 4100, 5400, 7100, 9300, 11800];
    const cols = 45;
    const grid = [];
    for (let r = 0; r < rows.length; r++) {
      const dist = rows[r];
      const halfW = Math.abs(dist) * 1.12 + 360;
      const rowPts = [];
      for (let c = 0; c < cols; c++) {
        const lat = ((c / (cols - 1)) * 2 - 1) * halfW;
        const wx = p.x + fx * dist + rx * lat;
        const wz = p.z + fz * dist + rz * lat;
        const h = terrainHeight(b.id, wx, wz);
        const y = Math.max(h, wy);
        rowPts.push({ wx, wz, h, proj: this.project(wx, y, wz), dist: Math.hypot(dist, lat) });
      }
      grid.push(rowPts);
    }
    // painter: far rows first
    for (let r = rows.length - 2; r >= 0; r--) {
      for (let c = 0; c < cols - 1; c++) {
        const a = grid[r][c], bb = grid[r][c + 1], cc = grid[r + 1][c + 1], d = grid[r + 1][c];
        if (!a.proj || !bb.proj || !cc.proj || !d.proj) continue;
        if (a.proj.x < -this.W && bb.proj.x < -this.W) continue;
        if (a.proj.x > this.W * 2 && bb.proj.x > this.W * 2) continue;
        const hAvg = (a.h + bb.h + cc.h + d.h) / 4;
        const slope = ((d.h + cc.h) / 2 - (a.h + bb.h) / 2) / Math.max(40, rows[r + 1] - rows[r]);
        let col = this.groundColor(state, hAvg, slope, (a.wx + cc.wx) / 2, (a.wz + cc.wz) / 2);
        const sideShade = clamp(1 + ((bb.h + cc.h) / 2 - (a.h + d.h) / 2) * 0.0035, 0.78, 1.22);
        col = shade(col, sideShade);
        col = this.fogMix(col, (a.dist + cc.dist) / 2);
        this.poly([a.proj, bb.proj, cc.proj, d.proj], css(col));
      }
    }
    // aircraft ground shadow
    const gy = groundHeight(b.id, p.x, p.z);
    const agl = p.y - gy;
    if (agl < 420 && state.camMode === 'chase') {
      const s = this.project(p.x + agl * 0.18, gy + 1.2, p.z + agl * 0.1);
      if (s) {
        const r = Math.max(4, p.aircraft.wingspan * 0.62 * s.scale);
        this.ctx.fillStyle = `rgba(4,10,16,${clamp(0.4 - agl / 1100, 0.05, 0.38)})`;
        this.ctx.beginPath();
        this.ctx.ellipse(s.x, s.y, r, r * 0.3, 0, 0, Math.PI * 2);
        this.ctx.fill();
      }
    }
  }

  // --- runway ----------------------------------------------------------------
  drawRunway(state) {
    const b = state.biome;
    const f = AIRFIELDS[b.id];
    const p = state.plane;
    const distC = Math.hypot(p.x - f.x, p.z - f.z);
    if (distC > 9500) return;
    const corner = (along, lat, lift = 0.6) => this.project(
      f.x + f.fx * along + f.rx * lat, f.elev + lift, f.z + f.fz * along + f.rz * lat);
    const L = f.length / 2, Wd = f.width / 2;
    // apron / shoulder
    let pts = [corner(-L - 70, -Wd - 26), corner(-L - 70, Wd + 26), corner(L + 70, Wd + 26), corner(L + 70, -Wd - 26)];
    if (pts.every(Boolean)) this.poly(pts, css(this.fogMix(rgb('#4a5058'), distC)));
    pts = [corner(-L, -Wd), corner(-L, Wd), corner(L, Wd), corner(L, -Wd)];
    if (!pts.every(Boolean)) return;
    this.poly(pts, css(this.fogMix(rgb('#2e333b'), distC)));
    // threshold piano keys at both ends
    for (const endSign of [-1, 1]) {
      for (let i = -3; i <= 3; i++) {
        if (i === 0) continue;
        const lat = i * (Wd / 4.2);
        const a0 = endSign * (L - 6), a1 = endSign * (L - 52);
        const q = [corner(a0, lat - 2.1, 0.8), corner(a0, lat + 2.1, 0.8),
          corner(a1, lat + 2.1, 0.8), corner(a1, lat - 2.1, 0.8)];
        if (q.every(Boolean)) this.poly(q, 'rgba(240,244,248,0.92)');
      }
    }
    // centreline dashes + touchdown markers
    for (let along = -L + 80; along < L - 60; along += 76) {
      const q = [corner(along, -1.1, 0.8), corner(along, 1.1, 0.8),
        corner(along + 38, 1.1, 0.8), corner(along + 38, -1.1, 0.8)];
      if (q.every(Boolean)) this.poly(q, 'rgba(240,244,248,0.85)');
    }
    for (const endSign of [-1, 1]) {
      for (const latSign of [-1, 1]) {
        const a0 = endSign * (L - 150), a1 = endSign * (L - 196);
        const lat = latSign * Wd * 0.45;
        const q = [corner(a0, lat - 2.4, 0.8), corner(a0, lat + 2.4, 0.8),
          corner(a1, lat + 2.4, 0.8), corner(a1, lat - 2.4, 0.8)];
        if (q.every(Boolean)) this.poly(q, 'rgba(240,244,248,0.9)');
      }
    }
    // edge lines
    for (const latSign of [-1, 1]) {
      const a = corner(-L, latSign * (Wd - 1.4), 0.8);
      const c = corner(L, latSign * (Wd - 1.4), 0.8);
      if (a && c) {
        this.ctx.strokeStyle = 'rgba(240,244,248,0.75)';
        this.ctx.lineWidth = Math.max(1, 2.4 * a.scale);
        this.ctx.beginPath(); this.ctx.moveTo(a.x, a.y); this.ctx.lineTo(c.x, c.y); this.ctx.stroke();
      }
    }
    // edge + approach lights (glow at night / storm)
    const nightish = b.time === 'night' || b.time === 'aurora' || b.time === 'storm' || b.time === 'golden';
    const lightR = nightish ? 3.4 : 2.0;
    for (let along = -L; along <= L; along += 92) {
      for (const latSign of [-1, 1]) {
        const s = corner(along, latSign * (Wd + 3), 1.6);
        if (!s) continue;
        const r = clamp(lightR * s.scale * 2.2, 1, 5.5);
        this.ctx.fillStyle = nightish ? 'rgba(255,196,92,0.95)' : 'rgba(255,220,150,0.8)';
        this.ctx.beginPath(); this.ctx.arc(s.x, s.y, r, 0, Math.PI * 2); this.ctx.fill();
      }
    }
    // approach light bars beyond both thresholds, sequenced flashers
    for (const endSign of [-1, 1]) {
      for (let i = 1; i <= 6; i++) {
        const along = endSign * (L + i * 62);
        const s = corner(along, 0, 2 + i * 0.7);
        if (!s) continue;
        const seq = (Math.floor(state.time * 2.2) + i) % 6 === 0;
        const r = clamp((seq ? 5 : 2.6) * s.scale * 2.2, 1, 7);
        this.ctx.fillStyle = seq ? 'rgba(255,255,240,1)' : 'rgba(255,240,200,0.75)';
        this.ctx.beginPath(); this.ctx.arc(s.x, s.y, r, 0, Math.PI * 2); this.ctx.fill();
      }
    }
    // small terminal + tower beside the strip
    const tx = f.x + f.rx * (Wd + 95), tz = f.z + f.rz * (Wd + 95);
    if (Math.hypot(p.x - tx, p.z - tz) < 5200) {
      this.drawBox(state, tx, f.elev, tz, 70, 16, 34, f.heading, '#8b93a0', '#5d6672');
      const wx2 = f.x + f.rx * (Wd + 130) + f.fx * 90;
      const wz2 = f.z + f.rz * (Wd + 130) + f.fz * 90;
      this.drawBox(state, wx2, f.elev, wz2, 13, 34, 13, f.heading, '#aab3bf', '#6b7480');
      const cab = this.project(wx2, f.elev + 37, wz2);
      if (cab) {
        const r = clamp(7 * cab.scale, 1.5, 16);
        this.ctx.fillStyle = nightish ? '#ffd98a' : '#33475e';
        this.ctx.fillRect(cab.x - r, cab.y - r * 0.55, r * 2, r * 1.1);
      }
    }
  }

  // Axis-aligned-ish box (yaw only) with three shaded faces.
  drawBox(state, x, baseY, z, w, h, d, yaw, colTop, colSide, windows = false) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = fz, rz = -fx;
    const corner = (lx, ly, lz) => this.project(
      x + rx * lx + fx * lz, baseY + ly, z + rz * lx + fz * lz);
    const c = [
      corner(-w / 2, 0, -d / 2), corner(w / 2, 0, -d / 2),
      corner(w / 2, 0, d / 2), corner(-w / 2, 0, d / 2),
      corner(-w / 2, h, -d / 2), corner(w / 2, h, -d / 2),
      corner(w / 2, h, d / 2), corner(-w / 2, h, d / 2),
    ];
    if (c.some((q) => !q)) return;
    const dist = Math.hypot(x - state.plane.x, z - state.plane.z);
    const faces = [
      { pts: [c[0], c[1], c[5], c[4]], col: colSide, shadeF: 0.82 },
      { pts: [c[1], c[2], c[6], c[5]], col: colSide, shadeF: 1.0 },
      { pts: [c[2], c[3], c[7], c[6]], col: colSide, shadeF: 0.7 },
      { pts: [c[3], c[0], c[4], c[7]], col: colSide, shadeF: 0.92 },
      { pts: [c[4], c[5], c[6], c[7]], col: colTop, shadeF: 1.08 },
    ];
    // only faces turned toward the camera (screen-space winding test)
    for (const face of faces) {
      const [a, b2, c2] = face.pts;
      const cross = (b2.x - a.x) * (c2.y - a.y) - (b2.y - a.y) * (c2.x - a.x);
      if (cross <= 0) continue;
      const col = this.fogMix(shade(rgb(face.col), face.shadeF), dist);
      this.poly(face.pts, css(col));
      if (windows && face.col === colSide && dist < 1500) {
        this.drawWindows(state, face.pts, x, z, h);
      }
    }
  }

  drawWindows(state, pts, bx, bz, h) {
    const ctx = this.ctx;
    const cols = 6, rows = clamp(Math.round(h / 13), 2, 14);
    const [bl, br, tr, tl] = pts;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        if (hash01(bx * 0.37 + bz * 0.91 + i * 17 + j * 31) < 0.42) continue;
        const u = (i + 0.5) / cols, v = (j + 0.5) / rows;
        const x = lerp(lerp(bl.x, br.x, u), lerp(tl.x, tr.x, u), v);
        const y = lerp(lerp(bl.y, br.y, u), lerp(tl.y, tr.y, u), v);
        const s = clamp(2.6 * (this.focal / Math.max(60, Math.hypot(bx - state.plane.x, bz - state.plane.z))), 0.7, 4.2);
        ctx.fillStyle = hash01(i * 7 + j * 13 + bx) > 0.82
          ? 'rgba(150,220,255,0.95)' : 'rgba(255,205,120,0.95)';
        ctx.fillRect(x - s / 2, y - s / 2, s, s * 1.25);
      }
    }
  }

  drawPad(state, pad, color, label) {
    const pts = [];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const s = this.project(pad.x + Math.cos(a) * pad.radius, pad.y, pad.z + Math.sin(a) * pad.radius);
      if (!s) return;
      pts.push(s);
    }
    this.poly(pts, 'rgba(38,44,52,0.94)');
    const ctx = this.ctx;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    pts.forEach((s, i) => (i === 0 ? ctx.moveTo(s.x, s.y) : ctx.lineTo(s.x, s.y)));
    ctx.closePath(); ctx.stroke();
    const c = this.project(pad.x, pad.y + 1, pad.z);
    if (c) {
      const r = pad.radius * c.scale;
      ctx.fillStyle = color;
      ctx.font = `800 ${clamp(r * 0.9, 9, 44)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('H', c.x, c.y);
      if (label && r > 26) {
        ctx.font = `700 ${clamp(r * 0.32, 8, 15)}px system-ui, sans-serif`;
        ctx.fillText(label, c.x, c.y + r * 0.62);
      }
    }
    // beacon pillar so pads read from far away
    const top = this.project(pad.x, pad.y + 210, pad.z);
    if (c && top) {
      const pulse = 0.16 + 0.1 * Math.sin(state.time * 3.2);
      const grad = ctx.createLinearGradient(0, top.y, 0, c.y);
      grad.addColorStop(0, 'rgba(255,180,58,0)');
      grad.addColorStop(1, `rgba(255,180,58,${pulse + 0.14})`);
      ctx.fillStyle = grad;
      const wdt = clamp(pad.radius * c.scale * 0.5, 2, 30);
      ctx.fillRect(c.x - wdt / 2, top.y, wdt, c.y - top.y);
    }
  }

  // --- world objects ---------------------------------------------------------
  drawObjects(state) {
    const p = state.plane;
    const b = state.biome;
    const drawables = [];

    if (b.id === 'city') {
      for (const bd of buildingsNear(p.x, p.z, 2600)) {
        const dist = Math.hypot(bd.x - p.x, bd.z - p.z);
        drawables.push({ dist, fn: () => {
          const top = bd.hue > 0.5 ? '#232d3f' : '#1c2534';
          const side = bd.hue > 0.66 ? '#2c3850' : bd.hue > 0.33 ? '#263146' : '#202a3d';
          this.drawBox(state, bd.x, 6, bd.z, bd.w, bd.h, bd.d, 0, top, side, true);
          // rooftop beacon
          if (bd.h > 120) {
            const s = this.project(bd.x, bd.h + 9, bd.z);
            if (s && Math.sin(state.time * 2.4 + bd.x) > 0.2) {
              this.ctx.fillStyle = 'rgba(255,80,80,0.95)';
              this.ctx.beginPath(); this.ctx.arc(s.x, s.y, clamp(3 * s.scale, 1, 4), 0, Math.PI * 2); this.ctx.fill();
            }
          }
        } });
      }
      // street light grid
      drawables.push({ dist: 400, fn: () => this.drawStreetLights(state) });
    } else {
      const trees = treesNear(b.id, p.x, p.z, 1150);
      for (const tr of trees) {
        const dist = Math.hypot(tr.x - p.x, tr.z - p.z);
        drawables.push({ dist, fn: () => this.drawTree(state, tr) });
      }
    }

    for (const bl of BALLOONS) {
      if (bl.biome !== b.id) continue;
      const dist = Math.hypot(bl.x - p.x, bl.z - p.z);
      if (dist < 6000) drawables.push({ dist, fn: () => this.drawBalloon(state, bl) });
    }
    for (const bt of BOATS) {
      if (bt.biome !== b.id) continue;
      const dist = Math.hypot(bt.x - p.x, bt.z - p.z);
      if (dist < 6000) drawables.push({ dist, fn: () => this.drawBoat(state, bt) });
    }
    for (const pad of state.pads || []) {
      const dist = Math.hypot(pad.x - p.x, pad.z - p.z);
      drawables.push({ dist, fn: () => this.drawPad(state, pad, pad.done ? '#57e389' : '#ffb43a', pad.done ? 'DONE' : 'DROP') });
    }
    for (const st of state.stars || []) {
      if (st.taken) continue;
      const dist = Math.hypot(st.x - p.x, st.z - p.z);
      if (dist < 5200) drawables.push({ dist, fn: () => this.drawStar(state, st) });
    }
    (state.rings || []).forEach((ring, i) => {
      const dist = Math.hypot(ring.x - p.x, ring.z - p.z);
      if (dist < 9000) {
        drawables.push({ dist: dist - 1, fn: () => this.drawRing(state, ring, i) });
      }
    });
    for (const crate of state.crates || []) {
      const dist = Math.hypot(crate.x - p.x, crate.z - p.z);
      drawables.push({ dist, fn: () => this.drawCrate(state, crate) });
    }
    // clouds last among world objects but sorted by distance too
    for (const cloud of this.clouds(state)) {
      drawables.push({ dist: cloud.dist, fn: () => this.drawCloud(state, cloud) });
    }

    drawables.sort((a, b2) => b2.dist - a.dist);
    for (const d of drawables) d.fn();
  }

  drawStreetLights(state) {
    const p = state.plane;
    const spacing = 118;
    const gx0 = Math.floor((p.x - 1900) / spacing), gx1 = Math.floor((p.x + 1900) / spacing);
    const gz0 = Math.floor((p.z - 1900) / spacing), gz1 = Math.floor((p.z + 1900) / spacing);
    this.ctx.fillStyle = 'rgba(255,196,110,0.85)';
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        if (((gx % 5) + 5) % 5 !== 0 && ((gz % 5) + 5) % 5 !== 0) continue;
        const x = gx * spacing, z = gz * spacing;
        if (terrainHeight('city', x, z) < 2) continue;
        const s = this.project(x, 10, z);
        if (!s) continue;
        const r = clamp(2.2 * s.scale, 0.6, 3.4);
        this.ctx.beginPath(); this.ctx.arc(s.x, s.y, r, 0, Math.PI * 2); this.ctx.fill();
      }
    }
  }

  drawTree(state, tr) {
    const b = state.biome;
    const base = this.project(tr.x, tr.y, tr.z);
    const top = this.project(tr.x, tr.y + 17 * tr.s, tr.z);
    if (!base || !top) return;
    const hgt = base.y - top.y;
    if (hgt < 2) return;
    const wdt = hgt * 0.34;
    const dark = b.id === 'fjord' ? '#16303e' : b.id === 'storm' ? '#1d3628' : '#24512f';
    const light = b.id === 'fjord' ? '#2a5568' : '#356b3c';
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(70,50,32,0.9)';
    ctx.fillRect(base.x - wdt * 0.07, base.y - hgt * 0.16, wdt * 0.14, hgt * 0.16);
    for (let layer = 0; layer < 3; layer++) {
      const yBase = base.y - hgt * (0.12 + layer * 0.27);
      const yTop = base.y - hgt * (0.52 + layer * 0.24);
      const w = wdt * (1 - layer * 0.24);
      ctx.fillStyle = layer % 2 ? light : dark;
      ctx.beginPath();
      ctx.moveTo(base.x - w / 2, yBase);
      ctx.lineTo(base.x + w / 2, yBase);
      ctx.lineTo(base.x, yTop);
      ctx.closePath(); ctx.fill();
    }
    if (b.id === 'alpine' || b.id === 'fjord') {
      ctx.fillStyle = 'rgba(240,248,252,0.85)';
      ctx.beginPath();
      ctx.moveTo(base.x - wdt * 0.16, base.y - hgt * 0.86);
      ctx.lineTo(base.x + wdt * 0.16, base.y - hgt * 0.86);
      ctx.lineTo(base.x, top.y);
      ctx.closePath(); ctx.fill();
    }
  }

  drawBalloon(state, bl) {
    const bob = Math.sin(state.time * 0.35 + bl.x) * 9;
    const c = this.project(bl.x, bl.y + bob, bl.z);
    if (!c) return;
    const r = clamp(15 * c.scale, 2, 90);
    const ctx = this.ctx;
    for (let i = -2; i <= 2; i++) {
      ctx.fillStyle = i % 2 === 0 ? bl.c1 : bl.c2;
      ctx.beginPath();
      ctx.ellipse(c.x + i * r * 0.34, c.y, r * 0.36, r * 1.12, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(40,30,20,0.7)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(c.x - r * 0.4, c.y + r * 0.95); ctx.lineTo(c.x - r * 0.22, c.y + r * 1.5);
    ctx.moveTo(c.x + r * 0.4, c.y + r * 0.95); ctx.lineTo(c.x + r * 0.22, c.y + r * 1.5);
    ctx.stroke();
    ctx.fillStyle = '#7a5230';
    ctx.fillRect(c.x - r * 0.26, c.y + r * 1.48, r * 0.52, r * 0.4);
  }

  drawBoat(state, bt) {
    const wy = WATER_Y[state.biome.id];
    const c = this.project(bt.x, wy + 2, bt.z);
    if (!c) return;
    const s = clamp(11 * c.scale, 1.5, 60);
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(240,244,248,0.95)';
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - s * 1.9);
    ctx.lineTo(c.x, c.y - s * 0.15);
    ctx.lineTo(c.x + s * 0.85, c.y - s * 0.15);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(200,214,228,0.9)';
    ctx.beginPath();
    ctx.moveTo(c.x - s * 0.12, c.y - s * 1.55);
    ctx.lineTo(c.x - s * 0.12, c.y - s * 0.15);
    ctx.lineTo(c.x - s * 0.62, c.y - s * 0.15);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5d3a26';
    ctx.beginPath();
    ctx.moveTo(c.x - s * 0.95, c.y);
    ctx.lineTo(c.x + s * 0.95, c.y);
    ctx.lineTo(c.x + s * 0.6, c.y + s * 0.34);
    ctx.lineTo(c.x - s * 0.6, c.y + s * 0.34);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.moveTo(c.x - s * 1.7, c.y + s * 0.42);
    ctx.lineTo(c.x + s * 1.7, c.y + s * 0.42);
    ctx.stroke();
  }

  drawStar(state, st) {
    const bob = Math.sin(state.time * 2 + st.id * 1.7) * 4;
    const c = this.project(st.x, st.y + bob, st.z);
    if (!c) return;
    const r = clamp(13 * c.scale, 3, 54);
    const ctx = this.ctx;
    const glow = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r * 2.6);
    glow.addColorStop(0, 'rgba(255,224,120,0.75)');
    glow.addColorStop(1, 'rgba(255,224,120,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(c.x, c.y, r * 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(state.time * 1.4 + st.id);
    ctx.fillStyle = '#ffe27a';
    ctx.strokeStyle = '#e8a13a';
    ctx.lineWidth = Math.max(1, r * 0.09);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const rad = i % 2 === 0 ? r : r * 0.46;
      const x = Math.cos(ang) * rad, y = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  drawRing(state, ring, index) {
    const active = index === state.activeRing;
    const done = index < state.activeRing;
    const rx = Math.cos(ring.heading), rz = -Math.sin(ring.heading);
    const pts = [];
    const N = 44;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const s = this.project(
        ring.x + rx * Math.cos(a) * ring.radius,
        ring.y + Math.sin(a) * ring.radius,
        ring.z + rz * Math.cos(a) * ring.radius);
      if (!s) return;
      pts.push(s);
    }
    const ctx = this.ctx;
    const centre = this.project(ring.x, ring.y, ring.z);
    const tube = clamp(2.6 * (centre ? centre.scale : 1), 1.4, 15);
    const baseCol = done ? '87,227,137' : active ? '255,176,58' : '110,200,255';
    const alpha = done ? 0.34 : active ? 1 : 0.62;
    ctx.lineJoin = 'round';
    const trace = () => {
      ctx.beginPath();
      pts.forEach((s, i) => (i === 0 ? ctx.moveTo(s.x, s.y) : ctx.lineTo(s.x, s.y)));
      ctx.closePath();
    };
    if (active) {
      const pulse = 0.5 + 0.28 * Math.sin(state.time * 5);
      ctx.strokeStyle = `rgba(${baseCol},${pulse * 0.45})`;
      ctx.lineWidth = tube * 3.4;
      trace(); ctx.stroke();
    }
    ctx.strokeStyle = `rgba(${baseCol},${alpha})`;
    ctx.lineWidth = tube;
    trace(); ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${alpha * 0.85})`;
    ctx.lineWidth = Math.max(1, tube * 0.34);
    trace(); ctx.stroke();
    // bulbs around the rim
    for (let i = 0; i < 12; i++) {
      const s = pts[Math.floor((i / 12) * N)];
      const on = active && (Math.floor(state.time * 6) + i) % 3 !== 0;
      ctx.fillStyle = done ? 'rgba(87,227,137,0.7)'
        : on ? 'rgba(255,240,200,1)' : `rgba(${baseCol},${alpha})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, clamp(tube * 0.62, 1.2, 7), 0, Math.PI * 2);
      ctx.fill();
    }
    if (active && centre) {
      // number badge at the top of the gate
      const top = pts[Math.floor(N / 4)];
      const r = clamp(17 * centre.scale, 9, 30);
      ctx.fillStyle = 'rgba(10,18,30,0.82)';
      ctx.beginPath(); ctx.arc(top.x, top.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffb43a'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#ffd98a';
      ctx.font = `800 ${r * 1.05}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(index + 1), top.x, top.y + 1);
    }
  }

  drawCrate(state, crate) {
    const c = this.project(crate.x, crate.y, crate.z);
    if (!c) return;
    const s = clamp(3.4 * c.scale, 2, 34);
    const ctx = this.ctx;
    // parachute
    ctx.fillStyle = '#e4572e';
    ctx.beginPath();
    ctx.ellipse(c.x, c.y - s * 1.7, s * 1.5, s * 0.72, 0, Math.PI, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f2a03d';
    ctx.beginPath();
    ctx.ellipse(c.x, c.y - s * 1.7, s * 0.72, s * 0.72, 0, Math.PI, 0);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(30,24,18,0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(c.x - s * 1.45, c.y - s * 1.66); ctx.lineTo(c.x - s * 0.4, c.y - s * 0.4);
    ctx.moveTo(c.x + s * 1.45, c.y - s * 1.66); ctx.lineTo(c.x + s * 0.4, c.y - s * 0.4);
    ctx.stroke();
    ctx.fillStyle = '#9a6b3f';
    ctx.fillRect(c.x - s * 0.52, c.y - s * 0.52, s * 1.04, s * 1.04);
    ctx.strokeStyle = '#6e4a28';
    ctx.strokeRect(c.x - s * 0.52, c.y - s * 0.52, s * 1.04, s * 1.04);
    ctx.beginPath();
    ctx.moveTo(c.x - s * 0.52, c.y - s * 0.52); ctx.lineTo(c.x + s * 0.52, c.y + s * 0.52);
    ctx.moveTo(c.x + s * 0.52, c.y - s * 0.52); ctx.lineTo(c.x - s * 0.52, c.y + s * 0.52);
    ctx.stroke();
  }

  clouds(state) {
    const p = state.plane;
    const out = [];
    const cell = 1500;
    const baseAlt = state.biome.id === 'storm' ? 620 : 780;
    for (let i = 0; i < 42; i++) {
      const gx = Math.floor(p.x / cell) + (i % 7) - 3;
      const gz = Math.floor(p.z / cell) + Math.floor(i / 7) - 3;
      const x = (gx + hash01(gx * 3 + gz * 91)) * cell + Math.sin(state.time * 0.01 + i) * 60;
      const z = (gz + hash01(gx * 57 + gz * 5)) * cell;
      const y = baseAlt + hash01(gx * 13 + gz * 17) * 420;
      const dist = Math.hypot(x - p.x, z - p.z);
      if (dist < 7500) out.push({ x, y, z, dist, seed: gx * 31 + gz * 7, size: 120 + hash01(gx + gz * 3) * 190 });
    }
    return out;
  }

  drawCloud(state, cloud) {
    const c = this.project(cloud.x, cloud.y, cloud.z);
    if (!c) return;
    const ctx = this.ctx;
    ctx.fillStyle = state.biome.cloud;
    const puffs = 6;
    for (let i = 0; i < puffs; i++) {
      const off = (hash01(cloud.seed + i * 3) - 0.5) * cloud.size * 1.7;
      const up = (hash01(cloud.seed + i * 7) - 0.5) * cloud.size * 0.34;
      const s = this.project(cloud.x + off, cloud.y + up, cloud.z + off * 0.3);
      if (!s) continue;
      const r = clamp(cloud.size * (0.34 + hash01(cloud.seed + i) * 0.3) * s.scale, 2, 260);
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, r, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawParticles(state) {
    const ctx = this.ctx;
    for (const pt of state.particles || []) {
      const s = this.project(pt.x, pt.y, pt.z);
      if (!s) continue;
      const life01 = pt.life / pt.maxLife;
      const r = clamp(pt.size * s.scale * (1.6 - life01 * 0.6), 0.8, 26);
      ctx.fillStyle = pt.color.replace('A', String((life01 * (pt.alpha ?? 0.8)).toFixed(3)));
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawRain(state) {
    const ctx = this.ctx;
    const p = state.plane;
    ctx.strokeStyle = 'rgba(190,215,235,0.5)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    const slant = clamp(p.roll, -1, 1) * 26 + 7;
    for (let i = 0; i < 150; i++) {
      const speed = 900 + hash01(i * 3) * 500;
      const x = (hash01(i * 7) * (this.W + 200) - 100 + state.time * slant * 3) % (this.W + 200);
      const y = (hash01(i * 11) * this.H + state.time * speed) % (this.H + 40) - 20;
      ctx.moveTo(x, y);
      ctx.lineTo(x - slant * 0.55, y + 17 + p.speed * 0.12);
    }
    ctx.stroke();
  }

  // --- aircraft --------------------------------------------------------------
  drawAircraft(state) {
    const p = state.plane;
    const a = p.aircraft;
    const ctx = this.ctx;
    const cx = this.W / 2 + clamp(p.roll, -1.4, 1.4) * this.W * 0.012;
    const cy = this.H * 0.665 - p.pitch * this.H * 0.045;
    const span = Math.min(this.W * 0.4, 520) * (a.wingspan / 12);
    const u = span / 2; // half-span unit
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(clamp(p.roll, -Math.PI, Math.PI) * 0.86);
    const squash = 1 - Math.abs(Math.sin(p.pitch)) * 0.24;
    ctx.scale(1, squash);
    const col = a.colors;
    const kind = a.kind;

    // tailplane + fin (behind fuselage)
    ctx.fillStyle = col.accent;
    ctx.beginPath(); // horizontal stabiliser
    ctx.moveTo(-u * 0.34, u * 0.30);
    ctx.lineTo(u * 0.34, u * 0.30);
    ctx.lineTo(u * 0.27, u * 0.42);
    ctx.lineTo(-u * 0.27, u * 0.42);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); // vertical fin
    ctx.moveTo(-u * 0.035, u * 0.36);
    ctx.lineTo(u * 0.035, u * 0.36);
    ctx.lineTo(u * 0.02, -u * 0.16);
    ctx.quadraticCurveTo(0, -u * 0.24, -u * 0.02, -u * 0.16);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = col.stripe;
    ctx.fillRect(-u * 0.036, -u * 0.05, u * 0.072, u * 0.055);

    // main wing (sweep by kind)
    const sweep = kind === 'jet' ? 0.34 : kind === 'glider' ? 0.06 : 0.14;
    const chord = kind === 'glider' ? 0.17 : 0.27;
    const wingGrad = ctx.createLinearGradient(0, -u * 0.06, 0, u * 0.58);
    wingGrad.addColorStop(0, col.body);
    wingGrad.addColorStop(0.72, col.body);
    wingGrad.addColorStop(1, col.accent);
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(-u, u * sweep);
    ctx.quadraticCurveTo(-u * 0.45, u * (sweep * 0.32 - 0.05), -u * 0.1, -u * 0.055);
    ctx.lineTo(u * 0.1, -u * 0.055);
    ctx.quadraticCurveTo(u * 0.45, u * (sweep * 0.32 - 0.05), u, u * sweep);
    ctx.lineTo(u * 0.985, u * (sweep + chord * 0.55));
    ctx.quadraticCurveTo(u * 0.4, u * (chord + 0.02), u * 0.1, u * (chord + 0.05));
    ctx.lineTo(-u * 0.1, u * (chord + 0.05));
    ctx.quadraticCurveTo(-u * 0.4, u * (chord + 0.02), -u * 0.985, u * (sweep + chord * 0.55));
    ctx.closePath(); ctx.fill();
    // winglets + aileron hints
    ctx.fillStyle = col.accent;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * u * 0.97, u * sweep);
      ctx.lineTo(s * u * 1.0, u * (sweep - 0.13));
      ctx.lineTo(s * u * 0.99, u * (sweep + chord * 0.5));
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(20,30,44,0.35)';
      ctx.lineWidth = Math.max(1, u * 0.012);
      ctx.beginPath();
      ctx.moveTo(s * u * 0.55, u * (sweep * 0.55 + chord * 0.52));
      ctx.lineTo(s * u * 0.93, u * (sweep + chord * 0.42));
      ctx.stroke();
    }
    // flap / gear hints
    if (p.flaps) {
      ctx.fillStyle = 'rgba(20,30,44,0.4)';
      for (const s of [-1, 1]) {
        ctx.fillRect(s > 0 ? u * 0.14 : -u * 0.5, u * (chord + 0.03), u * 0.36, u * 0.07);
      }
    }
    if (p.gear) {
      ctx.fillStyle = '#232a33';
      for (const s of [-1, 0, 1]) {
        const gx = s * u * 0.3;
        ctx.fillRect(gx - u * 0.016, u * 0.3, u * 0.032, u * 0.17);
        ctx.beginPath();
        ctx.ellipse(gx, u * 0.5, u * 0.045, u * 0.065, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // engines
    if (kind === 'twin') {
      for (const s of [-1, 1]) {
        const ex = s * u * 0.42, ey = u * 0.1;
        ctx.fillStyle = col.accent;
        ctx.beginPath(); ctx.ellipse(ex, ey, u * 0.075, u * 0.11, 0, 0, Math.PI * 2); ctx.fill();
        this.propDisc(ex, ey - u * 0.1, u * 0.21, state);
      }
    } else if (kind === 'jet') {
      for (const s of [-1, 1]) {
        const ex = s * u * 0.13, ey = u * 0.3;
        ctx.fillStyle = '#2a313b';
        ctx.beginPath(); ctx.ellipse(ex, ey, u * 0.055, u * 0.075, 0, 0, Math.PI * 2); ctx.fill();
        const glow = p.throttle;
        const g = ctx.createRadialGradient(ex, ey, 0, ex, ey, u * 0.16);
        g.addColorStop(0, `rgba(150,220,255,${0.25 + glow * 0.65})`);
        g.addColorStop(0.5, `rgba(90,160,255,${glow * 0.4})`);
        g.addColorStop(1, 'rgba(90,160,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(ex, ey, u * 0.16, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `rgba(220,245,255,${0.35 + glow * 0.6})`;
        ctx.beginPath(); ctx.ellipse(ex, ey, u * 0.032, u * 0.045, 0, 0, Math.PI * 2); ctx.fill();
      }
    }

    // fuselage
    const fuseGrad = ctx.createLinearGradient(-u * 0.13, 0, u * 0.13, 0);
    fuseGrad.addColorStop(0, col.accent);
    fuseGrad.addColorStop(0.32, col.body);
    fuseGrad.addColorStop(0.55, '#ffffff');
    fuseGrad.addColorStop(0.78, col.body);
    fuseGrad.addColorStop(1, col.accent);
    ctx.fillStyle = fuseGrad;
    ctx.beginPath();
    ctx.moveTo(0, -u * 0.46);
    ctx.quadraticCurveTo(u * 0.115, -u * 0.34, u * 0.125, -u * 0.05);
    ctx.quadraticCurveTo(u * 0.13, u * 0.22, u * 0.07, u * 0.42);
    ctx.quadraticCurveTo(u * 0.03, u * 0.5, 0, u * 0.5);
    ctx.quadraticCurveTo(-u * 0.03, u * 0.5, -u * 0.07, u * 0.42);
    ctx.quadraticCurveTo(-u * 0.13, u * 0.22, -u * 0.125, -u * 0.05);
    ctx.quadraticCurveTo(-u * 0.115, -u * 0.34, 0, -u * 0.46);
    ctx.closePath(); ctx.fill();
    // cheatline stripe
    ctx.fillStyle = col.stripe;
    ctx.beginPath();
    ctx.moveTo(-u * 0.122, u * 0.06);
    ctx.quadraticCurveTo(0, u * 0.13, u * 0.122, u * 0.06);
    ctx.lineTo(u * 0.118, u * 0.13);
    ctx.quadraticCurveTo(0, u * 0.2, -u * 0.118, u * 0.13);
    ctx.closePath(); ctx.fill();
    // canopy
    const canGrad = ctx.createLinearGradient(-u * 0.07, -u * 0.4, u * 0.07, -u * 0.05);
    canGrad.addColorStop(0, '#9fd4ee');
    canGrad.addColorStop(0.45, col.canopy);
    canGrad.addColorStop(1, '#0d1c2c');
    ctx.fillStyle = canGrad;
    ctx.beginPath();
    ctx.moveTo(0, -u * 0.415);
    ctx.quadraticCurveTo(u * 0.078, -u * 0.36, u * 0.082, -u * 0.16);
    ctx.quadraticCurveTo(u * 0.08, -u * 0.04, 0, -u * 0.015);
    ctx.quadraticCurveTo(-u * 0.08, -u * 0.04, -u * 0.082, -u * 0.16);
    ctx.quadraticCurveTo(-u * 0.078, -u * 0.36, 0, -u * 0.415);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(-u * 0.032, -u * 0.27, u * 0.02, u * 0.09, 0.25, 0, Math.PI * 2);
    ctx.fill();

    if (kind === 'prop' || kind === 'glider') {
      this.propDisc(0, -u * 0.47, u * (kind === 'glider' ? 0.18 : 0.3), state);
      ctx.fillStyle = col.accent;
      ctx.beginPath();
      ctx.ellipse(0, -u * 0.465, u * 0.035, u * 0.05, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // nav lights: red left, green right, white tail strobe
    const blink = Math.sin(state.time * 6.2) > 0.55;
    const light = (x, y, color, r) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3.4);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r * 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(x, y, r * 0.55, 0, Math.PI * 2); ctx.fill();
    };
    light(-u * 0.99, u * (sweep + chord * 0.28), 'rgba(255,60,60,0.9)', u * 0.03);
    light(u * 0.99, u * (sweep + chord * 0.28), 'rgba(60,255,130,0.9)', u * 0.03);
    if (blink) light(0, u * 0.5, 'rgba(255,255,255,0.95)', u * 0.032);
    ctx.restore();
  }

  propDisc(x, y, r, state) {
    const ctx = this.ctx;
    const throttle = state.plane.throttle;
    ctx.fillStyle = `rgba(30,38,48,${0.05 + throttle * 0.08})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(240,246,252,${0.16 + throttle * 0.2})`;
    ctx.lineWidth = Math.max(1, r * 0.05);
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.16, 0, 0, Math.PI * 2);
    ctx.stroke();
    const ang = state.time * (6 + throttle * 46);
    ctx.strokeStyle = `rgba(24,30,40,${0.35 + throttle * 0.3})`;
    ctx.lineWidth = Math.max(1.4, r * 0.07);
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(ang) * r, y - Math.sin(ang) * r * 0.16);
    ctx.lineTo(x + Math.cos(ang) * r, y + Math.sin(ang) * r * 0.16);
    ctx.stroke();
  }

  drawCockpitFrame(state) {
    const { ctx, W, H } = this;
    const p = state.plane;
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(clamp(p.roll, -1.35, 1.35) * 0.4);
    ctx.translate(-W / 2, -H / 2);
    // canopy pillars
    ctx.fillStyle = 'rgba(16,22,32,0.96)';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(W / 2 + s * W * 0.5, -40);
      ctx.lineTo(W / 2 + s * W * 0.335, -40);
      ctx.lineTo(W / 2 + s * W * 0.44, H * 0.78);
      ctx.lineTo(W / 2 + s * W * 0.5, H * 0.78);
      ctx.closePath(); ctx.fill();
    }
    // glareshield / dash top
    const dashY = H * 0.74 - p.pitch * H * 0.03;
    const grad = ctx.createLinearGradient(0, dashY, 0, H);
    grad.addColorStop(0, '#232c3a');
    grad.addColorStop(0.12, '#161e2a');
    grad.addColorStop(1, '#0b111c');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-40, H + 40);
    ctx.lineTo(-40, dashY + H * 0.1);
    ctx.quadraticCurveTo(W / 2, dashY - H * 0.055, W + 40, dashY + H * 0.1);
    ctx.lineTo(W + 40, H + 40);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(120,200,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-40, dashY + H * 0.1);
    ctx.quadraticCurveTo(W / 2, dashY - H * 0.055, W + 40, dashY + H * 0.1);
    ctx.stroke();
    ctx.restore();
  }
}
