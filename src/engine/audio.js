// src/engine/audio.js

/**
 * AudioEngine — central audio system built on Web Audio API.
 *
 * Signal chain:
 *
 *   musicSource ─→ musicGain ─┐
 *                              ├─→ lpfNode ─→ masterGain ─→ destination
 *   sfxSource   ─→ sfxGain   ─┘  (sfx bypasses lpf, see playSFX)
 *
 * The lpfNode is always in the music chain.  When "open" (default) its
 * cutoff is 20 000 Hz — perceptually flat.  Calling setFiltered(true)
 * smoothly drops the cutoff to ~800 Hz, producing the muffled-through-
 * a-wall effect.  setFiltered(false) restores it.
 *
 * Footsteps:
 *   Call updateFootsteps(dt, isMoving) each game tick.
 *   Register step sounds with loadSFX("step_grass", url) etc.
 *   Set the active ground type with setGroundType("grass").
 *   The engine fires the matching sfx at a rhythmic interval.
 */
export class AudioEngine {
  constructor() {
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();

    // ── Nodes ──────────────────────────────────────────────────────────────
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 1;
    this.masterGain.connect(this.ctx.destination);

    // Low-pass filter — always in music chain, default wide-open
    this.lpf = this.ctx.createBiquadFilter();
    this.lpf.type = "lowpass";
    this.lpf.frequency.value = 20000;
    this.lpf.Q.value = 0.5;
    this.lpf.connect(this.masterGain);

    // Music gain sits before the LPF
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.65;
    this.musicGain.connect(this.lpf);

    // SFX gain bypasses the LPF (footsteps / UI sounds should never be muffled)
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 1;
    this.sfxGain.connect(this.masterGain);

    // ── State ──────────────────────────────────────────────────────────────
    this._musicSource = null;   // currently playing AudioBufferSourceNode
    this._musicBuffer = null;   // last loaded music AudioBuffer
    this._sfxBuffers  = new Map(); // name → AudioBuffer

    this._groundType  = null;   // e.g. "grass", "puddle", "wood"
    this._stepTimer   = 0;
    this._stepInterval = 0.42;  // seconds between footstep sounds
  }

  // ── Lifecycle ─────────────────────────────────────────────────────────────

  /**
   * Must be called on first user interaction (tap/keydown) to resume the
   * AudioContext, which browsers suspend until a gesture occurs.
   */
  resume() {
    if (this.ctx.state === "suspended") this.ctx.resume();
  }

  // ── Music ─────────────────────────────────────────────────────────────────

  async loadMusic(url) {
    const res    = await fetch(url);
    const data   = await res.arrayBuffer();
    this._musicBuffer = await this.ctx.decodeAudioData(data);
  }

  playMusic({ loop = true, offset = 0 } = {}) {
    if (!this._musicBuffer) return;
    this.stopMusic(0);

    const src = this.ctx.createBufferSource();
    src.buffer = this._musicBuffer;
    src.loop   = loop;
    src.connect(this.musicGain);
    src.start(0, offset);
    this._musicSource = src;
  }

  stopMusic(fadeSec = 0.5) {
    if (!this._musicSource) return;
    const src = this._musicSource;
    this._musicSource = null;

    if (fadeSec <= 0) {
      src.stop();
      return;
    }

    // Fade out, then stop
    const g = this.ctx.createGain();
    src.disconnect();
    src.connect(g);
    g.connect(this.lpf);
    g.gain.setValueAtTime(this.musicGain.gain.value, this.ctx.currentTime);
    g.gain.linearRampToValueAtTime(0, this.ctx.currentTime + fadeSec);
    src.stop(this.ctx.currentTime + fadeSec);
  }

  setMusicVolume(value, fadeSec = 0.3) {
    this.musicGain.gain.setTargetAtTime(value, this.ctx.currentTime, fadeSec / 3);
  }

  // ── Low-pass filter (hallway / muffled-through-wall effect) ───────────────

  /**
   * Smoothly transition the LPF cutoff.
   *
   * setFiltered(true)  → music sounds muffled, as if heard through a door
   * setFiltered(false) → music returns to full frequency range
   *
   * transitionSec controls how long the crossfade takes.
   */
  setFiltered(filtered, transitionSec = 0.5) {
    const targetFreq = filtered ? 800 : 20000;
    // setTargetAtTime: value, startTime, timeConstant (~63% of way in 1× timeConst)
    this.lpf.frequency.setTargetAtTime(
      targetFreq,
      this.ctx.currentTime,
      transitionSec / 3,
    );
  }

  // ── SFX ───────────────────────────────────────────────────────────────────

  async loadSFX(name, url) {
    const res  = await fetch(url);
    const data = await res.arrayBuffer();
    this._sfxBuffers.set(name, await this.ctx.decodeAudioData(data));
  }

  playSFX(name, { volume = 1 } = {}) {
    const buf = this._sfxBuffers.get(name);
    if (!buf) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const g = this.ctx.createGain();
    g.gain.value = volume;

    src.connect(g);
    g.connect(this.sfxGain);
    src.start();
  }

  // ── Footsteps ─────────────────────────────────────────────────────────────

  /**
   * Set the current ground surface type.
   * Requires a matching SFX loaded as "step_<type>", e.g. "step_grass".
   * Pass null to silence footsteps.
   */
  setGroundType(type) {
    if (this._groundType !== type) {
      this._groundType = type;
      this._stepTimer  = 0;
    }
  }

  /**
   * Call once per game tick from the main loop.
   * @param {number} dt        - delta time in seconds
   * @param {boolean} isMoving - whether the player is currently walking
   */
  updateFootsteps(dt, isMoving) {
    if (!isMoving || !this._groundType) {
      this._stepTimer = 0;
      return;
    }

    this._stepTimer += dt;
    if (this._stepTimer >= this._stepInterval) {
      this._stepTimer -= this._stepInterval;
      this.playSFX(`step_${this._groundType}`);
    }
  }

  // ── Master volume ─────────────────────────────────────────────────────────

  setMasterVolume(value) {
    this.masterGain.gain.setTargetAtTime(value, this.ctx.currentTime, 0.05);
  }
}
