// Cakrawala input: keyboard plus mouse steering, all in one small state object.
// Keys: W/S throttle, arrows pitch/roll, G gear, F flaps, B brake, M mute, R restart.
export function createInput() {
  const keys = new Set();
  const state = {
    pitch: 0, // -1..1, positive = nose up
    roll: 0, // -1..1, positive = roll right
    throttle: 0, // -1..1, lever delta
    gear: true,
    flaps: false,
    brake: false,
    mouseX: 0,
    mouseActive: false,
  };

  function recompute() {
    const up = keys.has('ArrowUp');
    const down = keys.has('ArrowDown');
    const left = keys.has('ArrowLeft');
    const right = keys.has('ArrowRight');
    state.pitch = (down ? -1 : 0) + (up ? 1 : 0);
    state.roll = (right ? 1 : 0) + (left ? -1 : 0);
    const w = keys.has('KeyW');
    const s = keys.has('KeyS');
    state.throttle = (w ? 1 : 0) + (s ? -1 : 0);
    state.brake = keys.has('KeyB');
    if (state.mouseActive) {
      // Mouse steers like a stick: horizontal = roll, vertical = pitch.
      state.roll = Math.max(-1, Math.min(1, state.mouseX * 1.6));
    }
  }

  function onKeyDown(e) {
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'KeyG') state.gear = !state.gear;
    if (e.code === 'KeyF') state.flaps = !state.flaps;
    recompute();
  }

  function onKeyUp(e) {
    keys.delete(e.code);
    recompute();
  }

  function onMouseMove(e) {
    const rect = e.target.getBoundingClientRect();
    state.mouseX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    state.mouseActive = true;
  }

  function attach(canvas) {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('mouseleave', () => { state.mouseActive = false; recompute(); });
  }

  function detach(canvas) {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    canvas.removeEventListener('mousemove', onMouseMove);
  }

  return { state, attach, detach, keys };
}
