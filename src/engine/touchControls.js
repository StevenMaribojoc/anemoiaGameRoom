// src/engine/touchControls.js

const MOVE_KEYS    = ["KeyW", "KeyA", "KeyS", "KeyD"];
const DEADZONE     = 12;   // px  — below this = tap, not drag
const TAP_MAX_MS   = 220;  // ms  — tap must lift within this time
const ROT_THRESH   = 28;   // degrees of two-finger twist to trigger one camera step

/**
 * Creates touch controls that feed into the existing keys / keysJustPressed Sets.
 *
 * Single finger:
 *   drag  → 8-directional WASD movement
 *   tap   → Space (interact / advance dialogue)
 *
 * Two-finger twist (Safari gesture events):
 *   clockwise     → KeyE (rotate camera right)
 *   anti-clockwise→ KeyQ (rotate camera left)
 *   Fires once per gesture; lift and re-twist to rotate again.
 *
 * Corner ◀ ▶ buttons → KeyQ / KeyE
 */
export function createTouchControls({ keys, keysJustPressed }) {

  // ── Single-touch (joystick) state ─────────────────────────────────────────
  let activeTouchId  = null;
  let anchorX        = 0;
  let anchorY        = 0;
  let touchStartTime = 0;
  let hasDragged     = false;

  // ── Gesture state ─────────────────────────────────────────────────────────
  // inGesture blocks joystick processing while two fingers are active
  let inGesture  = false;
  let gestFired  = false; // only fire one camera step per gesture

  // ── Joystick visual ────────────────────────────────────────────────────────
  const outerRing = document.createElement("div");
  outerRing.style.cssText = `
    position: fixed;
    width: 80px;
    height: 80px;
    border: 2px solid rgba(255,255,255,0.22);
    border-radius: 50%;
    pointer-events: none;
    display: none;
    transform: translate(-50%, -50%);
    box-sizing: border-box;
    z-index: 900;
  `;

  const innerDot = document.createElement("div");
  innerDot.style.cssText = `
    position: fixed;
    width: 28px;
    height: 28px;
    background: rgba(255,255,255,0.30);
    border-radius: 50%;
    pointer-events: none;
    display: none;
    transform: translate(-50%, -50%);
    z-index: 901;
  `;

  document.body.appendChild(outerRing);
  document.body.appendChild(innerDot);

  // ── Helpers ────────────────────────────────────────────────────────────────
  function angleToKeys(deg) {
    const a = ((deg % 360) + 360) % 360;
    if (a < 22.5 || a >= 337.5) return ["KeyD"];
    if (a < 67.5)  return ["KeyD", "KeyW"];
    if (a < 112.5) return ["KeyW"];
    if (a < 157.5) return ["KeyA", "KeyW"];
    if (a < 202.5) return ["KeyA"];
    if (a < 247.5) return ["KeyA", "KeyS"];
    if (a < 292.5) return ["KeyS"];
    return ["KeyD", "KeyS"];
  }

  function clearMovementKeys() {
    for (const k of MOVE_KEYS) keys.delete(k);
  }

  function hideJoystick() {
    outerRing.style.display = "none";
    innerDot.style.display  = "none";
  }

  function applyJoystickAt(clientX, clientY) {
    const dx   = clientX - anchorX;
    const dy   = anchorY - clientY;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist < DEADZONE) {
      clearMovementKeys();
      innerDot.style.left = `${anchorX}px`;
      innerDot.style.top  = `${anchorY}px`;
      return;
    }

    hasDragged = true;
    const angle  = Math.atan2(dy, dx) * (180 / Math.PI);
    const active = angleToKeys(angle);

    clearMovementKeys();
    for (const k of active) keys.add(k);

    const maxR        = 28;
    const clampedDist = Math.min(dist, maxR);
    const rad         = angle * (Math.PI / 180);
    innerDot.style.left = `${anchorX + Math.cos(rad) * clampedDist}px`;
    innerDot.style.top  = `${anchorY - Math.sin(rad) * clampedDist}px`;
  }

  // ── Single-touch handlers ─────────────────────────────────────────────────
  function onTouchStart(e) {
    if (e.target.dataset.camBtn) return;
    if (activeTouchId !== null) return;
    if (inGesture) return; // two-finger gesture in progress, ignore new single touches

    const touch    = e.changedTouches[0];
    activeTouchId  = touch.identifier;
    anchorX        = touch.clientX;
    anchorY        = touch.clientY;
    touchStartTime = performance.now();
    hasDragged     = false;

    outerRing.style.display = "block";
    outerRing.style.left    = `${anchorX}px`;
    outerRing.style.top     = `${anchorY}px`;
    innerDot.style.display  = "block";
    innerDot.style.left     = `${anchorX}px`;
    innerDot.style.top      = `${anchorY}px`;
  }

  function onTouchMove(e) {
    e.preventDefault();
    if (inGesture) return; // gesture events handle two-finger movement
    if (activeTouchId === null) return;

    for (const touch of e.changedTouches) {
      if (touch.identifier !== activeTouchId) continue;
      applyJoystickAt(touch.clientX, touch.clientY);
      break;
    }
  }

  function onTouchEnd(e) {
    if (inGesture) return; // gestureend will clean up
    if (activeTouchId === null) return;

    for (const touch of e.changedTouches) {
      if (touch.identifier !== activeTouchId) continue;

      const elapsed = performance.now() - touchStartTime;
      if (!hasDragged && elapsed < TAP_MAX_MS) {
        keysJustPressed.add("Space");
      }

      clearMovementKeys();
      activeTouchId = null;
      hasDragged    = false;
      hideJoystick();
      break;
    }
  }

  window.addEventListener("touchstart",  onTouchStart, { passive: false });
  window.addEventListener("touchmove",   onTouchMove,  { passive: false });
  window.addEventListener("touchend",    onTouchEnd,   { passive: false });
  window.addEventListener("touchcancel", onTouchEnd,   { passive: false });

  // ── Safari two-finger rotation gesture ────────────────────────────────────
  // gesturestart/change/end are WebKit-only (Safari iOS/macOS).
  // e.rotation = total degrees rotated since gesturestart (positive = clockwise).
  // We block joystick during gestures with the inGesture flag.
  window.addEventListener("gesturestart", (e) => {
    e.preventDefault();
    inGesture  = true;
    gestFired  = false;
    // Freeze movement so the player doesn't slide while rotating
    clearMovementKeys();
    hasDragged = true; // prevents tap from firing when first finger lifts
    hideJoystick();
  });

  window.addEventListener("gesturechange", (e) => {
    e.preventDefault();
    if (gestFired) return;

    if (e.rotation > ROT_THRESH) {
      keysJustPressed.add("KeyE"); // clockwise twist → camera rotates right
      gestFired = true;
    } else if (e.rotation < -ROT_THRESH) {
      keysJustPressed.add("KeyQ"); // anti-clockwise twist → camera rotates left
      gestFired = true;
    }
  });

  window.addEventListener("gestureend", (e) => {
    e.preventDefault();
    inGesture     = false;
    gestFired     = false;
    activeTouchId = null; // fingers lifted; clean slate for next single touch
    hasDragged    = false;
  });

}
