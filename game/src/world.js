// Cakrawala world: the archipelago, its strips and rings, plus the flight model.
// Everything here is pure and deterministic: the same seed and the same inputs
// always give the same flight, so screenshots and replays are reproducible.
import { MISSIONS, PLANE, SHOT_SEED, WORLD } from './config.js';
import { floatBetween, intBetween, mulberry32 } from './random.js';

export const EVENT_RING = 1;
export const EVENT_LANDED = 2;
export const EVENT_CRASH = 4;
export const EVENT_OVER = 8;
export const EVENT_FUEL = 16;
export const EVENT_DONE = 32;

const DEG = Math.PI / 180;

/** Smooth island bump: 1 at the centre, 0 at the rim. */
function bump(d, radius) {
  if (d >= radius) return 0;
  const t = d / radius;
  return 0.5 + 0.5 * Math.cos(Math.PI * t);
}

/** Build the archipelago for a seed: home island plus six neighbours. */
export function buildWorld(seed) {
  const rng = mulberry32(seed);
  const islands = [];
  // Home island: big, flat-topped, runway heading north (-z).
  islands.push({
    x: 0, z: 0, radius: 620, height: 46,
    trees: treeSpots(rng, 0, 0, 620, 26),
    strip: { x: 0, z: -40, heading: 0, length: 420, width: 30 },
    home: true,
  });
  const spots = [
    [-1500, -1900], [1700, -1500], [2400, 900], [-2300, 1100],
    [900, 2600], [-900, -2900],
  ];
  for (let i = 0; i < spots.length; i += 1) {
    const [x, z] = spots[i];
    const radius = intBetween(rng, 300, 520);
    const height = intBetween(rng, 60, 170);
    islands.push({
      x, z, radius, height,
      trees: treeSpots(rng, x, z, radius, Math.floor(radius / 18)),
      strip: i % 2 === 0
        ? { x: x + floatBetween(rng, -60, 60), z: z + floatBetween(rng, -60, 60), heading: intBetween(rng, 0, 359), length: 300, width: 26 }
        : null,
      home: false,
    });
  }
  // Clouds drift slowly above the sea; drawn as soft billboards.
  const clouds = [];
  for (let i = 0; i < 26; i += 1) {
    clouds.push({
      x: floatBetween(rng, -WORLD.size / 2, WORLD.size / 2),
      z: floatBetween(rng, -WORLD.size / 2, WORLD.size / 2),
      alt: floatBetween(rng, 260, 520),
      size: floatBetween(rng, 90, 260),
      drift: floatBetween(rng, 2, 6),
    });
  }
  return { islands, clouds, seed };
}

function treeSpots(rng, cx, cz, radius, count) {
  const spots = [];
  for (let i = 0; i < count; i += 1) {
    const a = rng() * Math.PI * 2;
    const d = radius * (0.25 + rng() * 0.6);
    spots.push({ x: cx + Math.cos(a) * d, z: cz + Math.sin(a) * d, s: 0.7 + rng() * 0.8 });
  }
  return spots;
}

/** Ground height (metres above sea) at a point. */
export function terrainHeight(world, x, z) {
  let h = 0;
  for (const island of world.islands) {
    const dx = x - island.x;
    const dz = z - island.z;
    const d = Math.hypot(dx, dz);
    if (d < island.radius) {
      const b = bump(d, island.radius);
      h = Math.max(h, island.height * b * b);
    }
  }
  return h;
}

/** Is the point on a runway strip (within its rectangle, near ground)? */
export function stripAt(world, x, z) {
  for (const island of world.islands) {
    const s = island.strip;
    if (!s) continue;
    const h = s.heading * DEG;
    const dx = x - s.x;
    const dz = z - s.z;
    const along = dx * Math.sin(h) + -dz * Math.cos(h);
    const across = dx * Math.cos(h) - -dz * Math.sin(h);
    if (Math.abs(along) <= s.length / 2 && Math.abs(across) <= s.width / 2) return { island, strip: s, along, across };
  }
  return null;
}

