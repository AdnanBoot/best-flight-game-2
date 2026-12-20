// Cakrawala — Island Hopper: boot, game loop, screens and screenshot staging.
// The game is static files only: no network request, no build step, sounds
// synthesised in the browser. ?shot=start|play|rings|landing|end stages one frame
// for a screenshot; the same seed always stages the same frame.
import { MISSIONS, SHOT_SEED, STEP } from './config.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { EVENT_CRASH, EVENT_DONE, EVENT_LANDED, EVENT_OVER, EVENT_RING, freshState, nextTarget, stepWorld } from './world.js';
import { SCREEN_DONE, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, drawScene } from './render.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number.parseInt(params.get('seed') || String(SHOT_SEED), 10) || SHOT_SEED;

const input = createInput();
input.attach(canvas);
const audio = createAudio();

let state = freshState(seed, 0);
let screen = SCREEN_TITLE;
let paused = false;
let bestScore = 0;
try {
  bestScore = Number.parseInt(window.localStorage.getItem('cakrawala-best') || '0', 10) || 0;
} catch {
  bestScore = 0;
}

function decorate(s) {
  s.missions = MISSIONS;
  s.missionIndex = s.missionIndex;
  s.bestScore = bestScore;
  s._targetFn = nextTarget;
  return s;
}
decorate(state);

function startMission(index) {
  state = decorate(freshState(seed, index));
  screen = SCREEN_PLAY;
  paused = false;
  audio.unlock();
}

function restart() {
  startMission(state.missionIndex);
}

function noteScore() {
  if (state.score > bestScore) {
    bestScore = state.score;
    state.bestScore = bestScore;
    try {
      window.localStorage.setItem('cakrawala-best', String(bestScore));
    } catch {
      // Private mode or sandbox: the score just lives for this session.
    }
  }
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Enter' && screen === SCREEN_TITLE) {
    startMission(state.missionIndex);
    return;
  }
  if (e.code === 'KeyR' && screen !== SCREEN_TITLE) {
    restart();
    return;
  }
  if (e.code === 'KeyM') {
    audio.toggleMute();
    return;
  }
  if (e.code === 'KeyP' && screen === SCREEN_PLAY) {
    paused = !paused;
    return;
  }
  if (screen === SCREEN_TITLE && (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3')) {
    startMission(Number.parseInt(e.code.slice(-1), 10) - 1);
    return;
  }
  if ((screen === SCREEN_OVER || screen === SCREEN_DONE) && (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3')) {
    startMission(Number.parseInt(e.code.slice(-1), 10) - 1);
  }
});

canvas.addEventListener('click', () => {
  audio.unlock();
  if (screen === SCREEN_TITLE) startMission(state.missionIndex);
});

let last = performance.now();
let acc = 0;

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (screen === SCREEN_PLAY && !paused) {
    acc += dt;
    while (acc >= STEP) {
      acc -= STEP;
      const events = stepWorld(state, input.state, STEP);
      if (events & EVENT_RING) audio.ring();
      if (events & EVENT_LANDED) audio.land();
      if (events & EVENT_CRASH) audio.crash();
      if (events & EVENT_DONE) {
        screen = SCREEN_DONE;
        noteScore();
      } else if (events & EVENT_OVER) {
        screen = SCREEN_OVER;
        noteScore();
      }
    }
    const p = state.plane;
    audio.engine(p.throttle, p.speed, p.airborne);
  }
  drawScene(ctx, state, screen, now / 1000);
  requestAnimationFrame(frame);
}

if (shotName) {
  // Screenshot mode: stage one deterministic frame and stop.
  const staged = stageShot(shotName, seed);
  state = decorate(staged.state);
  screen = staged.screen;
  if (screen === SCREEN_DONE || screen === SCREEN_OVER) noteScore();
  drawScene(ctx, state, screen, 0);
  window.__shotReady = true;
} else {
  requestAnimationFrame(frame);
}
