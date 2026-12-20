// Cakrawala renderer: a chase-view 3D projection drawn on a 2D canvas, plus the HUD.
// The camera sits behind and above the plane and looks along its heading; the world
// is projected with a pinhole camera and painted far-to-near.
import { COLORS, WORLD } from './config.js';
import { terrainHeight } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';
export const SCREEN_DONE = 'done';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function mixColor(c1, c2, t) {
  const a = parseInt(c1.slice(1, 3), 16);
  const b = parseInt(c1.slice(3, 5), 16);
  const c = parseInt(c1.slice(5, 7), 16);
  const d = parseInt(c2.slice(1, 3), 16);
  const e = parseInt(c2.slice(3, 5), 16);
  const f = parseInt(c2.slice(5, 7), 16);
  const r = Math.round(lerp(a, d, t));
  const g = Math.round(lerp(b, e, t));
  const bl = Math.round(lerp(c, f, t));
  return `rgb(${r},${g},${bl})`;
}

/** Camera frame for this plane state. */
export function cameraFor(state, w, h) {
  const p = state.plane;
  const hd = p.heading * DEG;
  const fx = Math.sin(hd);
  const fz = -Math.cos(hd);
  const camAlt = p.alt + 9 + p.speed * 0.02;
  const cam = {
    x: p.x - fx * 42,
    z: p.z - fz * 42,
    y: camAlt,
    heading: p.heading,
    f: h * 1.05,
    cx: w / 2,
    // Horizon sits a little above centre and slides with pitch, like a real attitude.
    horizonY: h * 0.46 - p.pitch * 3.2,
    w, h,
  };
  return cam;
}

/** Project a world point to screen space; null when behind the camera. */
export function project(cam, x, y, z) {
  const hd = cam.heading * DEG;
  const rx = x - cam.x;
  const ry = y - cam.y;
  const rz = z - cam.z;
  const fwd = rx * Math.sin(hd) + rz * -Math.cos(hd);
  if (fwd < 2) return null;
  const right = rx * Math.cos(hd) + rz * Math.sin(hd);
  const sx = cam.cx + (right * cam.f) / fwd;
  const sy = cam.horizonY - (ry * cam.f) / fwd;
  return { x: sx, y: sy, d: fwd, s: cam.f / fwd };
}

function projectPoly(cam, pts) {
  const out = [];
  for (const [x, y, z] of pts) {
    const s = project(cam, x, y, z);
    if (!s) return null;
    out.push(s);
  }
  return out;
}

function fillPoly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** A horizontal circle at altitude, projected as a polygon. */
function circlePoly(cam, x, y, z, radius, segments) {
  const pts = [];
  for (let i = 0; i < segments; i += 1) {
    const a = (i / segments) * TAU;
    const s = project(cam, x + Math.cos(a) * radius, y, z + Math.sin(a) * radius);
    if (!s) return null;
    pts.push(s);
  }
  return pts;
}

function drawSky(ctx, cam, state) {
  const { w, h } = cam;
  const g = ctx.createLinearGradient(0, 0, 0, cam.horizonY + 2);
  g.addColorStop(0, COLORS.skyTop);
  g.addColorStop(0.62, COLORS.skyMid);
  g.addColorStop(1, COLORS.skyHorizon);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, cam.horizonY + 2);
  // Sun low over the sea, warm light for the whole scene.
  const sunX = w * 0.78;
  const sunY = cam.horizonY - h * 0.16;
  const sg = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 130);
  sg.addColorStop(0, 'rgba(255,246,214,0.95)');
  sg.addColorStop(0.25, 'rgba(255,224,150,0.55)');
  sg.addColorStop(1, 'rgba(255,224,150,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(sunX - 140, sunY - 140, 280, 280);
  // A few high clouds painted in screen space for depth.
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 5; i += 1) {
    const cx = ((i * 317 + state.time * 2) % (w + 240)) - 120;
    const cy = 40 + (i % 3) * 46;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 70 + (i % 2) * 30, 13, 0, 0, TAU);
    ctx.fill();
  }
}