/** Rings for a mission: a course that weaves between the islands. */
export function buildRings(world, mission, rng) {
  const rings = [];
  const count = mission.rings;
  if (count === 0) return rings;
  let x = 0;
  let z = -700;
  let heading = 0;
  for (let i = 0; i < count; i += 1) {
    heading += floatBetween(rng, -55, 55);
    const leg = floatBetween(rng, 700, 1100);
    let nx = x + Math.sin(heading * DEG) * leg;
    let nz = z - Math.cos(heading * DEG) * leg;
    // Never clamp a ring onto the chart's edge: turn the course back toward
    // the centre instead, so consecutive rings never pile up in one corner.
    if (Math.abs(nx) > 3400 || Math.abs(nz) > 3400) {
      heading = (heading + 180 + floatBetween(rng, -40, 40)) % 360;
      nx = x + Math.sin(heading * DEG) * leg;
      nz = z - Math.cos(heading * DEG) * leg;
      nx = Math.max(-3400, Math.min(3400, nx));
      nz = Math.max(-3400, Math.min(3400, nz));
    }
    // Keep some distance from the previous ring so the approach is a straight run.
    if (Math.hypot(nx - x, nz - z) < 500) {
      nx = x + Math.sin(heading * DEG) * 900;
      nz = z - Math.cos(heading * DEG) * 900;
      nx = Math.max(-3400, Math.min(3400, nx));
      nz = Math.max(-3400, Math.min(3400, nz));
    }
    x = nx;
    z = nz;
    rings.push({
      x, z,
      alt: floatBetween(rng, 120, 320),
      radius: 26,
      index: i,
    });
  }
  return rings;
}

/** Fresh flight state for a mission. */
export function freshState(seed, missionIndex) {
  const mission = MISSIONS[missionIndex % MISSIONS.length];
  const world = buildWorld(seed);
  const rng = mulberry32(seed + 77);
  const rings = buildRings(world, mission, rng);
  // Hop mission: land on the three outer strips, in nearest-first order, then home.
  const hopStrips = world.islands
    .filter((isle) => isle.strip && !isle.home)
    .map((isle) => isle.strip)
    .slice(0, 3);
  return {
    world, mission, missionIndex: missionIndex % MISSIONS.length,
    rings, hopStrips,
    plane: {
      x: 0, z: 120, alt: terrainHeight(world, 0, 120) + 2,
      heading: 0, pitch: 0, roll: 0,
      speed: 0, throttle: 0, fuel: mission.fuel ?? PLANE.fuelMax,
      gear: true, flaps: false, brake: false,
      airborne: false, vspeed: 0, goAround: false,
    },
    nextRing: 0,
    nextStrip: 0,
    landedCount: 0,
    touchdownScored: false,
    score: 0,
    time: 0,
    distanceFlown: 0,
    done: false,
    over: false,
    overReason: '',
    message: mission.brief,
    messageTime: 0,
    lastEvent: 0,
    ringsHit: 0,
  };
}

