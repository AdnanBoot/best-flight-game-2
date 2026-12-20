// Cakrawala screenshot scenes: each one plays the real rules forward from a fresh
// world with a simple autopilot, so every frame is what a short game really looks
// like and the same seed always gives the same frame.
import { STEP } from './config.js';
import { EVENT_DONE, EVENT_OVER, freshState, nextTarget, stepWorld, terrainHeight } from './world.js';
import { SCREEN_DONE, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/** Steer toward the next ring or strip: bank into the heading error, pitch for altitude. */
export function autopilotInput(state) {
  const p = state.plane;
  const target = nextTarget(state);
  const tdist = Math.hypot(target.x - p.x, target.z - p.z);
  // Close to a strip, fly the landing pattern: intercept the extended
  // centreline and glide down it. Far away, cruise toward the strip instead.
  if (target.kind === 'strip' && tdist < 1600) return landingInput(state, target);
  const dx = target.x - p.x;
  const dz = target.z - p.z;
  const dist = Math.hypot(dx, dz);
  // Aim-point lead: close to a ring, steer at a point past it so the approach
  // is a straight line through the hoop instead of an orbit around it.
  let aimX = target.x;
  let aimZ = target.z;
  if (target.kind === 'ring' && dist < 600 && dist > 1) {
    aimX = target.x + (dx / dist) * 250;
    aimZ = target.z + (dz / dist) * 250;
  }
  // A strip is not a point to fly at: aim at the final approach fix, 800 m
  // before the threshold on the extended centreline, so the plane arrives
  // aligned with the runway instead of crossing it at ninety degrees.
  if (target.kind === 'strip') {
    const h = target.strip.heading * Math.PI / 180;
    const fixDist = target.strip.length / 2 + 800;
    aimX = target.x - Math.sin(h) * fixDist;
    aimZ = target.z + Math.cos(h) * fixDist;
  }
  const wantHeading = (Math.atan2(aimX - p.x, -(aimZ - p.z)) * 180) / Math.PI;
  const err = ((wantHeading - p.heading + 540) % 360) - 180;
  // Until the final approach, stay above the tallest island (170 m) plus a margin.
  // A strip approach cruises at ground + 150 so the glide has room to descend.
  const wantAlt = target.kind === 'ring' && tdist > 600
    ? Math.max(target.alt, 200)
    : target.kind === 'strip' ? target.ground + 150
    : target.alt;
  let pitch = clamp((wantAlt - p.alt) / 55, -1, 1);
  // Terrain ahead: if a hill rises into our path, climb over it now.
  const hd = p.heading * Math.PI / 180;
  const aheadX = p.x + Math.sin(hd) * 260;
  const aheadZ = p.z - Math.cos(hd) * 260;
  const groundAhead = state.world.islands.reduce((m, isle) => {
    const ddx = aheadX - isle.x;
    const ddz = aheadZ - isle.z;
    const d = Math.hypot(ddx, ddz);
    if (d >= isle.radius) return m;
    const t = d / isle.radius;
    const b = 0.5 + 0.5 * Math.cos(Math.PI * t);
    return Math.max(m, isle.height * b * b);
  }, 0);
  if (p.alt < groundAhead + 70 && p.alt > 5) pitch = 1;
  const wantSpeed = target.kind === 'strip' && tdist < 900 ? 40
    : target.kind === 'ring' && tdist < 600 ? 48
    : 62;
  return {
    pitch,
    roll: clamp(err / 28, -1, 1),
    throttle: p.speed < wantSpeed - 3 ? 1 : p.speed > wantSpeed + 3 ? -1 : 0,
    gear: target.kind === 'strip' && tdist < 1400,
    flaps: target.kind === 'strip' && tdist < 700,
    brake: false,
  };
}

/**
 * Landing pattern for a strip target, in the strip's own coordinates: `along`
 * is the distance past the strip centre in the landing direction (negative on
 * final), `across` the distance off the centreline. The plane aims at a point
 * 300 m ahead of itself on the centreline and glides down an 8% slope to the
 * threshold; if it overshoots (along > 250) it goes around to 800 m out and
 * comes back in. The switch is on the along coordinate, never on distance to
 * a point, so it cannot flip-flop.
 */
function landingInput(state, target) {
  const p = state.plane;
  const h = target.strip.heading * Math.PI / 180;
  const fx = Math.sin(h);
  const fz = -Math.cos(h);
  const rx = Math.cos(h);
  const rz = Math.sin(h);
  const dx = p.x - target.x;
  const dz = p.z - target.z;
  const along = dx * fx + dz * fz;
  const across = dx * rx + dz * rz;
  let aimX;
  let aimZ;
  let wantAlt;
  // Go-around commitment: once the approach is abandoned, fly out to the
  // holding point and stay there until set up again — flip-flopping between
  // the glide and the go-around branches just circles the strip forever.
  if (p.goAround) {
    if (along < -600) p.goAround = false;
  } else if (along > 250 || (along > -100 && p.alt > target.ground + 30)) {
    p.goAround = true;
  }
  if (p.goAround) {
    // Overshot or too high to land on the strip left: go around to 800 m
    // before the threshold and try again.
    aimX = target.x - fx * 800;
    aimZ = target.z - fz * 800;
    wantAlt = target.ground + 150;
  } else if (Math.abs(across) > 60) {
    // Off the centreline: fly back to the final approach fix (800 m before
    // the threshold) and stay high until lined up. The glide slope is
    // meaningless this far sideways — descending now would put the plane
    // into the island's flank or the sea. The gate is tight (60 m) because
    // the ground under the plane off-centreline can be far higher than the
    // centreline ground the glide path is built on.
    const aimAlong = -(target.strip.length / 2 + 800);
    aimX = target.x + fx * aimAlong;
    aimZ = target.z + fz * aimAlong;
    wantAlt = Math.max(150, terrainHeight(state.world, p.x, p.z) + 60);
  } else {
    const aimAlong = Math.min(along + 300, 200);
    aimX = target.x + fx * aimAlong;
    aimZ = target.z + fz * aimAlong;
    // Terrain-clearance glide: stay above every point of the approach path
    // before the threshold, on an 8% slope down to it (the island is a dome
    // and the ground rises toward the strip), and above the terrain on the
    // plane's own flight path ahead — the centreline alone cannot see a flank
    // the plane is actually flying over. Past the threshold, settle onto
    // the ground under the plane.
    const localGround = terrainHeight(state.world, p.x, p.z);
    wantAlt = localGround + 2;
    const thr = -target.strip.length / 2;
    if (along < thr) {
      for (let q = Math.ceil(along / 50) * 50; q <= thr; q += 50) {
        const qx = target.x + fx * q;
        const qz = target.z + fz * q;
        const g = terrainHeight(state.world, qx, qz);
        wantAlt = Math.max(wantAlt, g + 2 + (q - along) * 0.08);
      }
    }
    const hd = p.heading * Math.PI / 180;
    for (let d = 50; d <= 400; d += 50) {
      const qx = p.x + Math.sin(hd) * d;
      const qz = p.z - Math.cos(hd) * d;
      const qAlong = (qx - target.x) * fx + (qz - target.z) * fz;
      if (qAlong >= thr) continue; // past the threshold: landing, no clearance needed
      const g = terrainHeight(state.world, qx, qz);
      wantAlt = Math.max(wantAlt, g + 2 + d * 0.08);
    }
  }
  const wantHeading = (Math.atan2(aimX - p.x, -(aimZ - p.z)) * 180) / Math.PI;
  const err = ((wantHeading - p.heading + 540) % 360) - 180;
  // Gentle pitch on final: a steep P-controller dives, overshoots and porpoises.
  const pitch = clamp((wantAlt - p.alt) / 80, -0.5, 0.5);
  const wantSpeed = along > -100 ? 36 : 42;
  return {
    pitch,
    roll: clamp(err / 28, -1, 1),
    throttle: p.speed < wantSpeed - 3 ? 1 : p.speed > wantSpeed + 3 ? -1 : 0,
    gear: true,
    flaps: true,
    brake: false,
  };
}

/** Run the autopilot for `seconds` of game time (or until the mission ends). */
function flyFor(state, seconds) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const events = stepWorld(state, autopilotInput(state), STEP);
    if (events & (EVENT_DONE | EVENT_OVER)) break;
  }
  return state;
}