function drawSea(ctx, cam) {
  const { w, h } = cam;
  const g = ctx.createLinearGradient(0, cam.horizonY, 0, h);
  g.addColorStop(0, COLORS.seaShallow);
  g.addColorStop(0.35, '#1a7a8c');
  g.addColorStop(1, COLORS.seaDeep);
  ctx.fillStyle = g;
  ctx.fillRect(0, cam.horizonY, w, h - cam.horizonY);
  // Sun glitter on the water.
  ctx.fillStyle = 'rgba(255,220,150,0.18)';
  const gx = w * 0.78;
  for (let i = 0; i < 14; i += 1) {
    const y = cam.horizonY + 12 + i * ((h - cam.horizonY) / 14);
    const ww = 26 + i * 9;
    ctx.fillRect(gx - ww / 2 + Math.sin(i * 7.3) * 8, y, ww, 2);
  }
}

function drawIsland(ctx, cam, island, world) {
  // Painted as stacked rings: sand rim, grass, forest, rock peak.
  const layers = [
    { t: 0.0, color: COLORS.sand },
    { t: 0.35, color: COLORS.grass },
    { t: 0.62, color: COLORS.forest },
    { t: 0.85, color: COLORS.rock },
  ];
  for (let i = 0; i < layers.length; i += 1) {
    const t = layers[i].t;
    const r = island.radius * (1 - t * 0.72);
    const y = island.height * (1 - t * t) * 0.9 + 1;
    const pts = circlePoly(cam, island.x, y, island.z, r, 26);
    if (!pts) continue;
    fillPoly(ctx, pts, layers[i].color);
  }
  // Peak cap.
  const peak = circlePoly(cam, island.x, island.height * 0.95 + 1, island.z, island.radius * 0.1, 12);
  if (peak) fillPoly(ctx, peak, mixColor(COLORS.rock, '#ffffff', 0.25));
  // Palm trees as little triangles on the grass band.
  for (const tree of island.trees) {
    const gy = terrainHeight({ islands: [island] }, tree.x, tree.z);
    const s = project(cam, tree.x, gy + 8 * tree.s, tree.z);
    if (!s || s.d > 2600) continue;
    const size = 9 * tree.s * s.s * 0.12 + 2;
    ctx.strokeStyle = '#5a3d24';
    ctx.lineWidth = Math.max(1, size * 0.14);
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.x, s.y - size);
    ctx.stroke();
    ctx.fillStyle = '#2f8f4e';
    ctx.beginPath();
    ctx.ellipse(s.x, s.y - size - size * 0.3, size * 0.9, size * 0.42, 0, 0, TAU);
    ctx.fill();
  }
  // Runway strip, if the island has one.
  if (island.strip) drawStrip(ctx, cam, world, island.strip);
}

function drawStrip(ctx, cam, world, strip) {
  const h = strip.heading * DEG;
  const fx = Math.sin(h);
  const fz = -Math.cos(h);
  const rx = Math.cos(h);
  const rz = Math.sin(h);
  const L = strip.length / 2;
  const W = strip.width / 2;
  const corners = [
    [strip.x - fx * L - rx * W, strip.z - fz * L - rz * W],
    [strip.x + fx * L - rx * W, strip.z + fz * L - rz * W],
    [strip.x + fx * L + rx * W, strip.z + fz * L + rz * W],
    [strip.x - fx * L + rx * W, strip.z - fz * L + rz * W],
  ];
  const pts = [];
  for (const [x, z] of corners) {
    const gy = terrainHeight(world, x, z);
    const s = project(cam, x, Math.max(gy, 1) + 1.2, z);
    if (!s) return;
    pts.push(s);
  }
  fillPoly(ctx, pts, COLORS.runway);
  // Centreline dashes.
  ctx.fillStyle = COLORS.runwayLine;
  for (let t = -0.8; t <= 0.8; t += 0.2) {
    const cx = strip.x + fx * L * t;
    const cz = strip.z + fz * L * t;
    const gy = terrainHeight(world, cx, cz) + 1.4;
    const a = project(cam, cx - rx * 1.2, gy, cz - rz * 1.2);
    const b = project(cam, cx + rx * 1.2, gy, cz + rz * 1.2);
    if (!a || !b) continue;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineWidth = Math.max(1, 2.4 * a.s * 0.1);
    ctx.strokeStyle = COLORS.runwayLine;
    ctx.stroke();
  }
}