/** One fixed physics step. `input` is {pitch, roll, throttle, gear, flaps, brake} in [-1,1]/bools. */
export function stepWorld(state, input, dt) {
  const p = state.plane;
  let events = 0;
  if (state.done || state.over) return events;
  state.time += dt;

  // Throttle lever moves at a fixed rate; brake and flaps are toggles held by input.
  // An empty tank stays empty: no throttle without fuel.
  p.throttle = Math.max(0, Math.min(1, p.throttle + (input.throttle || 0) * 0.55 * dt));
  if (p.fuel <= 0) p.throttle = 0;
  if (input.gear !== undefined) p.gear = !!input.gear;
  if (input.flaps !== undefined) p.flaps = !!input.flaps;
  p.brake = !!input.brake;

  // Roll and pitch chase their commanded angles.
  const targetRoll = (input.roll || 0) * PLANE.maxRoll;
  const rollStep = PLANE.rollRate * dt;
  p.roll += Math.max(-rollStep, Math.min(rollStep, targetRoll - p.roll));
  let targetPitch = (input.pitch || 0) * PLANE.maxPitch;
  // Stall: too slow and the nose drops no matter what the pilot asks — but only
  // with room below to fall; near the ground the plane settles onto it instead
  // of hovering forever in a stall limit-cycle.
  const stalling = p.speed < PLANE.minSpeed && p.alt > terrainHeight(state.world, p.x, p.z) + 25;
  if (stalling) targetPitch = Math.min(targetPitch, -6 - (PLANE.minSpeed - p.speed) * 0.8);
  const pitchStep = 55 * dt;
  p.pitch += Math.max(-pitchStep, Math.min(pitchStep, targetPitch - p.pitch));

  // Speed: thrust minus drag, plus a little help from a dive.
  const dragK = 0.0036 + (p.gear && p.airborne ? 0.0012 : 0) + (p.brake ? 0.02 : 0);
  const thrust = p.throttle * PLANE.accel;
  const dive = -Math.sin(p.pitch * DEG) * 9;
  p.speed += (thrust - dragK * p.speed * p.speed + dive) * dt;
  p.speed = Math.max(0, Math.min(PLANE.maxSpeed, p.speed));
  if (p.flaps) p.speed = Math.min(p.speed, 58);

  // Turn: bank turns the plane; the faster it flies, the wider the turn feels.
  const speedFactor = Math.min(1, p.speed / PLANE.cruiseSpeed);
  p.heading = (p.heading + PLANE.turnRate * Math.sin(p.roll * DEG) * (0.35 + 0.65 * speedFactor) * dt + 360) % 360;

  // Climb and sink. Below flying speed the wing gives no lift: the plane sinks
  // even with the nose up, so a stalled plane always comes down to the ground.
  const lift = p.flaps ? PLANE.flapLift : 1;
  p.vspeed = p.speed * Math.sin(p.pitch * DEG) * PLANE.climbRate * lift;
  if (p.speed < PLANE.minSpeed) p.vspeed -= (PLANE.minSpeed - p.speed) * 0.35;
  if (!p.airborne && p.speed < 34) p.vspeed = Math.max(0, p.vspeed);
  p.alt += p.vspeed * dt;
  const ground = terrainHeight(state.world, p.x, p.z);
  if (p.alt <= ground + 1 && p.vspeed <= 0 && p.speed < 40) p.alt = ground + 1;

  // Move over the ground.
  const h = p.heading * DEG;
  const dx = Math.sin(h) * p.speed * dt;
  const dz = -Math.cos(h) * p.speed * dt;
  p.x += dx;
  p.z += dz;
  state.distanceFlown += Math.hypot(dx, dz);
  if (!p.airborne && p.speed > 34) {
    p.airborne = true;
    state.touchdownScored = false;
    state.message = 'Airborne — gear up when you are clear of the strip.';
    state.messageTime = state.time;
  }

  // Stay inside the chart: beyond the edge the wind nudges the nose home.
  const edge = WORLD.size / 2 - 200;
  if (Math.abs(p.x) > edge || Math.abs(p.z) > edge) {
    const home = (Math.atan2(-p.x, p.z) * 180) / Math.PI;
    let err = ((home - p.heading + 540) % 360) - 180;
    p.heading = (p.heading + Math.max(-30, Math.min(30, err)) * dt + 360) % 360;
    state.message = 'End of the chart — turning back to the islands.';
    state.messageTime = state.time;
  }

  // Fuel.
  const burn = (p.throttle * PLANE.fuelBurn + PLANE.fuelBurnIdle) * dt;
  p.fuel = Math.max(0, p.fuel - burn);
  if (p.fuel <= 0 && !(events & EVENT_FUEL)) {
    events |= EVENT_FUEL;
    p.throttle = 0;
    state.message = 'Fuel empty — glide to the nearest strip!';
    state.messageTime = state.time;
  }

  // Rings: fly through the glowing hoop.
  const ring = state.rings[state.nextRing];
  if (ring) {
    const d = Math.hypot(p.x - ring.x, p.z - ring.z, p.alt - ring.alt);
    if (d < ring.radius) {
      state.nextRing += 1;
      state.ringsHit += 1;
      const bonus = 100 + Math.round(Math.max(0, 60 - state.time * 0.1));
      state.score += bonus;
      events |= EVENT_RING;
      state.message = `Ring ${ring.index + 1} of ${state.rings.length} — +${bonus} pts`;
      state.messageTime = state.time;
      if (state.nextRing >= state.rings.length && state.mission.landings === 1 && state.mission.rings > 0) {
        state.message = 'All rings cleared — land on the home strip to finish!';
        state.messageTime = state.time;
      }
    }
  }

  // Ground contact: landing or crash. Only an airborne plane can touch down;
  // a parked plane just sits on its strip, and one touchdown scores once.
  const clearance = p.alt - ground;
  if (clearance <= PLANE.crashAlt && p.vspeed <= 0.5 && p.airborne) {
    const strip = stripAt(state.world, p.x, p.z);
    const gentle = p.speed < 50 && Math.abs(p.vspeed) < 5.5 && p.gear;
    const aligned = strip ? Math.abs(((p.heading - strip.strip.heading + 540) % 360) - 180) < 35 : false;
    if (strip && gentle && aligned) {
      p.alt = ground + 1;
      p.airborne = false;
      p.pitch = 0;
      p.roll = 0;
      p.speed = Math.max(0, p.speed - 26 * dt);
      if (!state.touchdownScored) {
        state.touchdownScored = true;
        state.landedCount += 1;
        state.score += 250;
        p.fuel = PLANE.fuelMax;
        events |= EVENT_LANDED;
        state.message = strip.island.home
          ? 'Down safe on the home strip — +250 pts, tanks full.'
          : 'Island strip reached — +250 pts, tanks full.';
        state.messageTime = state.time;
        if (state.mission.id === 'hop') {
          state.nextStrip += 1;
          if (state.nextStrip >= state.hopStrips.length + 1) finishMission(state);
          else state.message = `Strip ${state.nextStrip} of ${state.hopStrips.length + 1} done — next island!`;
        } else if (state.nextRing >= state.rings.length) {
          finishMission(state);
        }
      }
    } else if (p.speed > 12) {
      state.over = true;
      state.overReason = ground > 2 ? 'Crashed into the island' : 'Ditched in the sea';
      events |= EVENT_CRASH | EVENT_OVER;
    } else {
      // Settled gently somewhere with no strip: a forced landing ends the sortie.
      p.airborne = false;
      state.over = true;
      state.overReason = ground > 2 ? 'Forced landing in the hills — no strip in reach' : 'Ditched in the sea';
      events |= EVENT_OVER;
    }
  }

  // Out of fuel and on the ground with no strip: the sortie is over.
  if (p.fuel <= 0 && !p.airborne && p.speed < 1 && !state.done && !state.over) {
    state.over = true;
    state.overReason = 'Out of fuel on the ground, far from a strip';
    events |= EVENT_OVER;
  }
  state.lastEvent = events;
  return events;
}

