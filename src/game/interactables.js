import * as THREE from "three";

export class Interactable {
  /**
   * @param {object} opts
   * @param {THREE.Object3D} opts.object - the mesh/object in the scene
   * @param {number} opts.radius - activation distance
   * @param {(ctx: any) => void} opts.onInteract - called when interaction happens
   * @param {(ctx: any, near: boolean, t: number) => void} [opts.onProximity] - optional visual feedback
   * @param {number} [opts.cooldown] - seconds between interactions
   */
  constructor({ object, radius, onInteract, onProximity, cooldown = 0.25, key = "Space"  }) {
    this.object = object;
    this.radius = radius;
    this.onInteract = onInteract;
    this.onProximity = onProximity;

    this.cooldown = cooldown;
    this._cooldownLeft = 0;

    this.near = false;
    this.key = key;
  }

  update(ctx) {
    const { dt, playerPos, time, keysJustPressed } = ctx;

    // cooldown
    this._cooldownLeft = Math.max(0, this._cooldownLeft - dt);

    // distance check
    const dist = playerPos.distanceTo(this.object.position);
    const nearNow = dist <= this.radius;

    // track state change if you ever want enter/exit hooks
    this.near = nearNow;

    // proximity feedback (glow, float, etc.)
    if (this.onProximity) {
      this.onProximity(ctx, nearNow, time);
    }

    const pressed = keysJustPressed?.has?.(this.key) ?? false;
    // interaction
    if (nearNow && pressed && this._cooldownLeft === 0){
    // if (nearNow && interactPressed && this._cooldownLeft === 0) {
      this._cooldownLeft = this.cooldown;
      this.onInteract(ctx);
    }
  }
}

export class Interactables {
  constructor() {
    /** @type {Interactable[]} */
    this.items = [];
  }

  add(interactable) {
    this.items.push(interactable);
    return interactable;
  }

  update(ctx) {
    for (const it of this.items) it.update(ctx);
  }
}

/**
 * Convenience: emissive pulse for Lambert/Standard materials.
 * You can use this as onProximity.
 */
export function makeEmissivePulse(material, {
  base = new THREE.Color(0x000000),
  glow = new THREE.Color(0x7aa7ff),
  strength = 0.35,
  speed = 0.005,
} = {}) {
  // Ensure emissive exists
  if (!("emissive" in material)) return () => {};

  const tmp = new THREE.Color();

  return (_ctx, near, timeMs) => {
    if (!near) {
      material.emissive.copy(base);
      return;
    }
    const pulse = (Math.sin(timeMs * speed) + 1) * 0.5; // 0..1
    tmp.copy(glow).multiplyScalar(strength * pulse);
    material.emissive.copy(tmp);
  };
}