function drawRing(ctx, cam, ring, passed, isNext) {
  const c = project(cam, ring.x, ring.alt, ring.z);
  if (!c) return;
  const r = ring.radius * c.s;
  if (r < 2 || r > 900) return;
  ctx.save();
  ctx.globalAlpha = passed ? 0.35 : 1;
  ctx.strokeStyle = passed ? '#7dffa8' : COLORS.ring;
  ctx.lineWidth = Math.max(2, r * 0.14);
  ctx.shadowColor = passed ? '#7dffa8' : COLORS.ring;
  ctx.shadowBlur = isNext ? 22 : 8;
  ctx.beginPath();
  ctx.arc(c.x, c.y, r, 0, TAU);
  ctx.stroke();
  ctx.restore();
  if (isNext) {
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.max(11, Math.min(18, r * 0.3))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(`RING ${ring.index + 1}`, c.x, c.y - r - 10);
  }
}

function drawClouds(ctx, cam, state) {
  const clouds = state.world.clouds.slice().sort((a, b) => {
    const da = Math.hypot(a.x - state.plane.x, a.z - state.plane.z);
    const db = Math.hypot(b.x - state.plane.x, b.z - state.plane.z);
    return db - da;
  });
  for (const cloud of clouds) {
    const cx = cloud.x + state.time * cloud.drift;
    const s = project(cam, cx, cloud.alt, cloud.z);
    if (!s || s.d > 4200) continue;
    const r = cloud.size * s.s * 0.5;
    if (r < 4) continue;
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.beginPath();
    ctx.ellipse(s.x, s.y, r, r * 0.36, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(s.x - r * 0.5, s.y + r * 0.08, r * 0.6, r * 0.3, 0, 0, TAU);
    ctx.fill();
  }
}

/** The plane, drawn from behind and slightly above, banking with roll. */
function drawPlane(ctx, cam, state) {
  const p = state.plane;
  const { w, h } = cam;
  const px = w / 2;
  const py = h * 0.62 - p.pitch * 1.4;
  const scale = 1 + clamp(p.speed / 220, 0, 0.25);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-p.roll * DEG * 0.9);
  ctx.scale(scale, scale);
  // Soft shadow of the wings on the fuselage.
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse(0, 26, 150, 10, 0, 0, TAU);
  ctx.fill();
  // Main wings.
  ctx.fillStyle = '#dfe9f2';
  ctx.strokeStyle = '#8fa8bd';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-14, 8);
  ctx.lineTo(-168, 26);
  ctx.lineTo(-168, 40);
  ctx.lineTo(-14, 30);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(14, 8);
  ctx.lineTo(168, 26);
  ctx.lineTo(168, 40);
  ctx.lineTo(14, 30);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Wingtip lights: red port, green starboard.
  ctx.fillStyle = '#ff4d4d';
  ctx.beginPath();
  ctx.arc(-166, 33, 5, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#37e07a';
  ctx.beginPath();
  ctx.arc(166, 33, 5, 0, TAU);
  ctx.fill();
  // Tailplane.
  ctx.fillStyle = '#c7d6e2';
  ctx.beginPath();
  ctx.moveTo(-10, 62);
  ctx.lineTo(-64, 74);
  ctx.lineTo(-64, 82);
  ctx.lineTo(-10, 76);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(10, 62);
  ctx.lineTo(64, 74);
  ctx.lineTo(64, 82);
  ctx.lineTo(10, 76);
  ctx.closePath();
  ctx.fill();
  // Fuselage, seen from behind: tapered capsule with a tail fin on top.
  const fg = ctx.createLinearGradient(0, -58, 0, 84);
  fg.addColorStop(0, '#f4f8fb');
  fg.addColorStop(0.55, '#cdd9e4');
  fg.addColorStop(1, '#9fb2c2');
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.moveTo(-13, -58);
  ctx.quadraticCurveTo(0, -72, 13, -58);
  ctx.lineTo(17, 40);
  ctx.quadraticCurveTo(17, 78, 0, 84);
  ctx.quadraticCurveTo(-17, 78, -17, 40);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#7e94a8';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Tail fin.
  ctx.fillStyle = '#e2574c';
  ctx.beginPath();
  ctx.moveTo(-8, -52);
  ctx.lineTo(0, -96);
  ctx.lineTo(9, -52);
  ctx.closePath();
  ctx.fill();
  // Canopy glint and registration.
  ctx.fillStyle = 'rgba(90,160,210,0.85)';
  ctx.beginPath();
  ctx.ellipse(0, -34, 8, 16, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#33475c';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PK-CKW', 0, 52);
  ctx.restore();
}

/** Compass tape across the top centre. */
function drawCompass(ctx, cam, state) {
  const { w } = cam;
  const cx = w / 2;
  const y = 26;
  ctx.save();
  ctx.fillStyle = COLORS.panel;
  roundRect(ctx, cx - 190, 8, 380, 34, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  const heading = state.plane.heading;
  ctx.fillStyle = COLORS.hud;
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 15) {
    const hd = (Math.round(heading + d) + 360) % 360;
    const x = cx + d * 2.4;
    const major = hd % 45 === 0;
    ctx.fillRect(x, y + (major ? 0 : 6), 1.5, major ? 12 : 7);
    if (major) {
      const label = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[hd] ?? String(hd).padStart(3, '0');
      ctx.fillText(label, x, y + 26);
    }
  }
  ctx.fillStyle = COLORS.ring;
  ctx.beginPath();
  ctx.moveTo(cx - 7, 8);
  ctx.lineTo(cx + 7, 8);
  ctx.lineTo(cx, 18);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = COLORS.hud;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText(`${String(Math.round(heading)).padStart(3, '0')}°`, cx, 52);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function gaugePanel(ctx, x, y, w, h, title) {
  ctx.fillStyle = COLORS.panel;
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.fillStyle = COLORS.hudDim;
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(title, x + 10, y + 16);
}

function drawInstruments(ctx, cam, state) {
  const p = state.plane;
  const { w, h } = cam;
  const knots = Math.round(p.speed * 1.944);
  const feet = Math.round(p.alt * 3.281);
  const fpm = Math.round(p.vspeed * 196.85);
  // Left: airspeed, altitude, vertical speed.
  gaugePanel(ctx, 14, 8, 168, 108, 'FLIGHT');
  ctx.fillStyle = COLORS.hud;
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`${knots}`, 24, 48);
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = COLORS.hudDim;
  ctx.fillText('KT  AIRSPEED', 66, 46);
  ctx.fillStyle = COLORS.hud;
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(`${feet.toLocaleString('en-US')}`, 24, 82);
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = COLORS.hudDim;
  ctx.fillText('FT  ALTITUDE', 108, 80);
  ctx.fillStyle = fpm >= 0 ? '#8dff9e' : COLORS.hudWarn;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(`${fpm >= 0 ? '+' : ''}${fpm} FPM`, 24, 106);
  // Right: fuel, throttle, gear, flaps.
  gaugePanel(ctx, w - 182, 8, 168, 108, 'ENGINE');
  ctx.fillStyle = p.fuel < 20 ? COLORS.hudBad : COLORS.hud;
  ctx.font = 'bold 26px system-ui, sans-serif';
  const pct = `${Math.round(p.fuel)}%`;
  ctx.fillText(pct, w - 172, 48);
  const pctW = ctx.measureText(pct).width; // still bold 26px here; measure before the font changes
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = COLORS.hudDim;
  ctx.fillText('FUEL', w - 172 + pctW + 8, 46);
  // Fuel bar.
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(w - 172, 58, 148, 8);
  ctx.fillStyle = p.fuel < 20 ? COLORS.hudBad : '#37e07a';
  ctx.fillRect(w - 172, 58, 148 * clamp(p.fuel / 100, 0, 1), 8);
  // Throttle bar.
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(w - 172, 74, 148, 8);
  ctx.fillStyle = '#ffd23d';
  ctx.fillRect(w - 172, 74, 148 * clamp(p.throttle, 0, 1), 8);
  ctx.fillStyle = COLORS.hudDim;
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('THR', w - 172, 96);
  ctx.fillStyle = COLORS.hud;
  ctx.fillText(`GEAR ${p.gear ? 'DOWN' : 'UP'}   FLAPS ${p.flaps ? 'ON' : 'OFF'}`, w - 172, 110);
  // Bottom-left: score, mission, time.
  gaugePanel(ctx, 14, h - 84, 300, 70, `${state.mission.name.toUpperCase()}  ·  SCORE ${state.score}`);
  ctx.fillStyle = COLORS.hud;
  ctx.font = '13px system-ui, sans-serif';
  const mins = Math.floor(state.time / 60);
  const secs = Math.floor(state.time % 60);
  ctx.fillText(`Time ${mins}:${String(secs).padStart(2, '0')}   ·   Rings ${state.ringsHit}/${state.rings.length}   ·   Landings ${state.landedCount}`, 24, h - 52);
  ctx.fillStyle = COLORS.hudDim;
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText(state.mission.brief, 24, h - 30);
}

function drawTargetArrow(ctx, cam, state) {
  const p = state.plane;
  const target = state._target;
  if (!target) return;
  const dx = target.x - p.x;
  const dz = target.z - p.z;
  const dist = Math.hypot(dx, dz);
  const bearing = (Math.atan2(dx, -dz) * 180) / Math.PI;
  let rel = ((bearing - p.heading + 540) % 360) - 180;
  const { w, h } = cam;
  const cx = w / 2;
  const cy = h * 0.30;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rel * DEG);
  ctx.fillStyle = COLORS.ring;
  ctx.beginPath();
  ctx.moveTo(0, -58);
  ctx.lineTo(12, -34);
  ctx.lineTo(-12, -34);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = COLORS.hud;
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const km = (dist / 1000).toFixed(1);
  ctx.fillText(`${target.label}  ·  ${km} km  ·  ${Math.round(Math.abs(rel))}° ${rel >= 0 ? 'R' : 'L'}`, cx, cy + 76);
}