function finishMission(state) {
  state.done = true;
  const timeBonus = Math.max(0, 600 - Math.round(state.time)) ;
  state.score += timeBonus;
  state.message = `Mission complete! Time bonus +${timeBonus} pts. Press R to fly again.`;
  state.messageTime = state.time;
}

/** Next landing target for the HUD arrow (strip or ring). */
export function nextTarget(state) {
  if (state.mission.id === 'hop') {
    if (state.nextStrip < state.hopStrips.length) {
      const s = state.hopStrips[state.nextStrip];
      // A strip's altitude is its island's ground, not sea level.
      return { x: s.x, z: s.z, alt: terrainHeight(state.world, s.x, s.z) + 40, ground: terrainHeight(state.world, s.x, s.z), kind: 'strip', strip: s, label: `Strip ${state.nextStrip + 1}` };
    }
    return { x: 0, z: -40, alt: terrainHeight(state.world, 0, -40) + 40, ground: terrainHeight(state.world, 0, -40), kind: 'strip', strip: state.world.islands[0].strip, label: 'Home strip' };
  }
  const ring = state.rings[state.nextRing];
  if (ring) return { x: ring.x, z: ring.z, alt: ring.alt, kind: 'ring', label: `Ring ${ring.index + 1}/${state.rings.length}` };
  return { x: 0, z: -40, alt: terrainHeight(state.world, 0, -40) + 40, ground: terrainHeight(state.world, 0, -40), kind: 'strip', strip: state.world.islands[0].strip, label: 'Home strip' };
}

export { SHOT_SEED };