/**
 * Stage the named scene on a fresh state and return the screen to draw.
 * start: parked on the home strip under the title. play: mid-course between rings.
 * rings: banking hard toward the next ring. landing: short final, gear down.
 * end: the whole Ring Run flown and landed, mission complete.
 */
export function stageShot(name, seed) {
  if (name === 'landing') {
    const state = freshState(seed, 0);
    // Short final: 800 m out, on the glide slope with gear down — the
    // autopilot flies the rest of the approach in the next 16 seconds.
    // All rings are already flown, so the next target is the home strip.
    state.nextRing = state.rings.length;
    state.ringsHit = state.rings.length;
    const p = state.plane;
    p.x = 0;
    p.z = 800;
    p.alt = 90;
    p.heading = 0;
    p.speed = 45;
    p.throttle = 0.45;
    p.fuel = 62;
    p.gear = true;
    p.flaps = true;
    p.airborne = true;
    p.pitch = -4;
    state.message = 'Short final — gear down, flaps on, hold the centreline.';
    state.messageTime = state.time;
    flyFor(state, 16);
    return { state, screen: SCREEN_PLAY };
  }
  if (name === 'end') {
    const state = freshState(seed, 0);
    flyFor(state, 600);
    return { state, screen: state.done ? SCREEN_DONE : SCREEN_OVER };
  }
  if (name === 'play' || name === 'rings') {
    const state = freshState(seed, 0);
    flyFor(state, name === 'rings' ? 34 : 55);
    return { state, screen: state.over ? SCREEN_OVER : SCREEN_PLAY };
  }
  const state = freshState(seed, 0);
  return { state, screen: SCREEN_TITLE };
}