/** Big centre message (ring, landing, warnings) while it is fresh. */
function drawBanner(ctx, cam, state) {
  if (!state.message) return;
  const age = state.time - state.messageTime;
  if (age > 6) return;
  const { w } = cam;
  ctx.save();
  ctx.globalAlpha = clamp(1.2 - age * 0.18, 0, 1);
  ctx.fillStyle = COLORS.panel;
  const tw = ctx.measureText(state.message).width + 40;
  ctx.font = 'bold 16px system-ui, sans-serif';
  const bw = ctx.measureText(state.message).width + 44;
  roundRect(ctx, w / 2 - bw / 2, 64, bw, 34, 8);
  ctx.fill();
  ctx.fillStyle = COLORS.hud;
  ctx.textAlign = 'center';
  ctx.fillText(state.message, w / 2, 86);
  ctx.restore();
}

function drawTitle(ctx, cam, state) {
  const { w, h } = cam;
  ctx.fillStyle = 'rgba(6,18,30,0.45)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText('CAKRAWALA', w / 2, h * 0.30);
  ctx.fillStyle = COLORS.ring;
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('— ISLAND HOPPER —', w / 2, h * 0.30 + 40);
  ctx.fillStyle = COLORS.hud;
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillText('A little red-and-white prop plane over the Indonesian archipelago.', w / 2, h * 0.30 + 76);
  ctx.fillText('Thread the rings, hop the island strips, bring her home on fumes.', w / 2, h * 0.30 + 102);
  // Mission cards.
  const cardW = 250;
  const gap = 24;
  const total = cardW * 3 + gap * 2;
  let x = w / 2 - total / 2;
  for (let i = 0; i < state.missions.length; i += 1) {
    const m = state.missions[i];
    const sel = i === state.missionIndex;
    ctx.fillStyle = sel ? 'rgba(255,207,61,0.92)' : COLORS.panel;
    roundRect(ctx, x, h * 0.52, cardW, 118, 10);
    ctx.fill();
    ctx.fillStyle = sel ? '#1c2b38' : COLORS.hud;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText(`${i + 1}. ${m.name}`, x + cardW / 2, h * 0.52 + 30);
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = sel ? '#3a4a58' : COLORS.hudDim;
    wrapText(ctx, m.brief, x + 14, h * 0.52 + 54, cardW - 28, 16);
    x += cardW + gap;
  }
  ctx.fillStyle = COLORS.hud;
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText('Press ENTER or click to fly  ·  1 / 2 / 3 picks a mission  ·  W/S throttle, arrows steer', w / 2, h * 0.52 + 152);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = COLORS.hudDim;
  ctx.fillText('Best score this session: ' + state.bestScore, w / 2, h * 0.52 + 178);
}

