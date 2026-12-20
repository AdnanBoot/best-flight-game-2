// Cakrawala audio: every sound is synthesised with WebAudio — no audio files,
// so the game stays a handful of static files and loads nothing over the network.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
    return ctx;
  }

  function unlock() {
    const ac = ensure();
    if (ac && ac.state === 'suspended') ac.resume();
  }

  /** Engine hum follows throttle and speed; call every frame. */
  function engine(throttle, speed, airborne) {
    if (!ctx || muted) {
      if (engineGain) engineGain.gain.value = 0;
      return;
    }
    const target = airborne ? 0.02 + throttle * 0.05 : throttle * 0.03;
    engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.1);
    engineOsc.frequency.setTargetAtTime(48 + throttle * 42 + speed * 0.35, ctx.currentTime, 0.1);
  }

  function blip(freq, dur, type, vol) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol || 0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.02);
  }

  function ring() {
    blip(880, 0.18, 'sine', 0.16);
    setTimeout(() => blip(1318, 0.24, 'sine', 0.14), 70);
  }

  function land() {
    blip(180, 0.3, 'triangle', 0.2);
    setTimeout(() => blip(120, 0.4, 'triangle', 0.16), 90);
  }

  function crash() {
    if (!ctx || muted) return;
    const noise = ctx.createBufferSource();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    noise.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.value = 0.25;
    noise.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
  }

  function toggleMute() {
    muted = !muted;
    if (engineGain) engineGain.gain.value = 0;
    return muted;
  }

  return { unlock, engine, ring, land, crash, toggleMute, get muted() { return muted; } };
}