function wrapText(ctx, text, x, y, maxW, lh) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, yy);
      line = word;
      yy += lh;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
}

function drawEnd(ctx, cam, state) {
  const { w, h } = cam;
  ctx.fillStyle = 'rgba(6,18,30,0.55)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  const done = state.done;
  ctx.fillStyle = done ? '#8dff9e' : COLORS.hudBad;
  ctx.font = 'bold 52px system-ui, sans-serif';
  ctx.fillText(done ? 'MISSION COMPLETE' : 'FLIGHT OVER', w / 2, h * 0.34);
  ctx.fillStyle = COLORS.hud;
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText(done ? state.message : (state.overReason || 'The sortie ended.'), w / 2, h * 0.34 + 36);
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(`Score ${state.score}   ·   Rings ${state.ringsHit}/${state.rings.length}   ·   ${(state.distanceFlown / 1000).toFixed(1)} km flown`, w / 2, h * 0.34 + 84);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = COLORS.hudDim;
  ctx.fillText('Press R to fly again  ·  1 / 2 / 3 changes mission', w / 2, h * 0.34 + 120);
}

/** Draw one frame. `screen` is one of the SCREEN_* constants. */
export function drawScene(ctx, state, screen, time) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const cam = cameraFor(state, w, h);
  state._target = state._targetFn ? state._targetFn(state) : null;
  drawSky(ctx, cam, state);
  // Islands far-to-near so nearer ones paint over farther ones.
  const p = state.plane;
  const islands = state.world.islands.slice().sort((a, b) => {
    const da = Math.hypot(a.x - p.x, a.z - p.z);
    const db = Math.hypot(b.x - p.x, b.z - p.z);
    return db - da;
  });
  drawSea(ctx, cam);
  for (const island of islands) drawIsland(ctx, cam, island, state.world);
  drawClouds(ctx, cam, state);
  // Rings: next one bright, passed ones green and dim.
  for (let i = 0; i < state.rings.length; i += 1) {
    drawRing(ctx, cam, state.rings[i], i < state.nextRing, i === state.nextRing);
  }
  if (screen !== SCREEN_TITLE) drawPlane(ctx, cam, state);
  drawCompass(ctx, cam, state);
  if (screen === SCREEN_PLAY || screen === SCREEN_OVER || screen === SCREEN_DONE) {
    drawInstruments(ctx, cam, state);
    drawTargetArrow(ctx, cam, state);
    drawBanner(ctx, cam, state);
  }
  if (screen === SCREEN_TITLE) drawTitle(ctx, cam, state);
  if (screen === SCREEN_OVER || screen === SCREEN_DONE) drawEnd(ctx, cam, state);
  // Stall warning blink.
  if (screen === SCREEN_PLAY && p.speed < 26 && p.airborne) {
    const blink = Math.floor(time * 4) % 2 === 0;
    if (blink) {
      ctx.fillStyle = COLORS.hudBad;
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('STALL — NOSE DOWN, FULL THROTTLE', w / 2, h * 0.2);
    }
  }
}
